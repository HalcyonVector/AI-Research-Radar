"""Take the site offline when it is using too much of the Vercel request quota.

Every project on a Vercel Hobby team shares one pool of CDN requests, and going over it pauses
all of them for 30 days. A scraper on this site did that in January 2027. Run from
.github/workflows/vercel-guard.yml, this pauses only this project when its recent traffic is
far above normal, so the other projects stay up.

Needs VERCEL_TOKEN, VERCEL_TEAM (the team's slug) and VERCEL_PROJECT (the project's name).
"""

import argparse
import json
import os
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

API = "https://api.vercel.com"
WINDOW_HOURS = 6

# 5,000 requests in 6 hours is 600,000 in 30 days: with the other projects' traffic on top, the
# team still stays under 1,000,000. Ordinary traffic here is a few hundred requests in 6 hours.
MAX_REQUESTS = 5_000

# Requests the firewall stops do not count towards the quota. Any other action is counted,
# including ones added later, so an unknown action can only make the guard stricter.
UNBILLED_ACTIONS = {"deny", "challenge", "rate_limit"}

ATTEMPTS = 3
RETRY_SECONDS = 5


class GuardError(Exception):
    """The guard could not read the usage or change the project."""


@dataclass(frozen=True)
class Project:
    id: str
    team_id: str
    paused: bool


class VercelClient:
    def __init__(self, token, team):
        self._token = token
        self._team = team

    def _request(self, method, path, body=None):
        url = f"{API}{path}?{urllib.parse.urlencode({'slug': self._team})}"
        data = None if body is None else json.dumps(body).encode()
        headers = {"Authorization": f"Bearer {self._token}", "Content-Type": "application/json"}
        request = urllib.request.Request(url, data=data, method=method, headers=headers)

        for attempt in range(1, ATTEMPTS + 1):
            try:
                with urllib.request.urlopen(request, timeout=30) as response:
                    text = response.read()
                    return json.loads(text) if text else {}
            except urllib.error.HTTPError as error:
                if error.code < 500 and error.code != 429:
                    raise GuardError(f"{method} {path} returned {error.code}") from error
                problem = f"{method} {path} returned {error.code}"
            except (urllib.error.URLError, TimeoutError) as error:
                problem = f"{method} {path} failed: {error}"
            if attempt < ATTEMPTS:
                time.sleep(RETRY_SECONDS)
        raise GuardError(problem)

    def project(self, name):
        details = self._request("GET", f"/v9/projects/{urllib.parse.quote(name)}")
        return Project(details["id"], details["accountId"], bool(details.get("paused")))

    def requests_by_action(self, project, now):
        """Requests in the window, grouped by what the firewall did with them."""
        end = now.replace(second=0, microsecond=0)
        start = end - timedelta(hours=WINDOW_HOURS)
        answer = self._request(
            "POST",
            "/metrics/v1",
            {
                "scope": {"ownerId": project.team_id, "projectIds": [project.id]},
                "timeRange": {"start": start.isoformat(), "end": end.isoformat()},
                "bucketSeconds": 3600,
                "groupBy": ["wafAction"],
                "metrics": {"value": {"metric": "vercel.cdn_request.count", "aggregation": "count"}},
                "outputs": ["value"],
                "seriesSelection": {
                    "limit": 20,
                    "mode": "exact",
                    "rankBy": [{"metric": "value", "direction": "desc"}],
                },
            },
        )
        return {row["dimensions"]["wafAction"]: row["values"]["value"] for row in answer["summary"]}

    def pause(self, project):
        self._request("POST", f"/v1/projects/{project.id}/pause")

    def resume(self, project):
        self._request("POST", f"/v1/projects/{project.id}/unpause")


def billed_requests(by_action):
    return sum(count for action, count in by_action.items() if action not in UNBILLED_ACTIONS)


def check(client, name, now):
    """Pause the project if it is over the limit. Returns the exit code.

    Pausing exits with 1 on purpose: GitHub emails the owner when a run fails.
    """
    project = client.project(name)
    used = billed_requests(client.requests_by_action(project, now))
    print(f"{name}: {used:,} requests in the last {WINDOW_HOURS} hours (limit {MAX_REQUESTS:,})")

    if project.paused:
        print("The project is paused. To bring it back, run this workflow by hand with 'resume'.")
        return 0
    if used <= MAX_REQUESTS:
        return 0

    client.pause(project)
    print(f"::error::{name} was over its limit and has been paused. The other projects are still up.")
    return 1


def resume(client, name, now):
    """Bring the project back, unless the traffic that paused it is still in the window."""
    project = client.project(name)
    if not project.paused:
        print(f"{name} is not paused.")
        return 0

    used = billed_requests(client.requests_by_action(project, now))
    if used > MAX_REQUESTS:
        print(f"::error::{used:,} requests in the last {WINDOW_HOURS} hours is still over the limit. Try again later.")
        return 1

    client.resume(project)
    print(f"{name} is back online.")
    return 0


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("action", choices=["check", "resume"])
    action = parser.parse_args().action

    token = os.environ.get("VERCEL_TOKEN")
    if not token:
        print("::warning::VERCEL_TOKEN is not set, so nothing is being guarded.")
        return 0

    client = VercelClient(token, os.environ["VERCEL_TEAM"])
    run = check if action == "check" else resume
    try:
        return run(client, os.environ["VERCEL_PROJECT"], datetime.now(UTC))
    except GuardError as error:
        print(f"::error::{error}")
        return 1


if __name__ == "__main__":
    sys.exit(main())

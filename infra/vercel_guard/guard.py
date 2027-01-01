"""Pause the busiest Vercel project before the team uses up its shared request quota.

Every project on a Vercel Hobby team shares one pool of CDN requests, and going over it pauses
all of them for 30 days. A scraper on one project did that in January 2027. Run from
.github/workflows/vercel-guard.yml, this adds up the recent traffic of every project on the team
and, when the total is far above normal, pauses only the projects responsible.

Needs VERCEL_TOKEN (a token for the whole team) and VERCEL_TEAM (the team's slug).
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

# For the whole team. 7,000 requests in every 6 hours is 840,000 in 30 days, which leaves room
# under the 1,000,000 quota for checks that GitHub runs late.
MAX_REQUESTS = 7_000

# Requests the firewall stops do not count towards the quota. Any other action is counted,
# including ones added later, so an unknown action can only make the guard stricter.
UNBILLED_ACTIONS = {"deny", "challenge", "rate_limit"}

ATTEMPTS = 3
RETRY_SECONDS = 5


class GuardError(Exception):
    """The guard could not read the usage or change a project."""


@dataclass(frozen=True)
class Project:
    name: str
    id: str
    team_id: str
    paused: bool


def refusal(error):
    """Vercel's own explanation for a refused request, or an empty string."""
    try:
        return json.loads(error.read())["error"]["message"]
    except (ValueError, KeyError, TypeError):
        return ""


class VercelClient:
    def __init__(self, token, team):
        self._token = token
        self._team = team

    def _request(self, method, path, body=None, **query):
        # The usage query accepts only the team's id, so callers that know it pass it instead of the slug.
        team = {} if "teamId" in query else {"slug": self._team}
        url = f"{API}{path}?{urllib.parse.urlencode({**team, **query})}"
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
                    raise GuardError(f"{method} {path} returned {error.code} {refusal(error)}") from error
                problem = f"{method} {path} returned {error.code}"
            except (urllib.error.URLError, TimeoutError) as error:
                problem = f"{method} {path} failed: {error}"
            if attempt < ATTEMPTS:
                time.sleep(RETRY_SECONDS)
        raise GuardError(problem)

    def projects(self):
        """Every project on the team, so a new one is guarded without changing anything here."""
        answer = self._request("GET", "/v9/projects", limit=100)
        return [
            Project(entry["name"], entry["id"], entry["accountId"], bool(entry.get("paused")))
            for entry in answer["projects"]
        ]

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
            teamId=project.team_id,
        )
        return {row["dimensions"]["wafAction"]: row["values"]["value"] for row in answer["summary"]}

    def pause(self, project):
        self._request("POST", f"/v1/projects/{project.id}/pause", teamId=project.team_id)

    def resume(self, project):
        self._request("POST", f"/v1/projects/{project.id}/unpause", teamId=project.team_id)


def billed_requests(by_action):
    return sum(count for action, count in by_action.items() if action not in UNBILLED_ACTIONS)


def measure(client, now):
    """Every project on the team with its billed requests, busiest first."""
    usage = [(project, billed_requests(client.requests_by_action(project, now))) for project in client.projects()]
    return sorted(usage, key=lambda entry: entry[1], reverse=True)


def check(client, now):
    """Pause the busiest projects until the rest fit the limit. Returns the exit code.

    Pausing exits with 1 on purpose: GitHub emails the owner when a run fails.
    """
    # A paused project uses nothing more, so its earlier requests must not pull down the others.
    online = [(project, used) for project, used in measure(client, now) if not project.paused]
    total = sum(used for _, used in online)
    # The run logs are public, so a project is named only when the owner has to act on it.
    print(f"{len(online)} projects online: {total:,} requests in {WINDOW_HOURS} hours (limit {MAX_REQUESTS:,})")

    paused = []
    for project, used in online:
        if total <= MAX_REQUESTS:
            break
        client.pause(project)
        paused.append(project.name)
        total -= used

    if not paused:
        return 0
    print(f"::error::Paused {', '.join(paused)} for using too many requests. The other projects are still up.")
    return 1


def resume(client, name, now):
    """Bring a project back, unless its recent traffic would put the team over the limit again."""
    usage = measure(client, now)
    project = next((project for project, _ in usage if project.name == name), None)
    if project is None:
        print(f"::error::There is no project called {name!r}.")
        return 1
    if not project.paused:
        print(f"{name} is not paused.")
        return 0

    total = sum(used for other, used in usage if other == project or not other.paused)
    if total > MAX_REQUESTS:
        print(f"::error::{name} would bring the total to {total:,}, over the limit of {MAX_REQUESTS:,}. Try later.")
        return 1

    client.resume(project)
    print(f"{name} is back online.")
    return 0


def main():
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    commands = parser.add_subparsers(dest="action", required=True)
    commands.add_parser("check", help="pause projects if the team is over the limit")
    commands.add_parser("resume", help="bring a paused project back").add_argument("project")
    options = parser.parse_args()

    token = os.environ.get("VERCEL_TOKEN")
    if not token:
        print("::warning::VERCEL_TOKEN is not set, so nothing is being guarded.")
        return 0

    client = VercelClient(token, os.environ["VERCEL_TEAM"])
    now = datetime.now(UTC)
    try:
        return check(client, now) if options.action == "check" else resume(client, options.project, now)
    except GuardError as error:
        print(f"::error::{error}")
        return 1


if __name__ == "__main__":
    sys.exit(main())

"""Tests for the Vercel guard. They use a fake client and never call Vercel."""

import io
import json
import unittest
import urllib.error
from datetime import UTC, datetime
from unittest import mock

import guard

NOW = datetime(2027, 1, 2, 12, 30, 45, tzinfo=UTC)


LIMIT = guard.MAX_REQUESTS


class FakeClient:
    """A team given as {name: requests by action}, with some projects already paused."""

    def __init__(self, team, paused=()):
        self.team = team
        self.paused = set(paused)
        self.calls = []

    def projects(self):
        return [guard.Project(name, f"prj_{name}", "team_1", name in self.paused) for name in self.team]

    def requests_by_action(self, project, now):
        return self.team[project.name]

    def pause(self, project):
        self.calls.append(("pause", project.name))

    def resume(self, project):
        self.calls.append(("resume", project.name))


@mock.patch("builtins.print")
class CheckTests(unittest.TestCase):
    def test_normal_traffic_is_left_alone(self, _print):
        client = FakeClient({"radar": {"allow": 398, "bypass": 38}, "stocks": {"allow": 592}})
        self.assertEqual(guard.check(client, NOW), 0)
        self.assertEqual(client.calls, [])

    def test_exactly_at_the_limit_is_left_alone(self, _print):
        client = FakeClient({"radar": {"allow": LIMIT - 1}, "stocks": {"allow": 1}})
        self.assertEqual(guard.check(client, NOW), 0)
        self.assertEqual(client.calls, [])

    def test_only_the_busiest_project_is_paused(self, _print):
        client = FakeClient({"stocks": {"allow": 592}, "football": {"allow": 90_000}, "radar": {"allow": 436}})
        self.assertEqual(guard.check(client, NOW), 1)
        self.assertEqual(client.calls, [("pause", "football")])

    def test_the_team_total_counts_not_each_project(self, _print):
        client = FakeClient({"radar": {"allow": LIMIT // 2}, "stocks": {"allow": LIMIT // 2 + 1}})
        self.assertEqual(guard.check(client, NOW), 1)
        self.assertEqual(client.calls, [("pause", "stocks")])

    def test_pauses_as_many_as_it_takes(self, _print):
        client = FakeClient({"a": {"allow": 50_000}, "b": {"allow": 80_000}, "c": {"allow": 300}})
        self.assertEqual(guard.check(client, NOW), 1)
        self.assertEqual(client.calls, [("pause", "b"), ("pause", "a")])

    def test_blocked_requests_never_pause_anything(self, _print):
        client = FakeClient({"radar": {"allow": 10, "deny": 90_000, "challenge": 90_000, "rate_limit": 90_000}})
        self.assertEqual(guard.check(client, NOW), 0)
        self.assertEqual(client.calls, [])

    def test_an_unknown_action_counts(self, _print):
        client = FakeClient({"radar": {"something_new": LIMIT + 1}})
        self.assertEqual(guard.check(client, NOW), 1)

    def test_a_paused_project_does_not_pull_down_the_others(self, _print):
        client = FakeClient({"radar": {"allow": 90_000}, "stocks": {"allow": 592}}, paused=["radar"])
        self.assertEqual(guard.check(client, NOW), 0)
        self.assertEqual(client.calls, [])


@mock.patch("builtins.print")
class ResumeTests(unittest.TestCase):
    def test_resumes_once_traffic_has_dropped(self, _print):
        client = FakeClient({"radar": {"allow": 20}, "stocks": {"allow": 592}}, paused=["radar"])
        self.assertEqual(guard.resume(client, "radar", NOW), 0)
        self.assertEqual(client.calls, [("resume", "radar")])

    def test_refuses_if_the_next_check_would_pause_it_again(self, _print):
        client = FakeClient({"radar": {"allow": LIMIT - 100}, "stocks": {"allow": 592}}, paused=["radar"])
        self.assertEqual(guard.resume(client, "radar", NOW), 1)
        self.assertEqual(client.calls, [])

    def test_ignores_other_paused_projects(self, _print):
        client = FakeClient({"radar": {"allow": 20}, "stocks": {"allow": 90_000}}, paused=["radar", "stocks"])
        self.assertEqual(guard.resume(client, "radar", NOW), 0)
        self.assertEqual(client.calls, [("resume", "radar")])

    def test_does_nothing_when_not_paused(self, _print):
        client = FakeClient({"radar": {}})
        self.assertEqual(guard.resume(client, "radar", NOW), 0)
        self.assertEqual(client.calls, [])

    def test_an_unknown_name_fails(self, _print):
        client = FakeClient({"radar": {}})
        self.assertEqual(guard.resume(client, "typo", NOW), 1)


@mock.patch("guard.time.sleep")
class ClientTests(unittest.TestCase):
    def setUp(self):
        self.client = guard.VercelClient("secret", "team")
        self.project = guard.Project("site", "prj_1", "team_1", False)

    @staticmethod
    def http_error(code):
        return urllib.error.HTTPError("https://example.test", code, "", {}, io.BytesIO())

    def test_reads_counts_for_the_whole_window(self, _sleep):
        row = {"dimensions": {"wafAction": "allow"}, "values": {"value": 7}}
        reply = io.BytesIO(json.dumps({"summary": [row]}).encode())
        with mock.patch("guard.urllib.request.urlopen", return_value=reply) as urlopen:
            self.assertEqual(self.client.requests_by_action(self.project, NOW), {"allow": 7})
        request = urlopen.call_args.args[0]
        self.assertTrue(request.full_url.endswith("/metrics/v1?teamId=team_1"))
        body = json.loads(request.data)
        self.assertEqual(body["scope"]["projectIds"], ["prj_1"])
        expected = {"start": "2027-01-02T06:30:00+00:00", "end": "2027-01-02T12:30:00+00:00"}
        self.assertEqual(body["timeRange"], expected)

    def test_lists_every_project(self, _sleep):
        entries = [
            {"name": "a", "id": "prj_a", "accountId": "team_1", "paused": True},
            {"name": "b", "id": "prj_b", "accountId": "team_1"},
        ]
        reply = io.BytesIO(json.dumps({"projects": entries}).encode())
        with mock.patch("guard.urllib.request.urlopen", return_value=reply):
            found = [(project.name, project.paused) for project in self.client.projects()]
        self.assertEqual(found, [("a", True), ("b", False)])

    def test_retries_a_server_error(self, _sleep):
        replies = [self.http_error(503), io.BytesIO(b"{}")]
        with mock.patch("guard.urllib.request.urlopen", side_effect=replies) as urlopen:
            self.client.pause(self.project)
        self.assertEqual(urlopen.call_count, 2)

    def test_a_refusal_shows_the_reason_from_vercel(self, _sleep):
        body = io.BytesIO(b'{"error": {"message": "Bad time range"}}')
        error = urllib.error.HTTPError("https://example.test", 400, "", {}, body)
        with mock.patch("guard.urllib.request.urlopen", side_effect=error):
            with self.assertRaisesRegex(guard.GuardError, "returned 400 Bad time range"):
                self.client.projects()

    def test_a_refused_token_fails_at_once_without_showing_it(self, _sleep):
        with mock.patch("guard.urllib.request.urlopen", side_effect=self.http_error(403)) as urlopen:
            with self.assertRaises(guard.GuardError) as raised:
                self.client.projects()
        self.assertEqual(urlopen.call_count, 1)
        self.assertNotIn("secret", str(raised.exception))


class MainTests(unittest.TestCase):
    def test_without_a_token_it_warns_and_passes(self):
        with (
            mock.patch.dict("os.environ", {}, clear=True),
            mock.patch("sys.argv", ["guard.py", "check"]),
            mock.patch("builtins.print") as printed,
        ):
            self.assertEqual(guard.main(), 0)
        self.assertIn("VERCEL_TOKEN is not set", printed.call_args.args[0])


if __name__ == "__main__":
    unittest.main()

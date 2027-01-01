"""Tests for the Vercel guard. They use a fake client and never call Vercel."""

import io
import json
import unittest
import urllib.error
from datetime import UTC, datetime
from unittest import mock

import guard

NOW = datetime(2027, 1, 2, 12, 30, 45, tzinfo=UTC)


class FakeClient:
    def __init__(self, by_action, paused=False):
        self.by_action = by_action
        self.paused = paused
        self.calls = []

    def project(self, name):
        return guard.Project("prj_1", "team_1", self.paused)

    def requests_by_action(self, project, now):
        return self.by_action

    def pause(self, project):
        self.calls.append("pause")

    def resume(self, project):
        self.calls.append("resume")


@mock.patch("builtins.print")
class CheckTests(unittest.TestCase):
    def test_normal_traffic_is_left_alone(self, _print):
        client = FakeClient({"allow": 398, "bypass": 38})
        self.assertEqual(guard.check(client, "site", NOW), 0)
        self.assertEqual(client.calls, [])

    def test_exactly_at_the_limit_is_left_alone(self, _print):
        client = FakeClient({"allow": guard.MAX_REQUESTS})
        self.assertEqual(guard.check(client, "site", NOW), 0)
        self.assertEqual(client.calls, [])

    def test_over_the_limit_pauses_and_fails_the_run(self, _print):
        client = FakeClient({"allow": guard.MAX_REQUESTS, "bypass": 1})
        self.assertEqual(guard.check(client, "site", NOW), 1)
        self.assertEqual(client.calls, ["pause"])

    def test_blocked_requests_never_pause_the_site(self, _print):
        client = FakeClient({"allow": 10, "deny": 90_000, "challenge": 90_000, "rate_limit": 90_000})
        self.assertEqual(guard.check(client, "site", NOW), 0)
        self.assertEqual(client.calls, [])

    def test_an_unknown_action_counts(self, _print):
        client = FakeClient({"something_new": guard.MAX_REQUESTS + 1})
        self.assertEqual(guard.check(client, "site", NOW), 1)

    def test_a_paused_site_is_not_paused_again(self, _print):
        client = FakeClient({"allow": 90_000}, paused=True)
        self.assertEqual(guard.check(client, "site", NOW), 0)
        self.assertEqual(client.calls, [])


@mock.patch("builtins.print")
class ResumeTests(unittest.TestCase):
    def test_resumes_once_traffic_has_dropped(self, _print):
        client = FakeClient({"allow": 20}, paused=True)
        self.assertEqual(guard.resume(client, "site", NOW), 0)
        self.assertEqual(client.calls, ["resume"])

    def test_refuses_while_still_over_the_limit(self, _print):
        client = FakeClient({"allow": 90_000}, paused=True)
        self.assertEqual(guard.resume(client, "site", NOW), 1)
        self.assertEqual(client.calls, [])

    def test_does_nothing_when_not_paused(self, _print):
        client = FakeClient({}, paused=False)
        self.assertEqual(guard.resume(client, "site", NOW), 0)
        self.assertEqual(client.calls, [])


@mock.patch("guard.time.sleep")
class ClientTests(unittest.TestCase):
    def setUp(self):
        self.client = guard.VercelClient("secret", "team")
        self.project = guard.Project("prj_1", "team_1", False)

    @staticmethod
    def http_error(code):
        return urllib.error.HTTPError("https://example.test", code, "", {}, io.BytesIO())

    def test_reads_counts_for_the_whole_window(self, _sleep):
        row = {"dimensions": {"wafAction": "allow"}, "values": {"value": 7}}
        reply = io.BytesIO(json.dumps({"summary": [row]}).encode())
        with mock.patch("guard.urllib.request.urlopen", return_value=reply) as urlopen:
            self.assertEqual(self.client.requests_by_action(self.project, NOW), {"allow": 7})
        body = json.loads(urlopen.call_args.args[0].data)
        self.assertEqual(body["scope"]["projectIds"], ["prj_1"])
        expected = {"start": "2027-01-02T06:30:00+00:00", "end": "2027-01-02T12:30:00+00:00"}
        self.assertEqual(body["timeRange"], expected)

    def test_retries_a_server_error(self, _sleep):
        replies = [self.http_error(503), io.BytesIO(b"{}")]
        with mock.patch("guard.urllib.request.urlopen", side_effect=replies) as urlopen:
            self.client.pause(self.project)
        self.assertEqual(urlopen.call_count, 2)

    def test_a_refused_token_fails_at_once_without_showing_it(self, _sleep):
        with mock.patch("guard.urllib.request.urlopen", side_effect=self.http_error(403)) as urlopen:
            with self.assertRaises(guard.GuardError) as raised:
                self.client.project("site")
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

"""Tests for agent/collect_status.py: the payload must not state things the record does not.

Run with: python3 -m unittest discover -s test -p 'test_*.py'
"""

import os
import sys
import unittest

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "agent"))

import collect_status as cs  # noqa: E402


class StateTests(unittest.TestCase):
    """A stream is waiting only when its report says so, not when a word appears in it."""

    def test_prose_mention_of_stopped_is_not_waiting(self):
        self.assertEqual(
            cs.state_for("Freeze respected: nothing was stopped, both pipelines are working.", 2),
            ("working", "working now"),
        )

    def test_prose_mention_of_blocked_is_not_waiting(self):
        state, _ = cs.state_for("Unblocked the deploy; blocked tickets are all closed now.", 5)
        self.assertEqual(state, "working")

    def test_a_real_state_claim_is_waiting(self):
        self.assertEqual(
            cs.state_for("Waiting on his decision about the deploy window.", 2),
            ("waiting", "waiting for a decision"),
        )

    def test_blocked_by_is_waiting(self):
        self.assertEqual(cs.state_for("Blocked by the missing API key.", 3)[0], "waiting")

    def test_no_report_and_old_activity_is_quiet(self):
        self.assertEqual(cs.state_for("", 90)[0], "quiet")

    def test_only_the_first_line_is_read(self):
        report = "Deploy is green.\nBlocked tickets are all closed, nothing waiting on him."
        self.assertEqual(cs.state_for(report, 2)[0], "working")


class UsageTests(unittest.TestCase):
    """The Usage card needs a usage block, built from the same task rows the streams use."""

    RULES = [(("autonomous build",), "sprout-build", "Sprout build")]

    def test_usage_comes_from_task_cost(self):
        tasks = [{"name": "sprout autonomous build", "cost_today_pct": 0.08}]
        usage = cs.usage_from_tasks(tasks, self.RULES)
        self.assertIsNotNone(usage)
        self.assertEqual(usage["percent_used"], 8)
        self.assertEqual(usage["streams"], [{"name": "Sprout build", "percent_used": 8.0}])
        self.assertIn("updated_at", usage)

    def test_platform_spend_counts_in_the_total(self):
        tasks = [
            {"name": "sprout autonomous build", "cost_today_pct": 0.08},
            {"name": "platform thing", "cost_today_pct": 0.5},
        ]
        usage = cs.usage_from_tasks(tasks, self.RULES)
        self.assertEqual(usage["percent_used"], 58)
        self.assertEqual([row["percent_used"] for row in usage["streams"]], [50.0, 8.0])

    def test_no_cost_means_no_usage_block(self):
        self.assertIsNone(cs.usage_from_tasks([{"name": "x", "cost_today_pct": 0}], self.RULES))

    def test_usage_is_capped_at_100(self):
        tasks = [{"name": "a", "cost_today_pct": 0.9}, {"name": "b", "cost_today_pct": 0.9}]
        self.assertEqual(cs.usage_from_tasks(tasks, self.RULES)["percent_used"], 100)


class SummaryTests(unittest.TestCase):
    """A stream with no report in the window says so; it does not get an empty cell."""

    def test_no_report_says_so_instead_of_leaving_the_cell_empty(self):
        summary, state, label = cs.summary_for([], 4)
        self.assertEqual(summary, "active, no report in the last 8h")
        self.assertEqual(state, "working")

    def test_no_report_and_cold_activity_is_quiet(self):
        summary, state, _ = cs.summary_for([], 300)
        self.assertEqual(summary, "active, no report in the last 8h")
        self.assertEqual(state, "quiet")

    def test_a_report_is_quoted_by_its_first_line_only(self):
        summary, state, _ = cs.summary_for([("2026-12-09T10:00:00+00:00", "Waiting on his decision.\nThe rest is detail.")], 30)
        self.assertEqual(summary, "Waiting on his decision.")
        self.assertEqual(state, "waiting")

    def test_the_window_in_the_sentence_is_the_window_used(self):
        summary, _, _ = cs.summary_for([], 4, window_hours=2)
        self.assertEqual(summary, "active, no report in the last 2h")

    def test_a_long_first_line_is_clipped(self):
        summary, _, _ = cs.summary_for([("2026-12-09T10:00:00+00:00", "x" * 400)], 5)
        self.assertLessEqual(len(summary), cs.SUMMARY_CHARS)


if __name__ == "__main__":
    unittest.main()

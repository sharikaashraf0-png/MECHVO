"""Dashboard revenue periods follow the Asia/Kolkata business calendar."""

import unittest
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

from app.admin_dashboard import _period_buckets


BUSINESS_TZ = ZoneInfo("Asia/Kolkata")


class AdminDashboardPeriodTests(unittest.TestCase):
    def test_december_first_payment_after_midnight_is_in_december_revenue(self) -> None:
        now = datetime(2026, 12, 1, 0, 30, tzinfo=BUSINESS_TZ)
        start, end, buckets = _period_buckets("this_month", now)
        paid_at = datetime(2026, 12, 1, 0, 9, 6, tzinfo=BUSINESS_TZ)

        self.assertEqual(start, datetime(2026, 12, 1, tzinfo=BUSINESS_TZ))
        self.assertEqual(end, datetime(2027, 1, 1, tzinfo=BUSINESS_TZ))
        self.assertGreaterEqual(paid_at, start)
        self.assertLess(paid_at, end)
        self.assertGreaterEqual(paid_at, buckets[0][0])
        self.assertLess(paid_at, buckets[0][1])
        self.assertEqual(start.astimezone(timezone.utc), datetime(2026, 11, 30, 18, 30, tzinfo=timezone.utc))

    def test_month_end_uses_exclusive_next_month_boundary(self) -> None:
        now = datetime(2026, 12, 20, 12, tzinfo=BUSINESS_TZ)
        start, end, _ = _period_buckets("this_month", now)
        last_moment = datetime(2026, 12, 31, 23, 59, 59, 999999, tzinfo=BUSINESS_TZ)
        next_month = datetime(2027, 1, 1, tzinfo=BUSINESS_TZ)

        self.assertLessEqual(start, last_moment)
        self.assertLess(last_moment, end)
        self.assertEqual(end, next_month)
        self.assertFalse(start <= next_month < end)

    def test_week_starts_monday_and_ends_before_next_monday_in_business_time(self) -> None:
        now = datetime(2027, 1, 1, 0, 30, tzinfo=BUSINESS_TZ)  # Friday
        start, end, buckets = _period_buckets("this_week", now)
        sunday_end = datetime(2027, 1, 3, 23, 59, 59, 999999, tzinfo=BUSINESS_TZ)
        next_monday = datetime(2027, 1, 4, tzinfo=BUSINESS_TZ)

        self.assertEqual(start, datetime(2026, 12, 28, tzinfo=BUSINESS_TZ))
        self.assertEqual(end, next_monday)
        self.assertLess(sunday_end, end)
        self.assertEqual(len(buckets), 7)
        self.assertEqual(buckets[0][0], start)
        self.assertEqual(buckets[-1][1], end)

    def test_day_and_intraday_buckets_use_business_midnight(self) -> None:
        now = datetime(2026, 11, 30, 19, 0, tzinfo=timezone.utc)  # Dec 1, 00:30 IST
        start, end, buckets = _period_buckets("today", now)
        next_midnight = datetime(2026, 12, 2, tzinfo=BUSINESS_TZ)

        self.assertEqual(start, datetime(2026, 12, 1, tzinfo=BUSINESS_TZ))
        self.assertEqual(end, next_midnight)
        self.assertEqual(len(buckets), 6)
        self.assertEqual(buckets[0][0], start)
        self.assertEqual(buckets[-1][1], end)
        self.assertEqual(buckets[0][1].astimezone(timezone.utc), datetime(2026, 11, 30, 22, 30, tzinfo=timezone.utc))


if __name__ == "__main__":
    unittest.main()

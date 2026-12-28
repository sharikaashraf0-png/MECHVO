"""Regression tests for Admin Dashboard response validation."""

import unittest

from app.schemas import AdminDashboardRead


class AdminDashboardSchemaTests(unittest.TestCase):
    def test_quotation_sent_rental_request_is_valid_dashboard_response(self) -> None:
        response = AdminDashboardRead.model_validate(
            {
                "period": "this_month",
                "equipment_counts": {},
                "customer_count": 0,
                "booking_counts": {},
                "booking_value_total": "0.00",
                "completed_transaction_count": 0,
                "recent_bookings": [],
                "recent_rental_requests": [
                    {
                        "id": 25,
                        "customer_name": "Request Customer",
                        "equipment_name": "Motor Grader",
                        "start_date": "2026-12-05",
                        "end_date": "2026-12-08",
                        "status": "quotation_sent",
                        "created_at": "2026-12-20T15:00:00Z",
                    }
                ],
                "payment_statuses": {},
                "collected_total": "0.00",
                "revenue_buckets": [],
                "equipment_revenue": [],
                "maintenance_alerts": [],
                "admin_notifications": [],
            }
        )

        self.assertEqual(
            response.recent_rental_requests[0].status,
            "quotation_sent",
        )


if __name__ == "__main__":
    unittest.main()

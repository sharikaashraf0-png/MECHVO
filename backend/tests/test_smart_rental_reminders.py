"""Tests for one-time reminders derived from persisted rental dates and status."""

import unittest
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from zoneinfo import ZoneInfo

from sqlalchemy import create_engine, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.models import Base, Booking, Equipment, Mobilization, Notification, User
from app.rental_reminders import generate_smart_rental_reminders


class SmartRentalReminderTests(unittest.TestCase):
    def setUp(self) -> None:
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.session_factory = sessionmaker(bind=self.engine, expire_on_commit=False)
        self.db = self.session_factory()
        self.today = date(2027, 2, 10)
        self.timezone = ZoneInfo("Asia/Kolkata")
        self.customer = User(
            full_name="Reminder Customer",
            email="reminder.customer@example.invalid",
            hashed_password="not-used",
            role="customer",
        )
        self.admin = User(
            full_name="Reminder Admin",
            email="reminder.admin@example.invalid",
            hashed_password="not-used",
            role="admin",
        )
        self.db.add_all((self.customer, self.admin))
        self.db.flush()
        self.equipment = Equipment(
            owner_id=self.admin.id,
            name="Mini excavator",
            category="Medium Construction Equipment",
            equipment_size="Medium",
            daily_rate=9000,
            availability_status="available",
        )
        self.db.add(self.equipment)
        self.db.commit()

    def tearDown(self) -> None:
        self.db.close()
        Base.metadata.drop_all(self.engine)
        self.engine.dispose()

    def add_booking(
        self,
        *,
        booking_status: str,
        start_date: date,
        end_date: date,
        scheduled_delivery_at: datetime | None = None,
        mobilization_status: str | None = None,
        returned: bool = False,
    ) -> Booking:
        booking = Booking(
            customer_id=self.customer.id,
            equipment_id=self.equipment.id,
            start_date=start_date,
            end_date=end_date,
            total_amount=Decimal("18000.00"),
            booking_status=booking_status,
        )
        self.db.add(booking)
        self.db.flush()
        if mobilization_status is not None:
            delivered = mobilization_status in {"delivered", "return_scheduled", "collected", "returned"}
            returned_at = (
                datetime.combine(self.today - timedelta(days=1), time(12), tzinfo=timezone.utc)
                if returned else None
            )
            self.db.add(Mobilization(
                booking_id=booking.id,
                status=mobilization_status,
                destination_address="Customer site",
                scheduled_delivery_at=scheduled_delivery_at,
                dispatched_at=(
                    datetime.combine(self.today - timedelta(days=3), time(12), tzinfo=timezone.utc)
                    if delivered else None
                ),
                delivered_at=(
                    datetime.combine(self.today - timedelta(days=2), time(12), tzinfo=timezone.utc)
                    if delivered else None
                ),
                collected_at=(
                    datetime.combine(self.today - timedelta(days=1), time(10), tzinfo=timezone.utc)
                    if returned else None
                ),
                returned_at=returned_at,
                created_by=self.admin.id,
                updated_by=self.admin.id,
            ))
        self.db.flush()
        return booking

    def test_generates_each_due_reminder_for_the_correct_customer(self) -> None:
        delivery = self.add_booking(
            booking_status="approved",
            start_date=self.today + timedelta(days=5),
            end_date=self.today + timedelta(days=10),
            scheduled_delivery_at=datetime.combine(
                self.today + timedelta(days=1), time(15), tzinfo=self.timezone,
            ),
            mobilization_status="dispatched",
        )
        starting = self.add_booking(
            booking_status="approved",
            start_date=self.today + timedelta(days=1),
            end_date=self.today + timedelta(days=5),
        )
        returning_tomorrow = self.add_booking(
            booking_status="active",
            start_date=self.today - timedelta(days=2),
            end_date=self.today + timedelta(days=1),
            mobilization_status="delivered",
        )
        due_today = self.add_booking(
            booking_status="active",
            start_date=self.today - timedelta(days=2),
            end_date=self.today,
        )
        overdue = self.add_booking(
            booking_status="active",
            start_date=self.today - timedelta(days=5),
            end_date=self.today - timedelta(days=1),
        )
        self.db.commit()

        self.assertEqual(generate_smart_rental_reminders(self.db, self.today, self.timezone), 5)
        notifications = self.db.scalars(select(Notification).order_by(Notification.booking_id)).all()
        self.assertEqual(
            {item.booking_status for item in notifications},
            {
                "delivery_reminder",
                "rental_start_reminder",
                "return_tomorrow_reminder",
                "return_due_today_reminder",
                "return_overdue_reminder",
            },
        )
        expected = {
            delivery.id: "delivery_reminder",
            starting.id: "rental_start_reminder",
            returning_tomorrow.id: "return_tomorrow_reminder",
            due_today.id: "return_due_today_reminder",
            overdue.id: "return_overdue_reminder",
        }
        self.assertEqual(
            {item.booking_id: item.booking_status for item in notifications},
            expected,
        )
        self.assertTrue(all(item.customer_id == self.customer.id for item in notifications))

    def test_duplicate_runs_do_not_create_a_second_reminder_of_the_same_type(self) -> None:
        booking = self.add_booking(
            booking_status="approved",
            start_date=self.today + timedelta(days=1),
            end_date=self.today + timedelta(days=4),
        )
        self.db.commit()

        self.assertEqual(generate_smart_rental_reminders(self.db, self.today, self.timezone), 1)
        self.assertEqual(generate_smart_rental_reminders(self.db, self.today, self.timezone), 0)
        notifications = self.db.scalars(
            select(Notification).where(Notification.booking_id == booking.id)
        ).all()
        self.assertEqual(len(notifications), 1)
        self.db.add(Notification(
            customer_id=self.customer.id,
            booking_id=booking.id,
            booking_status="rental_start_reminder",
            title="Duplicate reminder",
            message="The unique reminder index must reject this duplicate.",
        ))
        with self.assertRaises(IntegrityError):
            self.db.commit()
        self.db.rollback()

    def test_cancelled_bookings_and_verified_returns_suppress_reminders(self) -> None:
        self.add_booking(
            booking_status="cancelled",
            start_date=self.today + timedelta(days=1),
            end_date=self.today + timedelta(days=2),
            scheduled_delivery_at=datetime.combine(
                self.today + timedelta(days=1), time(10), tzinfo=self.timezone,
            ),
            mobilization_status="cancelled",
        )
        self.add_booking(
            booking_status="active",
            start_date=self.today - timedelta(days=4),
            end_date=self.today - timedelta(days=1),
            mobilization_status="returned",
            returned=True,
        )
        self.db.commit()

        self.assertEqual(generate_smart_rental_reminders(self.db, self.today, self.timezone), 0)
        self.assertEqual(self.db.scalars(select(Notification)).all(), [])

    def test_rental_start_can_remind_active_booking_but_return_waits_until_start(self) -> None:
        booking = self.add_booking(
            booking_status="active",
            start_date=self.today + timedelta(days=1),
            end_date=self.today + timedelta(days=2),
        )
        self.db.commit()

        self.assertEqual(generate_smart_rental_reminders(self.db, self.today, self.timezone), 1)
        notifications = self.db.scalars(
            select(Notification).where(Notification.booking_id == booking.id)
        ).all()
        self.assertEqual([item.booking_status for item in notifications], ["rental_start_reminder"])

    def test_missing_dates_and_invalid_booking_status_are_ignored(self) -> None:
        invalid = self.add_booking(
            booking_status="unrecognized_status",
            start_date=self.today + timedelta(days=1),
            end_date=self.today + timedelta(days=2),
        )
        self.add_booking(
            booking_status="approved",
            start_date=self.today + timedelta(days=2),
            end_date=self.today + timedelta(days=3),
            scheduled_delivery_at=None,
            mobilization_status="pending_dispatch",
        )
        transient_missing_dates = Booking(
            id=99999,
            booking_status="active",
            start_date=None,
            end_date=None,
        )
        from app.rental_reminders import _reminders_for_booking

        self.db.commit()
        self.assertEqual(generate_smart_rental_reminders(self.db, self.today, self.timezone), 0)
        self.assertEqual(_reminders_for_booking(transient_missing_dates, self.today, self.timezone), [])
        self.assertEqual(
            self.db.scalars(select(Notification).where(Notification.booking_id == invalid.id)).all(),
            [],
        )


if __name__ == "__main__":
    unittest.main()

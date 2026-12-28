"""Create one-time customer reminders from current booking and mobilization data."""

from datetime import date, datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, joinedload

from app.models import Booking, Notification

REMINDER_TYPES = (
    "delivery_reminder",
    "rental_start_reminder",
    "return_tomorrow_reminder",
    "return_due_today_reminder",
    "return_overdue_reminder",
)
REMINDER_BOOKING_STATUSES = {"approved", "active"}
ACTIVE_RENTAL_STATUSES = {"active"}
DELIVERY_MOBILIZATION_STATUSES = {"pending_dispatch", "dispatched"}


def _scheduled_delivery_date(value: datetime | None, timezone: ZoneInfo) -> date | None:
    if value is None:
        return None
    if value.tzinfo is None or value.utcoffset() is None:
        return value.date()
    return value.astimezone(timezone).date()


def _reminders_for_booking(
    booking: Booking,
    today: date,
    timezone: ZoneInfo,
) -> list[tuple[str, str, str]]:
    """Return reminder type, title, and message based on actual stored dates."""
    if booking.booking_status not in REMINDER_BOOKING_STATUSES:
        return []

    booking_id = booking.id
    equipment_name = booking.equipment.name if booking.equipment else "rental equipment"
    booking_number = f"BK-{booking_id}"
    reminders: list[tuple[str, str, str]] = []
    start_date = booking.start_date
    end_date = booking.end_date
    mobilization = booking.mobilization
    returned = bool(mobilization and (mobilization.status == "returned" or mobilization.returned_at))

    if (
        booking.booking_status == "approved"
        and mobilization is not None
        and mobilization.status in DELIVERY_MOBILIZATION_STATUSES
        and mobilization.delivered_at is None
        and mobilization.scheduled_delivery_at is not None
        and _scheduled_delivery_date(mobilization.scheduled_delivery_at, timezone)
        == today + timedelta(days=1)
    ):
        delivery_date = _scheduled_delivery_date(mobilization.scheduled_delivery_at, timezone)
        reminders.append((
            "delivery_reminder",
            "Upcoming Equipment Delivery",
            f"Delivery of {equipment_name} for booking {booking_number} is scheduled for {delivery_date:%B %d, %Y}.",
        ))

    if (
        booking.booking_status in REMINDER_BOOKING_STATUSES
        and start_date is not None
        and start_date == today + timedelta(days=1)
    ):
        reminders.append((
            "rental_start_reminder",
            "Rental Starts Tomorrow",
            f"Your rental of {equipment_name} for booking {booking_number} starts tomorrow, {start_date:%B %d, %Y}.",
        ))

    # Return reminders require an active rental that has already started and
    # no verified return. Completed/cancelled bookings are never reminded.
    if (
        booking.booking_status in ACTIVE_RENTAL_STATUSES
        and not returned
        and getattr(getattr(booking, 'mobilization', None), 'status', None)
        not in {'collected', 'returned'}
        and start_date is not None
        and end_date is not None
        and start_date <= today
    ):
        if end_date == today + timedelta(days=1):
            reminders.append((
                "return_tomorrow_reminder",
                "Upcoming Equipment Return",
                f"Your rental of {equipment_name} for booking {booking_number} is scheduled to end tomorrow, {end_date:%B %d, %Y}. Please arrange its return.",
            ))
        elif end_date == today:
            reminders.append((
                "return_due_today_reminder",
                "Equipment Return Due Today",
                f"Your rental of {equipment_name} for booking {booking_number} is due for return today, {end_date:%B %d, %Y}.",
            ))
        elif end_date < today:
            reminders.append((
                "return_overdue_reminder",
                "Equipment Return Overdue",
                f"The rental of {equipment_name} for booking {booking_number} was due for return on {end_date:%B %d, %Y}. Please contact MECHVO about the return.",
            ))

    return reminders


def generate_smart_rental_reminders(
    db: Session,
    today: date,
    timezone: ZoneInfo,
) -> int:
    """Persist due reminders, using a partial unique index to protect concurrent jobs."""
    bookings = db.scalars(
        select(Booking)
        .where(Booking.booking_status.in_(REMINDER_BOOKING_STATUSES))
        .options(
            joinedload(Booking.equipment),
            joinedload(Booking.mobilization),
        )
    ).unique().all()
    known = set(db.execute(
        select(Notification.booking_id, Notification.booking_status).where(
            Notification.booking_status.in_(REMINDER_TYPES)
        )
    ).all())

    created = 0
    for booking in bookings:
        for reminder_type, title, message in _reminders_for_booking(booking, today, timezone):
            key = (booking.id, reminder_type)
            if key in known:
                continue
            try:
                with db.begin_nested():
                    db.add(Notification(
                        customer_id=booking.customer_id,
                        booking_id=booking.id,
                        booking_status=reminder_type,
                        title=title,
                        message=message,
                    ))
                    db.flush()
            except IntegrityError as error:
                # Another worker inserted this booking/type after our read.
                error_text = str(error.orig).casefold()
                if (
                    "uq_notifications_booking_reminder_type" in error_text
                    or "unique constraint failed: notifications.booking_id, notifications.booking_status"
                    in error_text
                ):
                    continue
                raise
            known.add(key)
            created += 1

    db.commit()
    return created

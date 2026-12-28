"""Calculate physical equipment status from current booking and return state."""

from datetime import date

from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.models import Booking as BookingModel
from app.models import Mobilization as MobilizationModel


def currently_rented_equipment_ids(
    db: Session,
    equipment_ids: set[int],
    as_of: date,
) -> set[int]:
    """Return units with a started, physically delivered rental not yet returned."""
    if not equipment_ids:
        return set()

    no_mobilization_active_booking = and_(
        MobilizationModel.id.is_(None),
        BookingModel.booking_status == "active",
    )
    delivered_mobilization = and_(
        MobilizationModel.status.in_(("delivered", "return_scheduled", "collected")),
        MobilizationModel.delivered_at.is_not(None),
        BookingModel.booking_status.in_(
            ("active", "cancellation_requested")
        ),
    )
    statement = (
        select(BookingModel.equipment_id)
        .outerjoin(
            MobilizationModel,
            MobilizationModel.booking_id == BookingModel.id,
        )
        .where(
            BookingModel.equipment_id.in_(equipment_ids),
            BookingModel.start_date <= as_of,
            or_(no_mobilization_active_booking, delivered_mobilization),
        )
        .distinct()
    )
    return set(db.scalars(statement).all())


def calculated_availability_status(
    stored_status: str,
    is_currently_rented: bool,
) -> str:
    """Preserve maintenance; otherwise expose the state implied by live rentals."""
    if stored_status == "maintenance":
        return "maintenance"
    if is_currently_rented:
        return "rented"
    if stored_status == "rented":
        return "available"
    return stored_status

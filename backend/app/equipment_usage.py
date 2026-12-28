from datetime import datetime
from decimal import Decimal

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.auth import get_current_user, get_db
from app.models import Booking, Equipment, EquipmentUsageLog, User
from app.schemas import EquipmentUsageLogCreate, EquipmentUsageLogRead


router = APIRouter(prefix="/equipment-usage", tags=["Equipment Usage"])


def require_admin(current_user: User = Depends(get_current_user)) -> User:
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator access is required.",
        )
    return current_user


def _usage_response(record, booking, customer, equipment):
    start = datetime.strptime(record.start_time, "%H:%M")
    end = datetime.strptime(record.end_time, "%H:%M")

    shift_hours = Decimal(str((end - start).total_seconds() / 3600))
    working_hours = shift_hours - record.idle_hours - record.breakdown_hours

    return {
        "id": record.id,
        "booking_id": booking.id,
        "customer_name": customer.full_name,
        "equipment_name": equipment.name,
        "work_date": record.work_date,
        "operator_name": record.operator_name,
        "site": record.site,
        "start_time": record.start_time,
        "end_time": record.end_time,
        "shift_hours": shift_hours,
        "idle_hours": record.idle_hours,
        "breakdown_hours": record.breakdown_hours,
        "working_hours": working_hours,
        "fuel_liters": record.fuel_liters,
        "status": record.status,
        "breakdown_note": record.breakdown_note,
        "activity_notes": record.activity_notes,
        "created_at": record.created_at,
    }


@router.get("/admin/bookings")
def list_active_bookings(
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Bookings currently active and eligible for daily usage records."""

    rows = db.execute(
        select(Booking, User, Equipment)
        .join(User, Booking.customer_id == User.id)
        .join(Equipment, Booking.equipment_id == Equipment.id)
        .where(Booking.booking_status == "active")
        .order_by(Booking.start_date.desc(), Booking.id.desc())
    ).all()

    return [
        {
            "id": booking.id,
            "booking_code": f"BK-{booking.id}",
            "customer_name": customer.full_name,
            "equipment_name": equipment.name,
            "equipment_id": equipment.id,
            "start_date": booking.start_date,
            "end_date": booking.end_date,
            "site": booking.delivery_address,
            "status": booking.booking_status,
        }
        for booking, customer, equipment in rows
    ]


@router.get("/admin/records", response_model=list[EquipmentUsageLogRead])
def list_all_usage_records(
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """All usage records for the administrator."""

    rows = db.execute(
        select(EquipmentUsageLog, Booking, User, Equipment)
        .join(Booking, EquipmentUsageLog.booking_id == Booking.id)
        .join(User, Booking.customer_id == User.id)
        .join(Equipment, Booking.equipment_id == Equipment.id)
        .order_by(
            EquipmentUsageLog.work_date.desc(),
            EquipmentUsageLog.id.desc(),
        )
    ).all()

    return [
        _usage_response(record, booking, customer, equipment)
        for record, booking, customer, equipment in rows
    ]


@router.post(
    "/admin/records",
    response_model=EquipmentUsageLogRead,
    status_code=status.HTTP_201_CREATED,
)
def create_usage_record(
    payload: EquipmentUsageLogCreate,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    """Create a daily usage record for an active booking."""

    booking = db.scalar(
        select(Booking).where(Booking.id == payload.booking_id)
    )

    if booking is None:
        raise HTTPException(status_code=404, detail="Booking not found.")

    if booking.booking_status != "active":
        raise HTTPException(
            status_code=400,
            detail="Usage can only be recorded for an active booking.",
        )

    if payload.work_date < booking.start_date or payload.work_date > booking.end_date:
        raise HTTPException(
            status_code=400,
            detail="Work date must be within the booking rental dates.",
        )

    record = EquipmentUsageLog(
        booking_id=booking.id,
        work_date=payload.work_date,
        operator_name=payload.operator_name,
        site=payload.site,
        start_time=payload.start_time,
        end_time=payload.end_time,
        idle_hours=payload.idle_hours,
        breakdown_hours=payload.breakdown_hours,
        fuel_liters=payload.fuel_liters,
        status=payload.status,
        breakdown_note=payload.breakdown_note,
        activity_notes=payload.activity_notes,
        created_by=admin.id,
    )

    try:
        db.add(record)
        db.commit()
        db.refresh(record)
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=500,
            detail="Could not save the equipment usage record.",
        )

    customer = db.get(User, booking.customer_id)
    equipment = db.get(Equipment, booking.equipment_id)

    return _usage_response(record, booking, customer, equipment)


@router.get(
    "/my-bookings/{booking_id}",
    response_model=list[EquipmentUsageLogRead],
)
def get_my_booking_usage(
    booking_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """A customer can view usage records only for their own booking."""

    booking = db.scalar(
        select(Booking).where(
            Booking.id == booking_id,
            Booking.customer_id == current_user.id,
        )
    )

    if booking is None:
        raise HTTPException(status_code=404, detail="Booking not found.")

    customer = db.get(User, booking.customer_id)
    equipment = db.get(Equipment, booking.equipment_id)

    records = db.scalars(
        select(EquipmentUsageLog)
        .where(EquipmentUsageLog.booking_id == booking.id)
        .order_by(
            EquipmentUsageLog.work_date.desc(),
            EquipmentUsageLog.id.desc(),
        )
    ).all()

    return [
        _usage_response(record, booking, customer, equipment)
        for record in records
    ]


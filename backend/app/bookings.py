"""Customer rental requests and administrator booking management."""

from datetime import date, datetime, timezone
from typing import cast

from fastapi import APIRouter, Depends, HTTPException, Path, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, joinedload, selectinload

from app.auth import get_current_user, get_db
from app.models import AdminNotification as AdminNotificationModel
from app.models import Booking as BookingModel
from app.models import Equipment as EquipmentModel
from app.models import Mobilization as MobilizationModel
from app.models import MobilizationInspection as MobilizationInspectionModel
from app.models import MobilizationStatusEvent as MobilizationStatusEventModel
from app.models import Notification as NotificationModel
from app.models import User as UserModel
from app.schemas import (
    BookingCreate,
    BookingDeliveryAddressUpdate,
    BookingRead,
    BookingStatus,
    BookingStatusUpdate,
)

router = APIRouter(prefix="/bookings", tags=["Bookings"])
ACTIVE_BOOKING_STATUSES = (
    "pending",
    "approved",
    "cancellation_requested",
    "active",
)
VALID_TRANSITIONS = {
    "pending": {"approved", "rejected"},
    "approved": {"active"},
    "cancellation_requested": {"cancelled", "approved"},
    "active": {"completed"},
    "rejected": set(),
    "completed": set(),
    "cancelled": set(),
}


def _booking_response(booking: BookingModel) -> BookingRead:
    return BookingRead(
        id=booking.id,
        customer_id=booking.customer_id,
        customer_name=booking.customer.full_name,
        customer_email=booking.customer.email,
        customer_phone=booking.customer.phone,
        equipment_id=booking.equipment_id,
        rental_listing_id=booking.rental_listing_id,
        rental_request_id=booking.rental_request_id,
        notes=booking.notes,
        customer_confirmation_required=booking.customer_confirmation_required,
        customer_confirmed_at=booking.customer_confirmed_at,
        estimated_delivery_date=booking.estimated_delivery_date,
        equipment_name=booking.equipment.name,
        equipment_category=booking.equipment.category,
        equipment_size=booking.equipment.equipment_size,
        equipment_brand=booking.equipment.brand,
        equipment_model=booking.equipment.model,
        equipment_location=booking.equipment.location,
        image_url=booking.equipment.image_url,
        daily_rate=booking.daily_rate or booking.equipment.daily_rate,
        start_date=booking.start_date,
        end_date=booking.end_date,
        delivery_address=booking.delivery_address,
        total_amount=booking.total_amount,
        booking_status=cast(BookingStatus, booking.booking_status),
        created_at=booking.created_at,
    )


def _load_booking_statement():
    return select(BookingModel).options(
        joinedload(BookingModel.customer),
        joinedload(BookingModel.equipment),
        selectinload(BookingModel.quotations),
    )


def apply_booking_status_change(
    db: Session,
    booking: BookingModel,
    next_status: str,
) -> None:
    """Apply one permitted status change and its existing customer notification."""
    previous_status = booking.booking_status
    if next_status == previous_status:
        return
    if next_status not in VALID_TRANSITIONS.get(previous_status, set()):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"A booking cannot move from {previous_status} to {next_status}.",
        )

    booking.booking_status = next_status
    notification_content = {
        ("pending", "approved"): (
            "approved",
            "Booking Approved",
            f"Your booking request BK-{booking.id} for {booking.equipment.name} has been approved.",
        ),
        ("pending", "rejected"): (
            "rejected",
            "Booking Rejected",
            f"Your booking request BK-{booking.id} for {booking.equipment.name} has been rejected.",
        ),
        ("active", "completed"): (
            "completed",
            "Booking Completed",
            f"Your booking BK-{booking.id} for {booking.equipment.name} has been marked completed.",
        ),
        ("cancellation_requested", "cancelled"): (
            "cancellation_approved",
            "Cancellation Approved",
            f"Your cancellation request for booking BK-{booking.id} has been approved.",
        ),
        ("cancellation_requested", "approved"): (
            "cancellation_rejected",
            "Cancellation Request Declined",
            f"Your cancellation request for booking BK-{booking.id} was declined. The booking remains approved.",
        ),
    }.get((previous_status, next_status))
    if notification_content:
        notification_status, title, message = notification_content
        db.add(
            NotificationModel(
                customer_id=booking.customer_id,
                booking_id=booking.id,
                booking_status=notification_status,
                title=title,
                message=message,
            )
        )


def cancel_pending_mobilization(
    db: Session,
    mobilization: MobilizationModel,
    current_user: UserModel,
    note: str | None = None,
) -> None:
    """Cancel a mobilization only before dispatch; caller owns the transaction."""
    if mobilization.status != "pending_dispatch":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A mobilization can only be cancelled before dispatch.",
        )
    now = datetime.now(timezone.utc)
    previous_status = mobilization.status
    mobilization.status = "cancelled"
    mobilization.updated_by = current_user.id
    mobilization.updated_at = now
    mobilization.status_events.append(
        MobilizationStatusEventModel(
            previous_status=previous_status,
            status="cancelled",
            note=(
                note
                or "Mobilization cancelled with the approved booking cancellation."
            ),
            actor=current_user,
            actor_user_id=current_user.id,
        )
    )


@router.get("", response_model=list[BookingRead])
def list_bookings(
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> list[BookingRead]:
    """Return all bookings to admins and only the caller's bookings to customers."""
    statement = _load_booking_statement().order_by(
        BookingModel.created_at.desc(), BookingModel.id.desc()
    )
    if current_user.role != "admin":
        statement = statement.where(BookingModel.customer_id == current_user.id)
    try:
        bookings = db.scalars(statement).unique().all()
        return [_booking_response(booking) for booking in bookings]
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Bookings could not be loaded. Check the database connection.",
        ) from None


@router.post("", response_model=BookingRead, status_code=status.HTTP_201_CREATED)
def create_booking(
    booking_data: BookingCreate,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> BookingRead:
    """Save a rental request for the authenticated customer."""
    if current_user.role != "customer":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only customer accounts can submit booking requests.",
        )
    if booking_data.start_date < date.today():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="The rental start date cannot be in the past.",
        )

    equipment = db.scalar(
        select(EquipmentModel)
        .where(EquipmentModel.id == booking_data.equipment_id)
        .with_for_update()
    )
    if equipment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Equipment was not found.",
        )
    if equipment.availability_status != "available":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This equipment is not currently available for booking.",
        )

    conflict = db.scalar(
        select(BookingModel.id).where(
            BookingModel.equipment_id == equipment.id,
            BookingModel.booking_status.in_(ACTIVE_BOOKING_STATUSES),
            BookingModel.start_date < booking_data.end_date,
            BookingModel.end_date > booking_data.start_date,
        )
    )
    if conflict is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This equipment already has a booking during the selected dates.",
        )

    rental_days = (booking_data.end_date - booking_data.start_date).days
    booking = BookingModel(
        customer_id=current_user.id,
        equipment_id=equipment.id,
        daily_rate=equipment.daily_rate,
        start_date=booking_data.start_date,
        end_date=booking_data.end_date,
        delivery_address=booking_data.delivery_address,
        notes=booking_data.notes,
        total_amount=equipment.daily_rate * rental_days,
        booking_status="pending",
        customer_confirmation_required=True,
    )
    db.add(booking)
    try:
        db.commit()
        db.refresh(booking)
        return _booking_response(booking)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The booking conflicts with existing database records.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The booking could not be saved. Check the database connection.",
        ) from None


@router.post("/{booking_id}/confirm", response_model=BookingRead)
def confirm_booking(
    booking_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> BookingRead:
    """Persist a customer's post-approval confirmation after rechecking stock."""
    if current_user.role != "customer":
        raise HTTPException(status_code=403, detail="Only customers can confirm their bookings.")
    try:
        booking = db.scalar(
            _load_booking_statement()
            .where(
                BookingModel.id == booking_id,
                BookingModel.customer_id == current_user.id,
            )
            .with_for_update(of=BookingModel)
        )
        if booking is None:
            raise HTTPException(status_code=404, detail="Booking was not found.")
        if booking.booking_status != "approved":
            raise HTTPException(status_code=409, detail="Only an approved booking can be confirmed.")
        if not booking.customer_confirmation_required:
            raise HTTPException(status_code=409, detail="Customer confirmation is not required for this booking.")
        if booking.customer_confirmed_at is not None:
            return _booking_response(booking)

        equipment = db.scalar(
            select(EquipmentModel)
            .where(EquipmentModel.id == booking.equipment_id)
            .with_for_update(of=EquipmentModel)
        )
        if equipment is None or equipment.availability_status != "available":
            raise HTTPException(status_code=409, detail="This equipment is no longer available for these dates.")
        conflict = db.scalar(
            select(BookingModel.id).where(
                BookingModel.equipment_id == booking.equipment_id,
                BookingModel.id != booking.id,
                BookingModel.booking_status.in_(ACTIVE_BOOKING_STATUSES),
                BookingModel.start_date < booking.end_date,
                BookingModel.end_date > booking.start_date,
            ).limit(1)
        )
        if conflict is not None:
            raise HTTPException(status_code=409, detail="This equipment is no longer available for these dates.")

        booking.customer_confirmed_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(booking)
        return _booking_response(booking)
    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(status_code=503, detail="The booking confirmation could not be saved.") from None


@router.patch(
    "/{booking_id}/delivery-address",
    response_model=BookingRead,
)
def update_booking_delivery_address(
    address_update: BookingDeliveryAddressUpdate,
    booking_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> BookingRead:
    """Let a customer confirm their own booking's job-site address."""
    if current_user.role != "customer":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only customers can update a booking delivery address.",
        )

    try:
        booking = db.scalar(
            select(BookingModel)
            .where(
                BookingModel.id == booking_id,
                BookingModel.customer_id == current_user.id,
            )
            .with_for_update(of=BookingModel)
        )
        if booking is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Booking was not found.",
            )
        if booking.booking_status == "completed":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Completed bookings are read-only.",
            )
        existing_mobilization = db.scalar(
            select(MobilizationModel.id).where(
                MobilizationModel.booking_id == booking.id
            )
        )
        if existing_mobilization is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="The delivery address cannot be changed after mobilization creation.",
            )

        booking.delivery_address = address_update.delivery_address
        db.flush()
        response = _booking_response(booking)
        db.commit()
        return response
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The delivery address conflicts with an existing booking update.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The booking delivery address could not be updated.",
        ) from None


@router.post("/{booking_id}/cancel", response_model=BookingRead)
def request_booking_cancellation(
    booking_id: int,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> BookingRead:
    """Cancel a pending booking or submit an Admin-reviewed cancellation request."""
    if current_user.role != "customer":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only customers can cancel or request cancellation of bookings.",
        )

    equipment_id = db.scalar(
        select(BookingModel.equipment_id).where(
            BookingModel.id == booking_id,
            BookingModel.customer_id == current_user.id,
        )
    )
    if equipment_id is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Booking was not found.",
        )
    db.scalar(
        select(EquipmentModel.id)
        .where(EquipmentModel.id == equipment_id)
        .with_for_update()
    )
    booking = db.scalar(
        select(BookingModel)
        .where(
            BookingModel.id == booking_id,
            BookingModel.customer_id == current_user.id,
        )
        .with_for_update()
    )
    if booking is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Booking was not found.",
        )

    if booking.booking_status == "pending":
        next_status = "cancelled"
    elif booking.booking_status == "approved":
        next_status = "cancellation_requested"
    else:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only pending or approved bookings can be cancelled or have cancellation requested.",
        )

    if next_status == "cancellation_requested":
        admin_ids = db.scalars(
            select(UserModel.id).where(
                UserModel.role == "admin",
                UserModel.is_active.is_(True),
            )
        ).all()
        if not admin_ids:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="No active Admin is available to review cancellation requests.",
            )
        for admin_id in admin_ids:
            db.add(
                AdminNotificationModel(
                    admin_id=admin_id,
                    booking_id=booking.id,
                    event_type="cancellation_requested",
                    title=f"Cancellation requested for BK-{booking.id}",
                    message=(
                        f"{booking.customer.full_name} requested cancellation of "
                        f"their booking for {booking.equipment.name}."
                    ),
                )
            )

    booking.booking_status = next_status
    try:
        db.commit()
        db.refresh(booking)
        return _booking_response(booking)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The cancellation request conflicts with an existing booking update.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The booking cancellation could not be saved.",
        ) from None


@router.patch("/{booking_id}", response_model=BookingRead)
def update_booking_status(
    booking_id: int,
    status_update: BookingStatusUpdate,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> BookingRead:
    """Advance a booking through its supported administrator-reviewed statuses."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only an admin can update booking status.",
        )

    try:
        if status_update.booking_status == "cancelled":
            equipment_id = db.scalar(
                select(BookingModel.equipment_id).where(
                    BookingModel.id == booking_id
                )
            )
            if equipment_id is not None:
                db.scalar(
                    select(EquipmentModel.id)
                    .where(EquipmentModel.id == equipment_id)
                    .with_for_update()
                )

        booking = db.scalar(
            _load_booking_statement()
            .where(BookingModel.id == booking_id)
            .with_for_update(of=BookingModel)
        )
        if booking is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Booking was not found.",
            )

        next_status = status_update.booking_status
        previous_status = booking.booking_status
        if previous_status == "completed":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Completed bookings are read-only.",
            )
        if next_status in {"active", "completed"}:
            mobilization = db.scalar(
                select(MobilizationModel)
                .where(MobilizationModel.booking_id == booking.id)
                .with_for_update(of=MobilizationModel)
            )
            has_passing_return_inspection = False
            if mobilization is not None and mobilization.collected_at is not None:
                has_passing_return_inspection = db.scalar(
                    select(MobilizationInspectionModel.id)
                    .where(
                        MobilizationInspectionModel.mobilization_id == mobilization.id,
                        MobilizationInspectionModel.inspection_type == "return",
                        MobilizationInspectionModel.result == "pass",
                        MobilizationInspectionModel.inspected_at > mobilization.collected_at,
                    )
                    .limit(1)
                ) is not None
            if next_status == "active" and (
                mobilization is None
                or mobilization.status
                not in {"delivered", "return_scheduled", "collected", "returned"}
                or mobilization.delivered_at is None
            ):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A booking can become active only after delivery has been verified through mobilization.",
                )
            if next_status == "completed" and (
                mobilization is None
                or mobilization.status != "returned"
                or mobilization.returned_at is None
                or not has_passing_return_inspection
            ):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A booking can be completed only after equipment is collected and passes return inspection.",
                )
        if (
            next_status == "active"
            and booking.customer_confirmation_required
            and booking.customer_confirmed_at is None
        ):
            raise HTTPException(
                status_code=409,
                detail="Customer confirmation is required before this rental can become active.",
            )
        if next_status != previous_status:
            if next_status not in VALID_TRANSITIONS.get(previous_status, set()):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=f"A booking cannot move from {previous_status} to {next_status}.",
                )

            mobilization = db.scalar(
                select(MobilizationModel)
                .where(MobilizationModel.booking_id == booking.id)
                .with_for_update(of=MobilizationModel)
            )
            if mobilization is not None:
                if (
                    previous_status == "approved"
                    and next_status == "active"
                    and (
                        mobilization.status
                        not in {"delivered", "return_scheduled", "collected"}
                        or mobilization.delivered_at is None
                    )
                ):
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail=(
                            "A booking with a mobilization can become active only "
                            "after delivery has been verified."
                        ),
                    )
                if (
                    previous_status == "active"
                    and next_status == "completed"
                    and (
                        mobilization.status != "returned"
                        or mobilization.returned_at is None
                    )
                ):
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail=(
                            "A booking with a mobilization can be completed only "
                            "after return has been verified."
                        ),
                    )
                if (
                    previous_status == "cancellation_requested"
                    and next_status == "cancelled"
                    and mobilization.status
                    not in {"pending_dispatch", "returned", "cancelled"}
                ):
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail=(
                            "The mobilization must complete collection and return "
                            "before the booking can be cancelled."
                        ),
                    )
                if (
                    previous_status == "cancellation_requested"
                    and next_status == "approved"
                    and mobilization.status
                    in {
                        "return_scheduled",
                        "collected",
                        "returned",
                        "cancelled",
                    }
                ):
                    raise HTTPException(
                        status_code=status.HTTP_409_CONFLICT,
                        detail=(
                            "This cancellation request can no longer be declined "
                            "because the return workflow has started or finished."
                        ),
                    )
                if (
                    previous_status == "cancellation_requested"
                    and next_status == "cancelled"
                    and mobilization.status == "pending_dispatch"
                ):
                    cancel_pending_mobilization(db, mobilization, current_user)

            apply_booking_status_change(db, booking, next_status)

        db.commit()
        db.refresh(booking)
        return _booking_response(booking)
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The booking status notification conflicts with an existing update.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The booking status could not be updated. Check the database connection.",
        ) from None

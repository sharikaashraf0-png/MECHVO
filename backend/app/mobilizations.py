"""Administrator APIs for mobilizations linked to eligible bookings."""

from datetime import datetime, timezone
from decimal import Decimal
from typing import cast

from fastapi import (
    APIRouter,
    Body,
    Depends,
    Header,
    HTTPException,
    Path,
    Query,
    Response,
    status,
)
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, joinedload, selectinload

from app.auth import get_current_user, get_db
from app.bookings import apply_booking_status_change, cancel_pending_mobilization
from app.models import Booking as BookingModel
from app.models import Equipment as EquipmentModel
from app.models import MobilizationChecklistItem as MobilizationChecklistItemModel
from app.models import MobilizationInspection as MobilizationInspectionModel
from app.models import Mobilization as MobilizationModel
from app.models import MobilizationStatusEvent as MobilizationStatusEventModel
from app.models import MobilizationAcknowledgment as MobilizationAcknowledgmentModel
from app.models import Notification as NotificationModel
from app.models import Quotation as QuotationModel
from app.models import User as UserModel
from app.schemas import (
    AdminMobilizationInspectionRead,
    AdminMobilizationBookingRead,
    AdminMobilizationCustomerRead,
    AdminMobilizationEquipmentRead,
    AdminMobilizationRead,
    BookingStatus,
    CustomerMobilizationBookingRead,
    CustomerDeliveryAcknowledgmentRead,
    CustomerMobilizationInspectionSummary,
    CustomerMobilizationRead,
    DeliveryAcknowledgmentOutcome,
    DeliveryAcknowledgmentCreate,
    DeliveryVerificationRequest,
    InspectionResult,
    InspectionType,
    MobilizationChecklistItemCreate,
    MobilizationChecklistItemRead,
    MobilizationActionRequest,
    MobilizationInspectionCreate,
    MobilizationInspectorRead,
    MobilizationFromBookingCreate,
    MobilizationPlanUpdate,
    MobilizationStatus,
    MobilizationStatusEventRead,
    ReturnMobilizationInspectionCreate,
    ReturnScheduleRequest,
)

router = APIRouter(prefix="/admin/mobilizations", tags=["Admin Mobilizations"])
MOBILIZATION_BOOKING_STATUSES = {"approved", "active"}


def is_eligible_mobilization_booking(booking: BookingModel) -> bool:
    """Approved bookings and addressed Active recovery bookings may be mobilized."""
    return (
        booking.booking_status in MOBILIZATION_BOOKING_STATUSES
        and (
            not booking.customer_confirmation_required
            or booking.customer_confirmed_at is not None
        )
        and bool(booking.delivery_address and booking.delivery_address.strip())
    )
customer_router = APIRouter(
    prefix="/customer/mobilizations",
    tags=["Customer Mobilizations"],
)


def require_mobilization_admin(
    current_user: UserModel = Depends(get_current_user),
) -> UserModel:
    """Restrict mobilization management to authenticated Admin accounts."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Admin accounts can manage mobilizations.",
        )
    return current_user


def require_mobilization_customer(
    current_user: UserModel = Depends(get_current_user),
) -> UserModel:
    """Restrict customer mobilization tracking to authenticated customers."""
    if current_user.role != "customer":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Customer accounts can access their mobilizations.",
        )
    return current_user


def _mobilization_statement():
    return select(MobilizationModel).options(
        joinedload(MobilizationModel.booking).joinedload(BookingModel.customer),
        joinedload(MobilizationModel.booking).joinedload(BookingModel.equipment),
        selectinload(MobilizationModel.status_events).joinedload(
            MobilizationStatusEventModel.actor
        ),
    )


def _customer_mobilization_statement(customer_id: int):
    return (
        select(MobilizationModel)
        .where(
            MobilizationModel.booking.has(
                BookingModel.customer_id == customer_id
            )
        )
        .options(
            joinedload(MobilizationModel.booking).joinedload(
                BookingModel.equipment
            ),
            joinedload(MobilizationModel.delivery_inspection),
            selectinload(MobilizationModel.inspections),
        )
    )


def _customer_inspection_summary(
    mobilization: MobilizationModel,
    inspection_type: InspectionType,
) -> CustomerMobilizationInspectionSummary | None:
    if inspection_type == "delivery":
        inspection = mobilization.delivery_inspection
        milestone_start = _as_utc(mobilization.dispatched_at)
        milestone_end = _as_utc(mobilization.delivered_at)
        inspected_at = (
            _as_utc(inspection.inspected_at)
            if inspection is not None
            else None
        )
        if (
            inspection is None
            or inspection.mobilization_id != mobilization.id
            or inspection.inspection_type != "delivery"
            or milestone_start is None
            or milestone_end is None
            or inspected_at is None
            or inspected_at <= milestone_start
            or inspected_at > milestone_end
        ):
            return None
        return CustomerMobilizationInspectionSummary(
            result=cast(InspectionResult, inspection.result),
            inspected_at=inspection.inspected_at,
        )
    else:
        milestone_start = _as_utc(mobilization.collected_at)
        milestone_end = _as_utc(mobilization.returned_at)
        if milestone_start is None:
            return None

    inspections: list[tuple[datetime, MobilizationInspectionModel]] = []
    for inspection in mobilization.inspections:
        inspected_at = _as_utc(inspection.inspected_at)
        if (
            inspection.inspection_type == inspection_type
            and inspected_at is not None
            and inspected_at > milestone_start
            and (milestone_end is None or inspected_at <= milestone_end)
        ):
            inspections.append((inspected_at, inspection))
    if not inspections:
        return None
    _, inspection = max(inspections, key=lambda item: (item[0], item[1].id))
    return CustomerMobilizationInspectionSummary(
        result=cast(InspectionResult, inspection.result),
        inspected_at=inspection.inspected_at,
    )


def _customer_mobilization_response(
    mobilization: MobilizationModel,
) -> CustomerMobilizationRead:
    booking = mobilization.booking
    return CustomerMobilizationRead(
        id=mobilization.id,
        booking=CustomerMobilizationBookingRead(
            booking_number=f"BK-{booking.id}",
            equipment_name=booking.equipment.name,
            start_date=booking.start_date,
            end_date=booking.end_date,
            booking_status=cast(BookingStatus, booking.booking_status),
            customer_confirmed_at=booking.customer_confirmed_at,
        ),
        status=cast(MobilizationStatus, mobilization.status),
        created_at=mobilization.created_at,
        destination_address=mobilization.destination_address,
        scheduled_dispatch_at=mobilization.scheduled_dispatch_at,
        scheduled_delivery_at=mobilization.scheduled_delivery_at,
        dispatched_at=mobilization.dispatched_at,
        delivered_at=mobilization.delivered_at,
        scheduled_collection_at=mobilization.scheduled_collection_at,
        collected_at=mobilization.collected_at,
        returned_at=mobilization.returned_at,
        delivery_inspection=_customer_inspection_summary(
            mobilization,
            "delivery",
        ),
        return_inspection=_customer_inspection_summary(
            mobilization,
            "return",
        ),
    )


def _customer_acknowledgment_response(
    acknowledgment: MobilizationAcknowledgmentModel,
) -> CustomerDeliveryAcknowledgmentRead:
    return CustomerDeliveryAcknowledgmentRead(
        id=acknowledgment.id,
        mobilization_id=acknowledgment.mobilization_id,
        inspection_id=acknowledgment.inspection_id,
        outcome=cast(DeliveryAcknowledgmentOutcome, acknowledgment.outcome),
        comment=acknowledgment.comment,
        acknowledged_at=acknowledgment.acknowledged_at,
    )


def _event_response(
    event: MobilizationStatusEventModel,
) -> MobilizationStatusEventRead:
    return MobilizationStatusEventRead(
        id=event.id,
        previous_status=cast(MobilizationStatus | None, event.previous_status),
        status=cast(MobilizationStatus, event.status),
        note=event.note,
        actor_user_id=event.actor_user_id,
        actor_name=event.actor.full_name,
        created_at=event.created_at,
    )


def _mobilization_response(
    mobilization: MobilizationModel,
) -> AdminMobilizationRead:
    booking = mobilization.booking
    customer = booking.customer
    equipment = booking.equipment
    events = sorted(
        mobilization.status_events,
        key=lambda event: (
            event.created_at.replace(tzinfo=timezone.utc)
            if event.created_at.tzinfo is None
            else event.created_at.astimezone(timezone.utc),
            event.id,
        ),
    )
    return AdminMobilizationRead(
        id=mobilization.id,
        booking_id=mobilization.booking_id,
        status=cast(MobilizationStatus, mobilization.status),
        destination_address=mobilization.destination_address,
        delivery_contact_name=mobilization.delivery_contact_name,
        delivery_contact_phone=mobilization.delivery_contact_phone,
        transport_method=mobilization.transport_method,
        carrier_name=mobilization.carrier_name,
        vehicle_registration=mobilization.vehicle_registration,
        delivery_instructions=mobilization.delivery_instructions,
        driver_name=mobilization.driver_name,
        operator_name=mobilization.operator_name,
        scheduled_dispatch_at=mobilization.scheduled_dispatch_at,
        scheduled_delivery_at=mobilization.scheduled_delivery_at,
        scheduled_collection_at=mobilization.scheduled_collection_at,
        dispatched_at=mobilization.dispatched_at,
        delivered_at=mobilization.delivered_at,
        collected_at=mobilization.collected_at,
        returned_at=mobilization.returned_at,
        created_by=mobilization.created_by,
        updated_by=mobilization.updated_by,
        created_at=mobilization.created_at,
        updated_at=mobilization.updated_at,
        booking=AdminMobilizationBookingRead(
            id=booking.id,
            booking_status=cast(BookingStatus, booking.booking_status),
            start_date=booking.start_date,
            end_date=booking.end_date,
            delivery_address=booking.delivery_address,
            total_amount=booking.total_amount,
            customer=AdminMobilizationCustomerRead(
                id=customer.id,
                full_name=customer.full_name,
                email=customer.email,
                phone=customer.phone,
                company_name=customer.company_name,
            ),
            equipment=AdminMobilizationEquipmentRead(
                id=equipment.id,
                name=equipment.name,
                category=equipment.category,
                brand=equipment.brand,
                model=equipment.model,
                location=equipment.location,
                image_url=equipment.image_url,
                daily_rate=equipment.daily_rate,
            ),
        ),
        status_history=[_event_response(event) for event in events],
    )


def _as_utc(value: datetime | None) -> datetime | None:
    if value is None:
        return None
    if value.tzinfo is None or value.utcoffset() is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _sync_request_quotation_delivery_estimate(
    db: Session,
    booking: BookingModel,
    scheduled_delivery_at: datetime | None,
) -> None:
    quotation = db.scalar(
        select(QuotationModel)
        .where(
            QuotationModel.booking_id == booking.id,
            QuotationModel.rental_request_id.is_not(None),
        )
        .with_for_update(of=QuotationModel)
    )
    if quotation is None:
        return

    scheduled_delivery_at = _as_utc(scheduled_delivery_at)
    next_date = scheduled_delivery_at.date() if scheduled_delivery_at else None
    if next_date is not None and next_date > booking.end_date:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Estimated delivery date cannot be later than the rental end date.",
        )

    previous_date = quotation.estimated_delivery_date
    if previous_date == next_date:
        return

    quotation.estimated_delivery_date = next_date
    quotation.updated_at = datetime.now(timezone.utc)
    if previous_date is None or booking.customer_confirmed_at is None:
        return

    message = (
        f"The estimated delivery date for booking BK-{booking.id} changed to "
        f"{next_date:%B %d, %Y}."
        if next_date is not None
        else f"The estimated delivery date for booking BK-{booking.id} is no longer scheduled."
    )
    db.add(NotificationModel(
        customer_id=booking.customer_id,
        booking_id=booking.id,
        booking_status="estimated_delivery_changed",
        title="Estimated delivery date changed",
        message=message,
    ))


def _load_locked_booking_and_mobilization(
    db: Session,
    mobilization_id: int,
    *,
    lock_equipment: bool = False,
) -> tuple[BookingModel, MobilizationModel]:
    booking_id = db.scalar(
        select(MobilizationModel.booking_id).where(
            MobilizationModel.id == mobilization_id
        )
    )
    if booking_id is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Mobilization was not found.",
        )
    if lock_equipment:
        equipment_id = db.scalar(
            select(BookingModel.equipment_id).where(
                BookingModel.id == booking_id
            )
        )
        if equipment_id is not None:
            db.scalar(
                select(EquipmentModel.id)
                .where(EquipmentModel.id == equipment_id)
                .with_for_update(of=EquipmentModel)
            )
    booking = db.scalar(
        select(BookingModel)
        .where(BookingModel.id == booking_id)
        .with_for_update(of=BookingModel)
    )
    if booking is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Mobilization was not found.",
        )
    mobilization = db.scalar(
        _mobilization_statement()
        .where(MobilizationModel.id == mobilization_id)
        .with_for_update(of=MobilizationModel)
    )
    if mobilization is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Mobilization was not found.",
        )
    return booking, mobilization


def _latest_inspection(
    db: Session,
    mobilization_id: int,
    inspection_type: InspectionType,
) -> MobilizationInspectionModel | None:
    return db.scalar(
        _inspection_statement()
        .where(
            MobilizationInspectionModel.mobilization_id == mobilization_id,
            MobilizationInspectionModel.inspection_type == inspection_type,
        )
        .order_by(
            MobilizationInspectionModel.inspected_at.desc(),
            MobilizationInspectionModel.id.desc(),
        )
    )


def _record_status_transition(
    mobilization: MobilizationModel,
    next_status: str,
    current_user: UserModel,
    note: str | None,
    now: datetime,
) -> None:
    previous_status = mobilization.status
    mobilization.status = next_status
    mobilization.updated_by = current_user.id
    mobilization.updated_at = now
    mobilization.status_events.append(
        MobilizationStatusEventModel(
            previous_status=previous_status,
            status=next_status,
            note=note,
            actor=current_user,
            actor_user_id=current_user.id,
            created_at=now,
        )
    )



REQUIRED_INSPECTION_CODES = {
    "dispatch": {
        "machine_condition", "safety_systems",
        "tires_tracks", "attachments",
    },
    "delivery": {
        "delivered_equipment", "delivery_condition", "site_access",
    },
    "return": {
        "returned_condition", "tires_tracks_return",
        "attachments_return", "fuel_level",
    },
}


def _validate_inspection_checklist(
    inspection, error_status, inspection_type
):
    required = REQUIRED_INSPECTION_CODES[inspection_type]
    supplied = {
        item.item_code.strip().casefold()
        for item in inspection.checklist_items
    }

    missing = required - supplied
    if missing:
        raise HTTPException(
            status_code=error_status,
            detail="Missing required checks: " + ", ".join(sorted(missing)),
        )

    items = inspection.checklist_items

    if not items:
        raise HTTPException(
            status_code=error_status,
            detail="An inspection checklist is required.",
        )

    if any(
        item.result not in {"pass", "fail", "not_applicable"}
        for item in items
    ):
        raise HTTPException(
            status_code=error_status,
            detail="Complete every checklist item before continuing.",
        )

    if inspection.result == "pass" and any(
        item.result == "fail" for item in items
    ):
        raise HTTPException(
            status_code=error_status,
            detail="A passing inspection cannot contain failed checks.",
        )

    if any(
        item.result == "fail" and not (item.notes or "").strip()
        for item in items
    ):
        raise HTTPException(
            status_code=error_status,
            detail="Failed checklist items require notes.",
        )

    if inspection.result == "issues_found" and not (
        inspection.observations or ""
    ).strip():
        raise HTTPException(
            status_code=error_status,
            detail="Inspection issues require observations.",
        )


def _transition_mobilization(
    mobilization_id: int,
    expected_status: str,
    next_status: str,
    request: MobilizationActionRequest,
    db: Session,
    current_user: UserModel,
    *,
    delivery_request: DeliveryVerificationRequest | None = None,
    return_schedule: ReturnScheduleRequest | None = None,
) -> AdminMobilizationRead:
    try:
        booking, mobilization = _load_locked_booking_and_mobilization(
            db,
            mobilization_id,
            lock_equipment=next_status in {"delivered", "returned"},
        )
        if booking.booking_status == "completed":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Mobilization actions are disabled for completed bookings.",
            )
        if mobilization.status != expected_status:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=(
                    f"A mobilization cannot move from {mobilization.status} "
                    f"to {next_status}."
                ),
            )

        now = datetime.now(timezone.utc)
        if next_status == "dispatched":
            inspection = _latest_inspection(db, mobilization.id, "dispatch")
            if inspection is None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A passing dispatch inspection is required before dispatch.",
                )
            inspection_at = _as_utc(inspection.inspected_at)
            created_at = _as_utc(mobilization.created_at)
            if (
                inspection_at is None
                or created_at is None
                or inspection_at < created_at
            ):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A current dispatch inspection is required before dispatch.",
                )
            if inspection.result != "pass":
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="The latest dispatch inspection must pass before dispatch.",
                )
            if any(
                item.result not in {"pass", "not_applicable"}
                for item in inspection.checklist_items
            ):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=(
                        "All dispatch checklist items must be resolved as pass "
                        "or not applicable."
                    ),
                )
            _validate_inspection_checklist(
                inspection, status.HTTP_409_CONFLICT, 'dispatch'
            )
            mobilization.dispatched_at = now
        elif next_status == "delivered":
            inspection = _latest_inspection(db, mobilization.id, "delivery")
            if inspection is None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A delivery inspection is required before delivery can be verified.",
                )
            inspection_at = _as_utc(inspection.inspected_at)
            dispatched_at = _as_utc(mobilization.dispatched_at)
            if (
                inspection_at is None
                or dispatched_at is None
                or inspection_at <= dispatched_at
            ):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A current delivery inspection is required after dispatch.",
                )
            if inspection.result == "issues_found" and (
                delivery_request is None
                or not delivery_request.confirm_delivery_with_issues
                or not inspection.observations
            ):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=(
                        "Documented delivery issues require explicit Admin "
                        "confirmation that delivery has been verified."
                    ),
                )
            _validate_inspection_checklist(
                inspection, status.HTTP_409_CONFLICT, 'delivery'
            )
            mobilization.delivery_inspection_id = inspection.id
            mobilization.delivered_at = now
            if booking.booking_status == "approved":
                apply_booking_status_change(db, booking, "active")
        elif next_status == "return_scheduled":
            if return_schedule is None:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="A scheduled collection timestamp is required.",
                )
            scheduled_collection_at = _as_utc(
                return_schedule.scheduled_collection_at
            )
            delivered_at = _as_utc(mobilization.delivered_at)
            scheduled_delivery_at = _as_utc(
                mobilization.scheduled_delivery_at
            )
            if delivered_at is None or scheduled_collection_at is None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A verified delivery is required before return scheduling.",
                )
            if scheduled_collection_at <= now or scheduled_collection_at < delivered_at:
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail=(
                        "Scheduled collection must be in the future and cannot "
                        "precede actual delivery."
                    ),
                )
            if (
                scheduled_delivery_at is not None
                and scheduled_collection_at < scheduled_delivery_at
            ):
                raise HTTPException(
                    status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                    detail="Scheduled collection cannot precede scheduled delivery.",
                )
            mobilization.scheduled_collection_at = scheduled_collection_at
        elif next_status == "collected":
            if mobilization.delivered_at is None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A verified delivery is required before collection.",
                )
            mobilization.collected_at = now
        elif next_status == "returned":
            inspection = _latest_inspection(db, mobilization.id, "return")
            if inspection is None:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A return inspection is required before return can be completed.",
                )
            inspection_at = _as_utc(inspection.inspected_at)
            collected_at = _as_utc(mobilization.collected_at)
            if (
                inspection_at is None
                or collected_at is None
                or inspection_at <= collected_at
            ):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A current return inspection is required after collection.",
                )
            if inspection.result != "pass":
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="A passing return inspection is required before return can be completed.",
                )
            _validate_inspection_checklist(
                inspection, status.HTTP_409_CONFLICT, 'return'
            )
            mobilization.returned_at = now
            if booking.booking_status == "active":
                apply_booking_status_change(db, booking, "completed")

        _record_status_transition(
            mobilization,
            next_status,
            current_user,
            request.note,
            now,
        )
        db.flush()
        db.refresh(mobilization)
        response = _mobilization_response(mobilization)
        db.commit()
        return response
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The mobilization transition conflicts with existing records.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The mobilization transition could not be saved.",
        ) from None


def _inspection_statement():
    return select(MobilizationInspectionModel).options(
        joinedload(MobilizationInspectionModel.inspector),
        selectinload(MobilizationInspectionModel.checklist_items).joinedload(
            MobilizationChecklistItemModel.checker
        ),
    )


def _normalize_inspection_idempotency_key(value: str) -> str:
    key = value.strip()
    if not key:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="A non-empty inspection idempotency key is required.",
        )
    return key


def _inspection_matches_request(
    inspection: MobilizationInspectionModel,
    inspection_data: MobilizationInspectionCreate | ReturnMobilizationInspectionCreate,
) -> bool:
    checklist = sorted(
        (
            item.item_code.casefold(),
            item.label,
            item.result,
            item.notes,
        )
        for item in inspection.checklist_items
    )
    requested_checklist = sorted(
        (
            item.item_code.casefold(),
            item.label,
            item.result,
            item.notes,
        )
        for item in inspection_data.checklist_items
    )
    return (
        inspection.result == inspection_data.result
        and inspection.observations == inspection_data.observations
        and inspection.proposed_damage_charge
        == getattr(inspection_data, "proposed_damage_charge", Decimal("0.00"))
        and inspection.proposed_other_charge
        == getattr(inspection_data, "proposed_other_charge", Decimal("0.00"))
        and checklist == requested_checklist
    )


def _inspector_response(user: UserModel) -> MobilizationInspectorRead:
    return MobilizationInspectorRead(
        id=user.id,
        full_name=user.full_name,
        email=user.email,
    )


def _inspection_response(
    inspection: MobilizationInspectionModel,
) -> AdminMobilizationInspectionRead:
    checklist_items = sorted(
        inspection.checklist_items,
        key=lambda item: (item.item_code.casefold(), item.id),
    )
    return AdminMobilizationInspectionRead(
        id=inspection.id,
        mobilization_id=inspection.mobilization_id,
        inspection_type=cast(InspectionType, inspection.inspection_type),
        result=inspection.result,
        observations=inspection.observations,
        proposed_damage_charge=inspection.proposed_damage_charge,
        proposed_other_charge=inspection.proposed_other_charge,
        inspected_by=_inspector_response(inspection.inspector),
        inspected_at=inspection.inspected_at,
        checklist_items=[
            MobilizationChecklistItemRead(
                id=item.id,
                inspection_id=item.inspection_id,
                item_code=item.item_code,
                label=item.label,
                result=item.result,
                notes=item.notes,
                checked_by=item.checked_by,
                checked_at=item.checked_at,
                checker=(
                    _inspector_response(item.checker)
                    if item.checker is not None
                    else None
                ),
            )
            for item in checklist_items
        ],
    )


def _create_inspection(
    mobilization_id: int,
    inspection_type: InspectionType,
    inspection_data: MobilizationInspectionCreate | ReturnMobilizationInspectionCreate,
    idempotency_key: str,
    response: Response,
    db: Session,
    current_user: UserModel,
) -> AdminMobilizationInspectionRead:
    try:
        mobilization = db.scalar(
            select(MobilizationModel)
            .where(MobilizationModel.id == mobilization_id)
            .with_for_update(of=MobilizationModel)
        )
        if mobilization is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Mobilization was not found.",
            )

        existing_inspection = db.scalar(
            _inspection_statement().where(
                MobilizationInspectionModel.mobilization_id == mobilization_id,
                MobilizationInspectionModel.inspection_type == inspection_type,
                MobilizationInspectionModel.idempotency_key == idempotency_key,
            )
        )
        if existing_inspection is not None:
            if not _inspection_matches_request(existing_inspection, inspection_data):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="This idempotency key was already used for a different inspection.",
                )
            response.status_code = status.HTTP_200_OK
            return _inspection_response(existing_inspection)

        if mobilization.booking.booking_status == "completed":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Mobilization inspections are disabled for completed bookings.",
            )

        _validate_inspection_checklist(
            inspection_data, status.HTTP_422_UNPROCESSABLE_CONTENT, inspection_type
        )

        inspected_at = datetime.now(timezone.utc)
        inspection = MobilizationInspectionModel(
            mobilization=mobilization,
            inspection_type=inspection_type,
            idempotency_key=idempotency_key,
            result=inspection_data.result,
            observations=inspection_data.observations,
            proposed_damage_charge=getattr(
                inspection_data,
                "proposed_damage_charge",
                Decimal("0.00"),
            ),
            proposed_other_charge=getattr(
                inspection_data,
                "proposed_other_charge",
                Decimal("0.00"),
            ),
            inspector=current_user,
            inspected_by=current_user.id,
            inspected_at=inspected_at,
            checklist_items=[
                MobilizationChecklistItemModel(
                    item_code=item.item_code,
                    label=item.label,
                    result=item.result,
                    notes=item.notes,
                    checked_by=(
                        current_user.id if item.result != "pending" else None
                    ),
                    checker=current_user if item.result != "pending" else None,
                    checked_at=(
                        inspected_at if item.result != "pending" else None
                    ),
                )
                for item in inspection_data.checklist_items
            ],
        )
        db.add(inspection)
        db.flush()
        response = _inspection_response(inspection)
        db.commit()
        return response
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The inspection or its checklist conflicts with existing records.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The inspection could not be saved. Check the database connection.",
        ) from None


@router.post(
    "/from-booking/{booking_id}",
    response_model=AdminMobilizationRead,
    status_code=status.HTTP_201_CREATED,
)
def create_mobilization_from_booking(
    booking_id: int = Path(gt=0),
    payload: MobilizationFromBookingCreate | None = Body(default=None),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_mobilization_admin),
) -> AdminMobilizationRead:
    """Create a pending mobilization, optionally with its initial delivery schedule."""
    try:
        booking = db.scalar(
            select(BookingModel)
            .where(BookingModel.id == booking_id)
            .options(
                joinedload(BookingModel.customer),
                joinedload(BookingModel.equipment),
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
                detail="Completed bookings cannot create a mobilization.",
            )
        if booking.customer_confirmation_required and booking.customer_confirmed_at is None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="The customer must confirm the approved booking before mobilization can begin.",
            )
        if not is_eligible_mobilization_booking(booking):
            if booking.booking_status not in MOBILIZATION_BOOKING_STATUSES:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=(
                        "A mobilization can only be created from an approved "
                        "or active booking."
                    ),
                )
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail=(
                    "The customer must confirm the job-site delivery address "
                    "on the booking before a mobilization can be created."
                ),
            )

        existing_id = db.scalar(
            select(MobilizationModel.id).where(
                MobilizationModel.booking_id == booking.id
            )
        )
        if existing_id is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A mobilization already exists for this booking.",
            )

        mobilization = MobilizationModel(
            booking=booking,
            status="pending_dispatch",
            destination_address=booking.delivery_address.strip(),
            scheduled_delivery_at=(
                payload.scheduled_delivery_at if payload is not None else None
            ),
            created_by=current_user.id,
            updated_by=current_user.id,
        )
        if payload is not None and payload.scheduled_delivery_at is not None:
            _sync_request_quotation_delivery_estimate(
                db,
                booking,
                payload.scheduled_delivery_at,
            )
        initial_event = MobilizationStatusEventModel(
            mobilization=mobilization,
            previous_status=None,
            status="pending_dispatch",
            note="Mobilization created from eligible booking.",
            actor_user_id=current_user.id,
        )
        db.add_all([mobilization, initial_event])
        db.flush()
        db.refresh(mobilization)
        db.refresh(initial_event)
        response = _mobilization_response(mobilization)
        db.commit()
        return response
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A mobilization already exists for this booking.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The mobilization could not be created. Check the database connection.",
        ) from None


@router.get("", response_model=list[AdminMobilizationRead])
def list_mobilizations(
    mobilization_status: MobilizationStatus | None = Query(
        default=None,
        alias="status",
    ),
    booking_id: int | None = Query(default=None, gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_mobilization_admin),
) -> list[AdminMobilizationRead]:
    """List real mobilizations with optional status and booking filters."""
    del current_user
    statement = _mobilization_statement().order_by(
        MobilizationModel.created_at.desc(),
        MobilizationModel.id.desc(),
    )
    if mobilization_status is not None:
        statement = statement.where(MobilizationModel.status == mobilization_status)
    if booking_id is not None:
        statement = statement.where(MobilizationModel.booking_id == booking_id)
    try:
        mobilizations = db.scalars(statement).unique().all()
        return [_mobilization_response(item) for item in mobilizations]
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Mobilizations could not be loaded. Check the database connection.",
        ) from None


@router.get("/{mobilization_id}", response_model=AdminMobilizationRead)
def read_mobilization(
    mobilization_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_mobilization_admin),
) -> AdminMobilizationRead:
    """Return one mobilization with its booking and chronological status history."""
    del current_user
    try:
        mobilization = db.scalar(
            _mobilization_statement().where(
                MobilizationModel.id == mobilization_id
            )
        )
        if mobilization is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Mobilization was not found.",
            )
        return _mobilization_response(mobilization)
    except HTTPException:
        raise
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The mobilization could not be loaded.",
        ) from None


@router.patch("/{mobilization_id}", response_model=AdminMobilizationRead)
def update_mobilization_plan(
    plan_update: MobilizationPlanUpdate,
    mobilization_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_mobilization_admin),
) -> AdminMobilizationRead:
    """Update permitted planning fields without changing status history."""
    try:
        booking, mobilization = _load_locked_booking_and_mobilization(
            db,
            mobilization_id,
        )
        if booking.booking_status == "completed":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Mobilization plans are read-only for completed bookings.",
            )

        changes = plan_update.model_dump(exclude_unset=True)
        schedule = {
            "scheduled_dispatch_at": changes.get(
                "scheduled_dispatch_at",
                mobilization.scheduled_dispatch_at,
            ),
            "scheduled_delivery_at": changes.get(
                "scheduled_delivery_at",
                mobilization.scheduled_delivery_at,
            ),
            "scheduled_collection_at": changes.get(
                "scheduled_collection_at",
                mobilization.scheduled_collection_at,
            ),
        }
        dispatch_at = _as_utc(schedule["scheduled_dispatch_at"])
        delivery_at = _as_utc(schedule["scheduled_delivery_at"])
        collection_at = _as_utc(schedule["scheduled_collection_at"])
        if (
            dispatch_at is not None
            and delivery_at is not None
            and delivery_at < dispatch_at
        ):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Scheduled delivery cannot precede scheduled dispatch.",
            )
        if (
            delivery_at is not None
            and collection_at is not None
            and collection_at < delivery_at
        ):
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="Scheduled collection cannot precede scheduled delivery.",
            )

        if "scheduled_delivery_at" in changes:
            _sync_request_quotation_delivery_estimate(
                db,
                booking,
                delivery_at,
            )

        for field_name, value in changes.items():
            setattr(mobilization, field_name, value)
        mobilization.updated_by = current_user.id
        mobilization.updated_at = datetime.now(timezone.utc)
        db.flush()
        db.refresh(mobilization)
        response = _mobilization_response(mobilization)
        db.commit()
        return response
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="The planning update conflicts with a mobilization constraint.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The mobilization planning fields could not be updated.",
        ) from None


@router.post(
    "/{mobilization_id}/inspections/dispatch",
    response_model=AdminMobilizationInspectionRead,
    status_code=status.HTTP_201_CREATED,
)
def create_dispatch_inspection(
    inspection_data: MobilizationInspectionCreate,
    response: Response,
    idempotency_key: str = Header(min_length=8, max_length=128, alias="Idempotency-Key"),
    mobilization_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_mobilization_admin),
) -> AdminMobilizationInspectionRead:
    """Create an immutable dispatch inspection and its checklist."""
    return _create_inspection(
        mobilization_id,
        "dispatch",
        inspection_data,
        _normalize_inspection_idempotency_key(idempotency_key),
        response,
        db,
        current_user,
    )


@router.post(
    "/{mobilization_id}/inspections/delivery",
    response_model=AdminMobilizationInspectionRead,
    status_code=status.HTTP_201_CREATED,
)
def create_delivery_inspection(
    inspection_data: MobilizationInspectionCreate,
    response: Response,
    idempotency_key: str = Header(min_length=8, max_length=128, alias="Idempotency-Key"),
    mobilization_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_mobilization_admin),
) -> AdminMobilizationInspectionRead:
    """Create an immutable delivery inspection and its checklist."""
    return _create_inspection(
        mobilization_id,
        "delivery",
        inspection_data,
        _normalize_inspection_idempotency_key(idempotency_key),
        response,
        db,
        current_user,
    )


@router.post(
    "/{mobilization_id}/inspections/return",
    response_model=AdminMobilizationInspectionRead,
    status_code=status.HTTP_201_CREATED,
)
def create_return_inspection(
    inspection_data: ReturnMobilizationInspectionCreate,
    response: Response,
    idempotency_key: str = Header(min_length=8, max_length=128, alias="Idempotency-Key"),
    mobilization_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_mobilization_admin),
) -> AdminMobilizationInspectionRead:
    """Create an immutable return inspection and record proposed charges only."""
    return _create_inspection(
        mobilization_id,
        "return",
        inspection_data,
        _normalize_inspection_idempotency_key(idempotency_key),
        response,
        db,
        current_user,
    )


@router.get(
    "/{mobilization_id}/inspections",
    response_model=list[AdminMobilizationInspectionRead],
)
def list_mobilization_inspections(
    mobilization_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_mobilization_admin),
) -> list[AdminMobilizationInspectionRead]:
    """List a mobilization's inspections in chronological order."""
    del current_user
    try:
        mobilization_exists = db.scalar(
            select(MobilizationModel.id).where(
                MobilizationModel.id == mobilization_id
            )
        )
        if mobilization_exists is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Mobilization was not found.",
            )
        inspections = db.scalars(
            _inspection_statement()
            .where(MobilizationInspectionModel.mobilization_id == mobilization_id)
            .order_by(
                MobilizationInspectionModel.inspected_at,
                MobilizationInspectionModel.id,
            )
        ).unique().all()
        return [_inspection_response(item) for item in inspections]
    except HTTPException:
        raise
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Mobilization inspections could not be loaded.",
        ) from None


@router.get(
    "/{mobilization_id}/inspections/{inspection_id}",
    response_model=AdminMobilizationInspectionRead,
)
def read_mobilization_inspection(
    mobilization_id: int = Path(gt=0),
    inspection_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_mobilization_admin),
) -> AdminMobilizationInspectionRead:
    """Return one inspection only when it belongs to the requested mobilization."""
    del current_user
    try:
        mobilization_exists = db.scalar(
            select(MobilizationModel.id).where(
                MobilizationModel.id == mobilization_id
            )
        )
        if mobilization_exists is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Mobilization was not found.",
            )
        inspection = db.scalar(
            _inspection_statement().where(
                MobilizationInspectionModel.id == inspection_id,
                MobilizationInspectionModel.mobilization_id == mobilization_id,
            )
        )
        if inspection is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Inspection was not found.",
            )
        return _inspection_response(inspection)
    except HTTPException:
        raise
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The inspection could not be loaded.",
        ) from None


@router.post("/{mobilization_id}/dispatch", response_model=AdminMobilizationRead)
def dispatch_mobilization(
    mobilization_id: int = Path(gt=0),
    payload: MobilizationActionRequest | None = Body(default=None),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_mobilization_admin),
) -> AdminMobilizationRead:
    """Dispatch after a passing dispatch inspection and resolved checklist."""
    return _transition_mobilization(
        mobilization_id,
        "pending_dispatch",
        "dispatched",
        payload or MobilizationActionRequest(),
        db,
        current_user,
    )


@router.post("/{mobilization_id}/deliver", response_model=AdminMobilizationRead)
def verify_mobilization_delivery(
    mobilization_id: int = Path(gt=0),
    payload: DeliveryVerificationRequest | None = Body(default=None),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_mobilization_admin),
) -> AdminMobilizationRead:
    """Verify delivery, requiring explicit confirmation for documented issues."""
    request = payload or DeliveryVerificationRequest()
    return _transition_mobilization(
        mobilization_id,
        "dispatched",
        "delivered",
        request,
        db,
        current_user,
        delivery_request=request,
    )


@router.post(
    "/{mobilization_id}/schedule-return",
    response_model=AdminMobilizationRead,
)
def schedule_mobilization_return(
    payload: ReturnScheduleRequest,
    mobilization_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_mobilization_admin),
) -> AdminMobilizationRead:
    """Record a valid future collection schedule after delivery."""
    return _transition_mobilization(
        mobilization_id,
        "delivered",
        "return_scheduled",
        payload,
        db,
        current_user,
        return_schedule=payload,
    )


@router.post("/{mobilization_id}/collect", response_model=AdminMobilizationRead)
def collect_mobilization(
    mobilization_id: int = Path(gt=0),
    payload: MobilizationActionRequest | None = Body(default=None),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_mobilization_admin),
) -> AdminMobilizationRead:
    """Record the server timestamp when equipment is collected."""
    return _transition_mobilization(
        mobilization_id,
        "return_scheduled",
        "collected",
        payload or MobilizationActionRequest(),
        db,
        current_user,
    )


@router.post(
    "/{mobilization_id}/complete-return",
    response_model=AdminMobilizationRead,
)
def complete_mobilization_return(
    mobilization_id: int = Path(gt=0),
    payload: MobilizationActionRequest | None = Body(default=None),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_mobilization_admin),
) -> AdminMobilizationRead:
    """Complete an inspected return without automatically applying proposed charges."""
    return _transition_mobilization(
        mobilization_id,
        "collected",
        "returned",
        payload or MobilizationActionRequest(),
        db,
        current_user,
    )


@router.post("/{mobilization_id}/cancel", response_model=AdminMobilizationRead)
def cancel_mobilization(
    mobilization_id: int = Path(gt=0),
    payload: MobilizationActionRequest | None = Body(default=None),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_mobilization_admin),
) -> AdminMobilizationRead:
    """Approve a requested cancellation only while the equipment is not dispatched."""
    request = payload or MobilizationActionRequest()
    try:
        booking, mobilization = _load_locked_booking_and_mobilization(
            db,
            mobilization_id,
            lock_equipment=True,
        )
        if booking.booking_status != "cancellation_requested":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A customer cancellation request is required before cancellation.",
            )
        cancel_pending_mobilization(
            db,
            mobilization,
            current_user,
            request.note,
        )
        apply_booking_status_change(db, booking, "cancelled")
        db.flush()
        db.refresh(mobilization)
        response = _mobilization_response(mobilization)
        db.commit()
        return response
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The cancellation conflicts with existing records.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The mobilization cancellation could not be saved.",
        ) from None


@customer_router.get("", response_model=list[CustomerMobilizationRead])
def list_customer_mobilizations(
    mobilization_status: MobilizationStatus | None = Query(
        default=None,
        alias="status",
    ),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_mobilization_customer),
) -> list[CustomerMobilizationRead]:
    """List only mobilizations linked to the authenticated customer's bookings."""
    statement = _customer_mobilization_statement(current_user.id).order_by(
        MobilizationModel.created_at.desc(),
        MobilizationModel.id.desc(),
    )
    if mobilization_status is not None:
        statement = statement.where(MobilizationModel.status == mobilization_status)
    try:
        mobilizations = db.scalars(statement).unique().all()
        return [
            _customer_mobilization_response(mobilization)
            for mobilization in mobilizations
        ]
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Your mobilizations could not be loaded.",
        ) from None


@customer_router.get(
    "/{mobilization_id}",
    response_model=CustomerMobilizationRead,
)
def read_customer_mobilization(
    mobilization_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_mobilization_customer),
) -> CustomerMobilizationRead:
    """Return one mobilization only when its booking belongs to the caller."""
    try:
        mobilization = db.scalar(
            _customer_mobilization_statement(current_user.id).where(
                MobilizationModel.id == mobilization_id
            )
        )
        if mobilization is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Mobilization was not found.",
            )
        return _customer_mobilization_response(mobilization)
    except HTTPException:
        raise
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The mobilization could not be loaded.",
        ) from None


@customer_router.post(
    "/{mobilization_id}/delivery-acknowledgment",
    response_model=CustomerDeliveryAcknowledgmentRead,
    status_code=status.HTTP_201_CREATED,
)
def create_delivery_acknowledgment(
    acknowledgment_data: DeliveryAcknowledgmentCreate,
    mobilization_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_mobilization_customer),
) -> CustomerDeliveryAcknowledgmentRead:
    """Record the owning customer's acknowledgment of the verified delivery."""
    try:
        mobilization = db.scalar(
            select(MobilizationModel)
            .join(
                BookingModel,
                MobilizationModel.booking_id == BookingModel.id,
            )
            .where(
                MobilizationModel.id == mobilization_id,
                BookingModel.customer_id == current_user.id,
            )
            .with_for_update(of=MobilizationModel)
        )
        if mobilization is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Mobilization was not found.",
            )
        if (
            mobilization.status
            not in {"delivered", "return_scheduled", "collected", "returned"}
            or mobilization.delivered_at is None
        ):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Delivery must be verified before it can be acknowledged.",
            )

        delivery_inspection_id = mobilization.delivery_inspection_id
        if delivery_inspection_id is None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="The verified delivery inspection could not be found.",
            )
        inspection = db.scalar(
            select(MobilizationInspectionModel).where(
                MobilizationInspectionModel.id == delivery_inspection_id,
                MobilizationInspectionModel.mobilization_id == mobilization.id,
                MobilizationInspectionModel.inspection_type == "delivery",
            )
        )
        dispatched_at = _as_utc(mobilization.dispatched_at)
        delivered_at = _as_utc(mobilization.delivered_at)
        inspected_at = (
            _as_utc(inspection.inspected_at)
            if inspection is not None
            else None
        )
        if (
            inspection is None
            or dispatched_at is None
            or delivered_at is None
            or inspected_at is None
            or inspected_at <= dispatched_at
            or inspected_at > delivered_at
        ):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="The verified delivery inspection reference is invalid.",
            )
        existing_acknowledgment = db.scalar(
            select(MobilizationAcknowledgmentModel.id).where(
                MobilizationAcknowledgmentModel.inspection_id == inspection.id
            )
        )
        if existing_acknowledgment is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This delivery inspection already has an acknowledgment.",
            )

        acknowledgment = MobilizationAcknowledgmentModel(
            mobilization_id=mobilization.id,
            inspection_id=inspection.id,
            acknowledged_by=current_user.id,
            outcome=acknowledgment_data.outcome,
            comment=acknowledgment_data.comment,
        )
        db.add(acknowledgment)
        db.flush()
        db.refresh(acknowledgment)
        response = _customer_acknowledgment_response(acknowledgment)
        db.commit()
        return response
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This delivery inspection already has an acknowledgment.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The delivery acknowledgment could not be saved.",
        ) from None

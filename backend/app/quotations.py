"""Administrator endpoints for customer equipment rental quotations."""

from datetime import date, datetime, timezone
from decimal import Decimal
from typing import cast
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Path, Query, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app.auth import get_current_user, get_db
from app.models import AdminNotification as AdminNotificationModel
from app.models import Booking as BookingModel
from app.models import Equipment as EquipmentModel
from app.models import Notification as NotificationModel
from app.models import Quotation as QuotationModel
from app.models import RentalRequest as RentalRequestModel
from app.models import User as UserModel
from app.schemas import (
    AdminQuotationRead,
    BookingQuotationDraft,
    CustomerQuotationRead,
    CustomerQuotationResponse,
    QuotationCreate,
    QuotationCustomerRead,
    QuotationEquipmentRead,
    QuotationStatus,
    RentalRequestQuotationDraft,
    QuotationUpdate,
)

router = APIRouter(prefix="/admin/quotations", tags=["Admin Quotations"])
customer_router = APIRouter(prefix="/customer/bookings", tags=["Customer Quotations"])
customer_request_router = APIRouter(
    prefix="/customer/rental-requests",
    tags=["Customer Rental Request Quotations"],
)
VALID_QUOTATION_TRANSITIONS = {
    "Draft": {"Sent"},
    "Sent": {"Accepted", "Rejected"},
    "Accepted": set(),
    "Rejected": set(),
}
CENT = Decimal("0.01")


def require_quotation_admin(
    current_user: UserModel = Depends(get_current_user),
) -> UserModel:
    """Restrict quotation management to authenticated Admin accounts."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Admin accounts can manage quotations.",
        )
    return current_user


def require_quotation_customer(
    current_user: UserModel = Depends(get_current_user),
) -> UserModel:
    if current_user.role != "customer":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Customer accounts can access booking quotations.",
        )
    return current_user


def _quotation_statement():
    return select(QuotationModel).options(
        joinedload(QuotationModel.customer),
        joinedload(QuotationModel.equipment),
        joinedload(QuotationModel.rental_request)
        .joinedload(RentalRequestModel.rental_listing),
    )


def _quotation_response(quotation: QuotationModel) -> AdminQuotationRead:
    customer = quotation.customer
    equipment = quotation.equipment
    return AdminQuotationRead(
        id=quotation.id,
        quotation_number=quotation.quotation_number,
        customer_id=quotation.customer_id,
        equipment_id=quotation.equipment_id,
        booking_id=quotation.booking_id,
        rental_request_id=quotation.rental_request_id,
        rental_request_status=(
            quotation.rental_request.status if quotation.rental_request else None
        ),
        rental_start_date=quotation.rental_start_date,
        rental_end_date=quotation.rental_end_date,
        estimated_delivery_date=quotation.estimated_delivery_date,
        daily_rate=quotation.daily_rate,
        rental_days=quotation.rental_days,
        rental_subtotal=quotation.rental_subtotal,
        transportation_charge=quotation.transportation_charge,
        mobilization_charge=quotation.mobilization_charge,
        other_charges=quotation.other_charges,
        discount=quotation.discount,
        total_amount=quotation.total_amount,
        status=cast(QuotationStatus, quotation.status),
        notes=quotation.notes,
        created_at=quotation.created_at,
        updated_at=quotation.updated_at,
        customer=QuotationCustomerRead(
            id=customer.id,
            full_name=customer.full_name,
            email=customer.email,
            phone=customer.phone,
            company_name=customer.company_name,
        ),
        equipment=QuotationEquipmentRead(
            id=equipment.id,
            name=equipment.name,
            category=equipment.category,
            brand=equipment.brand,
            model=equipment.model,
            location=equipment.location,
            daily_rate=equipment.daily_rate,
            availability_status=equipment.availability_status,
        ) if equipment else None,
    )


def _customer_quotation_response(quotation: QuotationModel) -> CustomerQuotationRead:
    response = _quotation_response(quotation)
    if response.booking_id is None and response.rental_request_id is None:
        raise HTTPException(status_code=404, detail="Quotation was not found.")
    return CustomerQuotationRead(
        id=response.id,
        quotation_number=response.quotation_number,
        booking_id=response.booking_id,
        rental_request_id=response.rental_request_id,
        equipment_id=response.equipment_id,
        rental_start_date=response.rental_start_date,
        rental_end_date=response.rental_end_date,
        estimated_delivery_date=response.estimated_delivery_date,
        daily_rate=response.daily_rate,
        rental_days=response.rental_days,
        rental_subtotal=response.rental_subtotal,
        transportation_charge=response.transportation_charge,
        mobilization_charge=response.mobilization_charge,
        other_charges=response.other_charges,
        discount=response.discount,
        total_amount=response.total_amount,
        status=response.status,
        notes=response.notes,
        created_at=response.created_at,
        equipment=response.equipment,
    )


def _booking_quotation_statement():
    return select(QuotationModel).options(
        joinedload(QuotationModel.customer),
        joinedload(QuotationModel.equipment),
    )


def _get_booking(db: Session, booking_id: int) -> BookingModel:
    booking = db.scalar(
        select(BookingModel)
        .options(joinedload(BookingModel.customer), joinedload(BookingModel.equipment))
        .where(BookingModel.id == booking_id)
        .with_for_update(of=BookingModel)
    )
    if booking is None:
        raise HTTPException(status_code=404, detail="Booking was not found.")
    return booking


@router.get("/booking/{booking_id}", response_model=AdminQuotationRead | None)
def read_booking_quotation(
    booking_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_quotation_admin),
) -> AdminQuotationRead | None:
    del current_user
    try:
        quotation = db.scalar(
            _booking_quotation_statement().where(QuotationModel.booking_id == booking_id)
        )
        if quotation is None:
            booking = _get_booking(db, booking_id)
            legacy = db.scalars(
                _booking_quotation_statement().where(
                    QuotationModel.customer_id == booking.customer_id,
                    QuotationModel.equipment_id == booking.equipment_id,
                    QuotationModel.rental_start_date == booking.start_date,
                    QuotationModel.rental_end_date == booking.end_date,
                    QuotationModel.booking_id.is_(None),
                )
            ).unique().all()
            if len(legacy) == 1:
                quotation = legacy[0]
            elif len(legacy) > 1:
                raise HTTPException(
                    status_code=409,
                    detail="Multiple unlinked quotations match this booking. Resolve them in Quotation Management first.",
                )
        return _quotation_response(quotation) if quotation else None
    except HTTPException:
        raise
    except SQLAlchemyError:
        raise HTTPException(status_code=503, detail="The booking quotation could not be loaded.") from None


@router.post("/booking/{booking_id}", response_model=AdminQuotationRead, status_code=200)
def save_booking_quotation_draft(
    draft: BookingQuotationDraft,
    booking_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_quotation_admin),
) -> AdminQuotationRead:
    del current_user
    try:
        booking = _get_booking(db, booking_id)
        if booking.booking_status not in ("pending", "approved"):
            raise HTTPException(
                status_code=409,
                detail="A quotation can only be prepared for a pending or approved booking.",
            )
        quotation = db.scalar(
            _booking_quotation_statement()
            .where(QuotationModel.booking_id == booking_id)
            .with_for_update(of=QuotationModel)
        )
        if quotation is None:
            legacy = db.scalars(
                _booking_quotation_statement().where(
                    QuotationModel.customer_id == booking.customer_id,
                    QuotationModel.equipment_id == booking.equipment_id,
                    QuotationModel.rental_start_date == booking.start_date,
                    QuotationModel.rental_end_date == booking.end_date,
                    QuotationModel.booking_id.is_(None),
                )
            ).unique().all()
            if len(legacy) > 1:
                raise HTTPException(status_code=409, detail="Multiple unlinked quotations match this booking.")
            quotation = legacy[0] if legacy else None
            if quotation is not None and quotation.status != "Draft":
                raise HTTPException(status_code=409, detail="Only a Draft quotation can be linked to this booking.")
        if quotation is not None and quotation.status != "Draft":
            raise HTTPException(status_code=409, detail="Only a Draft quotation can be edited.")
        daily_rate = booking.daily_rate or booking.equipment.daily_rate
        days, subtotal, total = _calculate_amounts(
            daily_rate,
            booking.start_date,
            booking.end_date,
            draft.transportation_charge,
            draft.mobilization_charge,
            draft.other_charges,
            draft.discount,
            allow_past_dates=True,
        )
        if quotation is None:
            quotation = QuotationModel(
                quotation_number=f"MECHVO-QT-{date.today().year}-{uuid4().hex[:12].upper()}",
                customer_id=booking.customer_id,
                equipment_id=booking.equipment_id,
                booking_id=booking.id,
                rental_start_date=booking.start_date,
                rental_end_date=booking.end_date,
                daily_rate=daily_rate,
                rental_days=days,
                rental_subtotal=subtotal,
                transportation_charge=draft.transportation_charge,
                mobilization_charge=draft.mobilization_charge,
                other_charges=draft.other_charges,
                discount=draft.discount,
                total_amount=total,
                status="Draft",
                notes=draft.notes,
            )
            db.add(quotation)
        else:
            quotation.booking_id = booking.id
            quotation.customer_id = booking.customer_id
            quotation.equipment_id = booking.equipment_id
            quotation.daily_rate = daily_rate
            quotation.rental_days = days
            quotation.rental_subtotal = subtotal
            quotation.transportation_charge = draft.transportation_charge
            quotation.mobilization_charge = draft.mobilization_charge
            quotation.other_charges = draft.other_charges
            quotation.discount = draft.discount
            quotation.total_amount = total
            quotation.notes = draft.notes
            quotation.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(quotation)
        return _quotation_response(quotation)
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="A quotation is already linked to this booking.") from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(status_code=503, detail="The booking quotation could not be saved.") from None


@router.get("/rental-request/{request_id}", response_model=AdminQuotationRead | None)
def read_rental_request_quotation(
    request_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_quotation_admin),
) -> AdminQuotationRead | None:
    del current_user
    try:
        if db.get(RentalRequestModel, request_id) is None:
            raise HTTPException(status_code=404, detail="Rental request was not found.")
        quotation = db.scalar(
            _quotation_statement().where(
                QuotationModel.rental_request_id == request_id,
            )
        )
        return _quotation_response(quotation) if quotation else None
    except HTTPException:
        raise
    except SQLAlchemyError:
        raise HTTPException(status_code=503, detail="The rental request quotation could not be loaded.") from None


@router.post("/rental-request/{request_id}", response_model=AdminQuotationRead)
def save_rental_request_quotation_draft(
    draft: RentalRequestQuotationDraft,
    request_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_quotation_admin),
) -> AdminQuotationRead:
    del current_user
    try:
        rental_request = db.scalar(
            select(RentalRequestModel)
            .where(RentalRequestModel.id == request_id)
            .with_for_update(of=RentalRequestModel)
        )
        if rental_request is None:
            raise HTTPException(status_code=404, detail="Rental request was not found.")
        if rental_request.status not in {
            "pending",
            "in_review",
            "approved",
            "quotation_sent",
        }:
            raise HTTPException(
                status_code=409,
                detail="A quotation can only be prepared for an active rental request.",
            )
        quotation = db.scalar(
            _quotation_statement()
            .where(QuotationModel.rental_request_id == request_id)
            .with_for_update(of=QuotationModel)
        )
        if quotation is not None and quotation.status != "Draft":
            raise HTTPException(status_code=409, detail="Only a Draft quotation can be edited.")
        if (
            draft.estimated_delivery_date is not None
            and draft.estimated_delivery_date > rental_request.end_date
        ):
            raise HTTPException(
                status_code=422,
                detail="Estimated delivery date cannot be later than the rental end date.",
            )

        days, subtotal, total = _calculate_amounts(
            draft.daily_rate,
            rental_request.start_date,
            rental_request.end_date,
            draft.transportation_charge,
            draft.mobilization_charge,
            draft.other_charges,
            draft.discount,
        )
        if quotation is None:
            quotation = QuotationModel(
                quotation_number=f"MECHVO-QT-{date.today().year}-{uuid4().hex[:12].upper()}",
                customer_id=rental_request.customer_id,
                equipment_id=None,
                rental_request_id=rental_request.id,
                rental_start_date=rental_request.start_date,
                rental_end_date=rental_request.end_date,
                estimated_delivery_date=draft.estimated_delivery_date,
                daily_rate=draft.daily_rate,
                rental_days=days,
                rental_subtotal=subtotal,
                transportation_charge=draft.transportation_charge,
                mobilization_charge=draft.mobilization_charge,
                other_charges=draft.other_charges,
                discount=draft.discount,
                total_amount=total,
                status="Draft",
                notes=draft.notes,
            )
            db.add(quotation)
        else:
            quotation.daily_rate = draft.daily_rate
            quotation.rental_days = days
            quotation.rental_subtotal = subtotal
            quotation.estimated_delivery_date = draft.estimated_delivery_date
            quotation.transportation_charge = draft.transportation_charge
            quotation.mobilization_charge = draft.mobilization_charge
            quotation.other_charges = draft.other_charges
            quotation.discount = draft.discount
            quotation.total_amount = total
            quotation.notes = draft.notes
            quotation.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(quotation)
        return _quotation_response(quotation)
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="A quotation is already linked to this rental request.") from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(status_code=503, detail="The rental request quotation could not be saved.") from None


@customer_router.get("/{booking_id}/quotation", response_model=CustomerQuotationRead | None)
def read_customer_booking_quotation(
    booking_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_quotation_customer),
) -> CustomerQuotationRead | None:
    try:
        quotation = db.scalar(
            _booking_quotation_statement().where(
                QuotationModel.booking_id == booking_id,
                QuotationModel.customer_id == current_user.id,
                QuotationModel.status != "Draft",
            )
        )
        return _customer_quotation_response(quotation) if quotation else None
    except SQLAlchemyError:
        raise HTTPException(status_code=503, detail="The booking quotation could not be loaded.") from None


@customer_request_router.get("/{request_id}/quotation", response_model=CustomerQuotationRead | None)
def read_customer_rental_request_quotation(
    request_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_quotation_customer),
) -> CustomerQuotationRead | None:
    try:
        rental_request = db.scalar(
            select(RentalRequestModel).where(
                RentalRequestModel.id == request_id,
                RentalRequestModel.customer_id == current_user.id,
            )
        )
        if rental_request is None:
            raise HTTPException(status_code=404, detail="Rental request was not found.")
        quotation = db.scalar(
            _quotation_statement().where(
                QuotationModel.rental_request_id == request_id,
                QuotationModel.customer_id == current_user.id,
                QuotationModel.status != "Draft",
            )
        )
        return _customer_quotation_response(quotation) if quotation else None
    except HTTPException:
        raise
    except SQLAlchemyError:
        raise HTTPException(status_code=503, detail="The rental request quotation could not be loaded.") from None


@customer_router.post("/{booking_id}/quotation/response", response_model=CustomerQuotationRead)
def respond_to_booking_quotation(
    response: CustomerQuotationResponse,
    booking_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_quotation_customer),
) -> CustomerQuotationRead:
    try:
        quotation = db.scalar(
            _booking_quotation_statement()
            .where(
                QuotationModel.booking_id == booking_id,
                QuotationModel.customer_id == current_user.id,
            )
            .with_for_update(of=QuotationModel)
        )
        if quotation is None:
            raise HTTPException(status_code=404, detail="Quotation was not found.")
        if quotation.status != "Sent":
            raise HTTPException(status_code=409, detail="Only a sent quotation can be accepted or rejected.")
        booking = _get_booking(db, booking_id)
        if booking.booking_status not in ("pending", "approved"):
            raise HTTPException(
                status_code=409,
                detail="This booking is no longer available for quotation response.",
            )
        if response.status == "Accepted":
            equipment = booking.equipment
            if equipment.availability_status != "available":
                raise HTTPException(status_code=409, detail="The equipment is no longer available for these dates.")
            conflicts = db.scalar(
                select(BookingModel.id).where(
                    BookingModel.equipment_id == booking.equipment_id,
                    BookingModel.id != booking.id,
                    BookingModel.booking_status.in_(("pending", "approved", "cancellation_requested", "active")),
                    BookingModel.start_date < quotation.rental_end_date,
                    BookingModel.end_date > quotation.rental_start_date,
                ).limit(1)
            )
            if conflicts is not None:
                raise HTTPException(status_code=409, detail="The equipment is no longer available for these dates.")
            # Keep the booking pending/approved as it was; the existing Admin
            # approval and payment steps continue to control booking progress.
            booking.total_amount = quotation.total_amount

        quotation.status = response.status
        quotation.updated_at = datetime.now(timezone.utc)
        admins = db.scalars(select(UserModel).where(UserModel.role == "admin")).all()
        for admin in admins:
            db.add(AdminNotificationModel(
                admin_id=admin.id,
                booking_id=booking.id,
                event_type=f"quotation_{response.status.lower()}",
                title=f"Quotation {response.status}",
                message=f"{current_user.full_name} {response.status.lower()} quotation {quotation.quotation_number} for booking BK-{booking.id}.",
            ))
        db.commit()
        db.refresh(quotation)
        return _customer_quotation_response(quotation)
    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(status_code=503, detail="The quotation response could not be saved.") from None


def _calculate_amounts(
    daily_rate: Decimal,
    start_date: date,
    end_date: date,
    transportation_charge: Decimal,
    mobilization_charge: Decimal,
    other_charges: Decimal,
    discount: Decimal,
    *,
    allow_past_dates: bool = False,
) -> tuple[int, Decimal, Decimal]:
    """Use the same exclusive end-date rental duration as booking creation."""
    if not allow_past_dates and start_date < date.today():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="The rental start date cannot be in the past.",
        )
    rental_days = (end_date - start_date).days
    if rental_days <= 0:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="The rental end date must be after the start date.",
        )

    rental_subtotal = (daily_rate * rental_days).quantize(CENT)
    before_discount = (
        rental_subtotal
        + transportation_charge
        + mobilization_charge
        + other_charges
    )
    if discount > before_discount:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Discount cannot exceed the quotation amount before discount.",
        )

    total_amount = (before_discount - discount).quantize(CENT)
    return rental_days, rental_subtotal, total_amount


def _get_customer(db: Session, customer_id: int) -> UserModel:
    customer = db.get(UserModel, customer_id)
    if customer is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Customer account was not found.",
        )
    if customer.role != "customer":
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="customer_id must identify a Customer account.",
        )
    return customer


def _get_available_equipment(db: Session, equipment_id: int) -> EquipmentModel:
    equipment = db.scalar(
        select(EquipmentModel)
        .where(EquipmentModel.id == equipment_id)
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
            detail="The selected equipment is not currently available.",
        )
    return equipment


@router.get("", response_model=list[AdminQuotationRead])
def list_quotations(
    quotation_status: QuotationStatus | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_quotation_admin),
) -> list[AdminQuotationRead]:
    """List quotations, optionally filtered by their current status."""
    del current_user
    statement = _quotation_statement().where(
        QuotationModel.rental_request_id.is_(None)
        | QuotationModel.booking_id.is_not(None)
    ).order_by(
        QuotationModel.created_at.desc(),
        QuotationModel.id.desc(),
    )
    if quotation_status is not None:
        statement = statement.where(QuotationModel.status == quotation_status)
    try:
        quotations = db.scalars(statement).unique().all()
        return [_quotation_response(quotation) for quotation in quotations]
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Quotations could not be loaded. Check the database connection.",
        ) from None


@router.get("/{quotation_id}", response_model=AdminQuotationRead)
def read_quotation(
    quotation_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_quotation_admin),
) -> AdminQuotationRead:
    """Return one quotation with its linked customer and equipment details."""
    del current_user
    try:
        quotation = db.scalar(
            _quotation_statement().where(QuotationModel.id == quotation_id)
        )
        if quotation is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Quotation was not found.",
            )
        return _quotation_response(quotation)
    except HTTPException:
        raise
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The quotation could not be loaded.",
        ) from None


@router.post(
    "",
    response_model=AdminQuotationRead,
    status_code=status.HTTP_201_CREATED,
)
def create_quotation(
    quotation_data: QuotationCreate,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_quotation_admin),
) -> AdminQuotationRead:
    """Create a Draft quotation using the current database equipment rate."""
    del current_user
    try:
        customer = _get_customer(db, quotation_data.customer_id)
        equipment = _get_available_equipment(db, quotation_data.equipment_id)
        rental_days, rental_subtotal, total_amount = _calculate_amounts(
            equipment.daily_rate,
            quotation_data.rental_start_date,
            quotation_data.rental_end_date,
            quotation_data.transportation_charge,
            quotation_data.mobilization_charge,
            quotation_data.other_charges,
            quotation_data.discount,
        )
        quotation = QuotationModel(
            quotation_number=(
                f"MECHVO-QT-{date.today().year}-{uuid4().hex[:12].upper()}"
            ),
            customer=customer,
            equipment=equipment,
            rental_start_date=quotation_data.rental_start_date,
            rental_end_date=quotation_data.rental_end_date,
            daily_rate=equipment.daily_rate,
            rental_days=rental_days,
            rental_subtotal=rental_subtotal,
            transportation_charge=quotation_data.transportation_charge,
            mobilization_charge=quotation_data.mobilization_charge,
            other_charges=quotation_data.other_charges,
            discount=quotation_data.discount,
            total_amount=total_amount,
            status="Draft",
            notes=quotation_data.notes,
        )
        db.add(quotation)
        db.commit()
        db.refresh(quotation)
        return _quotation_response(quotation)
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A quotation number conflict occurred. Please try again.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The quotation could not be created.",
        ) from None


@router.patch("/{quotation_id}", response_model=AdminQuotationRead)
def update_quotation(
    quotation_update: QuotationUpdate,
    quotation_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_quotation_admin),
) -> AdminQuotationRead:
    """Edit a Draft quotation or advance its status through allowed transitions."""
    del current_user
    try:
        quotation = db.scalar(
            _quotation_statement()
            .where(QuotationModel.id == quotation_id)
            .with_for_update(of=QuotationModel)
        )
        if quotation is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Quotation was not found.",
            )
        if quotation.booking_id is not None:
            booking_status = db.scalar(
                select(BookingModel.booking_status).where(
                    BookingModel.id == quotation.booking_id
                ).with_for_update()
            )
            if booking_status == "completed":
                raise HTTPException(
                    status_code=409,
                    detail="Quotations for completed bookings are read-only.",
                )

        rental_request = None
        if quotation.rental_request_id is not None:
            rental_request = db.scalar(
                select(RentalRequestModel)
                .where(RentalRequestModel.id == quotation.rental_request_id)
                .with_for_update(of=RentalRequestModel)
            )
            if rental_request is None:
                raise HTTPException(status_code=409, detail="The quotation's rental request was not found.")

        changes = quotation_update.model_dump(exclude_unset=True)
        next_status = changes.pop("status", None)
        if quotation.rental_request_id is not None and changes:
            raise HTTPException(
                status_code=400,
                detail="Edit a Rental Request quotation through its request workflow.",
            )
        if changes and quotation.status != "Draft":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Only Draft quotations can have their details edited.",
            )
        if (
            next_status is not None
            and next_status not in VALID_QUOTATION_TRANSITIONS[quotation.status]
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"A quotation cannot move from {quotation.status} "
                    f"to {next_status}."
                ),
            )
        if (
            quotation.rental_request_id is not None
            and quotation.booking_id is None
            and next_status in {"Accepted", "Rejected"}
        ):
            raise HTTPException(
                status_code=409,
                detail="The customer confirms a Rental Request quotation with Book Now.",
            )
        if (
            next_status == "Sent"
            and quotation.rental_request_id is not None
            and quotation.booking_id is None
        ):
            if quotation.estimated_delivery_date is None:
                raise HTTPException(
                    status_code=409,
                    detail="Set an estimated delivery date before sending this quotation.",
                )
            if quotation.estimated_delivery_date > quotation.rental_end_date:
                raise HTTPException(
                    status_code=422,
                    detail="Estimated delivery date cannot be later than the rental end date.",
                )
        if (
            next_status == "Sent"
            and rental_request is not None
            and quotation.booking_id is None
            and rental_request.status != "approved"
        ):
            raise HTTPException(
                status_code=409,
                detail="Only an approved Rental Request can receive a quotation.",
            )

        customer = quotation.customer
        if "customer_id" in changes:
            customer = _get_customer(db, changes.pop("customer_id"))
            quotation.customer = customer

        equipment = quotation.equipment
        if "equipment_id" in changes:
            equipment_id = changes.pop("equipment_id")
            if equipment_id != quotation.equipment_id:
                equipment = _get_available_equipment(db, equipment_id)
                quotation.equipment = equipment
                quotation.daily_rate = equipment.daily_rate

        start_date = changes.pop(
            "rental_start_date",
            quotation.rental_start_date,
        )
        end_date = changes.pop("rental_end_date", quotation.rental_end_date)
        transportation_charge = changes.pop(
            "transportation_charge",
            quotation.transportation_charge,
        )
        mobilization_charge = changes.pop(
            "mobilization_charge",
            quotation.mobilization_charge,
        )
        other_charges = changes.pop("other_charges", quotation.other_charges)
        discount = changes.pop("discount", quotation.discount)
        notes = changes.pop("notes", quotation.notes)

        if end_date <= start_date:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
                detail="The rental end date must be after the start date.",
            )

        rental_days, rental_subtotal, total_amount = _calculate_amounts(
            quotation.daily_rate,
            start_date,
            end_date,
            transportation_charge,
            mobilization_charge,
            other_charges,
            discount,
        )
        quotation.rental_start_date = start_date
        quotation.rental_end_date = end_date
        quotation.rental_days = rental_days
        quotation.rental_subtotal = rental_subtotal
        quotation.transportation_charge = transportation_charge
        quotation.mobilization_charge = mobilization_charge
        quotation.other_charges = other_charges
        quotation.discount = discount
        quotation.total_amount = total_amount
        quotation.notes = notes
        if next_status is not None:
            quotation.status = next_status
            if (
                next_status == "Sent"
                and rental_request is not None
                and quotation.booking_id is None
            ):
                rental_request.status = "quotation_sent"
                db.add(NotificationModel(
                    customer_id=rental_request.customer_id,
                    rental_request_id=rental_request.id,
                    booking_status="rental_request_quotation_sent",
                    title="Your Rental Request quotation is ready",
                    message=(
                        f"Quotation {quotation.quotation_number} for request "
                        f"RR-{rental_request.id} is ready. Estimated delivery: "
                        f"{quotation.estimated_delivery_date:%B %d, %Y}. "
                        "Review it and confirm with Book Now."
                    ),
                ))
        quotation.updated_at = datetime.now(timezone.utc)

        db.commit()
        db.refresh(quotation)
        return _quotation_response(quotation)
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The quotation update conflicts with a database constraint.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The quotation could not be updated.",
        ) from None

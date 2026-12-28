"""Authenticated payment record endpoints."""

from datetime import datetime, timezone
from decimal import Decimal
from typing import cast

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app.auth import get_current_user, get_db
from app.models import Booking as BookingModel
from app.models import Payment as PaymentModel
from app.models import User as UserModel
from app.schemas import (
    CustomerPaymentRequestCreate,
    PaymentCreate,
    PaymentRead,
    PaymentStatus,
    PaymentStatusUpdate,
)

router = APIRouter(prefix="/payments", tags=["Payments"])

PAYMENT_STATUS_TRANSITIONS = {
    "pending": {"paid", "failed"},
    "failed": {"pending", "paid"},
    "paid": {"refunded"},
    "refunded": set(),
}


def require_payment_admin(
    current_user: UserModel = Depends(get_current_user),
) -> UserModel:
    """Allow payment record creation and status changes only for admins."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only an admin can manage payment records.",
        )
    return current_user


def _payment_statement():
    return select(PaymentModel).options(
        joinedload(PaymentModel.booking).joinedload(BookingModel.customer),
        joinedload(PaymentModel.booking).joinedload(BookingModel.equipment),
    )


def _payment_response(payment: PaymentModel) -> PaymentRead:
    booking = payment.booking
    return PaymentRead(
        id=payment.id,
        booking_id=booking.id,
        amount=payment.amount,
        payment_method=payment.payment_method,
        payment_status=payment.payment_status,
        transaction_reference=payment.transaction_reference,
        paid_at=payment.paid_at,
        created_at=payment.created_at,
        customer_id=booking.customer_id,
        customer_name=booking.customer.full_name,
        customer_email=booking.customer.email,
        equipment_id=booking.equipment_id,
        equipment_name=booking.equipment.name,
        equipment_category=booking.equipment.category,
        booking_status=booking.booking_status,
        booking_start_date=booking.start_date,
        booking_end_date=booking.end_date,
        booking_total_amount=booking.total_amount,
    )


def _same_payment_request(payment: PaymentModel, payment_data: PaymentCreate) -> bool:
    return (
        payment.booking_id == payment_data.booking_id
        and payment.amount == payment_data.amount
        and payment.payment_method == payment_data.payment_method
    )


def _paid_total_for_booking(db: Session, booking_id: int) -> Decimal:
    total = db.scalar(
        select(func.sum(PaymentModel.amount)).where(
            PaymentModel.booking_id == booking_id,
            PaymentModel.payment_status == "paid",
        )
    )
    return total if total is not None else Decimal("0.00")


def _remaining_balance(booking: BookingModel, paid_total: Decimal) -> Decimal:
    return max(booking.total_amount - paid_total, Decimal("0.00"))



def _validate_payable_booking(booking: BookingModel) -> None:
    if booking.booking_status not in {"approved", "active", "completed"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Payments require an approved, active or completed booking.",
        )

    if (
        booking.customer_confirmation_required
        and booking.customer_confirmed_at is None
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Customer confirmation is required before recording payment.",
        )


def _validate_payment_amount(amount: Decimal) -> None:
    if not amount.is_finite() or amount <= 0:
        raise HTTPException(
            status_code=422,
            detail="Payment amount must be a positive finite value.",
        )

    if amount != amount.quantize(Decimal("0.01")):
        raise HTTPException(
            status_code=422,
            detail="Payment amount cannot have more than two decimal places.",
        )


def _ensure_no_pending_payment(
    db: Session,
    booking_id: int,
    exclude_payment_id: int | None = None,
) -> None:
    statement = select(PaymentModel.id).where(
        PaymentModel.booking_id == booking_id,
        PaymentModel.payment_status == "pending",
    )

    if exclude_payment_id is not None:
        statement = statement.where(
            PaymentModel.id != exclude_payment_id
        )

    if db.scalar(statement.limit(1)) is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A payment is already pending for this booking. Review it before recording another.",
        )


@router.get("", response_model=list[PaymentRead])
def list_payments(
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> list[PaymentRead]:
    """Return all payment records to admins and only owned bookings to customers."""
    statement = _payment_statement().join(PaymentModel.booking).order_by(
        PaymentModel.created_at.desc(), PaymentModel.id.desc()
    )
    if current_user.role != "admin":
        statement = statement.where(BookingModel.customer_id == current_user.id)

    try:
        payments = db.scalars(statement).unique().all()
        return [_payment_response(payment) for payment in payments]
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Payment records could not be loaded. Check the database connection.",
        ) from None


@router.post("/requests", response_model=PaymentRead, status_code=status.HTTP_201_CREATED)
def create_customer_payment_request(
    payment_data: CustomerPaymentRequestCreate,
    response: Response,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> PaymentRead:
    """Record an offline payment request; only Admin verification can mark it paid."""
    if current_user.role != "customer":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only customers can submit payment requests.",
        )

    try:
        existing = db.scalar(
            _payment_statement().where(
                PaymentModel.idempotency_key == payment_data.idempotency_key
            )
        )
        if existing is not None:
            if (
                existing.booking.customer_id == current_user.id
                and existing.booking_id == payment_data.booking_id
                and existing.payment_method == payment_data.payment_method
            ):
                response.status_code = status.HTTP_200_OK
                return _payment_response(existing)
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This request key was already used for another payment request.",
            )

        booking = db.scalar(
            select(BookingModel)
            .where(
                BookingModel.id == payment_data.booking_id,
                BookingModel.customer_id == current_user.id,
            )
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
        if booking.booking_status not in {"approved", "active", "completed"}:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Payment requests are available after booking approval.",
            )
        if booking.customer_confirmation_required and booking.customer_confirmed_at is None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Confirm this approved booking before requesting payment.",
            )

        # Recheck the idempotency key after acquiring the booking lock so a
        # concurrent retry returns its original pending request.
        existing = db.scalar(
            _payment_statement().where(
                PaymentModel.idempotency_key == payment_data.idempotency_key
            )
        )
        if existing is not None:
            if (
                existing.booking.customer_id == current_user.id
                and existing.booking_id == booking.id
                and existing.payment_method == payment_data.payment_method
            ):
                response.status_code = status.HTTP_200_OK
                return _payment_response(existing)
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This request key was already used for another payment request.",
            )

        pending_id = db.scalar(
            select(PaymentModel.id).where(
                PaymentModel.booking_id == booking.id,
                PaymentModel.payment_status == "pending",
            )
        )
        if pending_id is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A payment request is already pending for this booking.",
            )

        outstanding_amount = _remaining_balance(
            booking,
            _paid_total_for_booking(db, booking.id),
        )
        if outstanding_amount <= 0:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This booking has no outstanding balance.",
            )

        payment = PaymentModel(
            booking_id=booking.id,
            amount=outstanding_amount,
            payment_method=payment_data.payment_method,
            payment_status="pending",
            idempotency_key=payment_data.idempotency_key,
        )
        db.add(payment)
        db.commit()
        db.refresh(payment)
        return _payment_response(payment)
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A payment request already exists for this booking.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The payment request could not be saved. Check the database connection.",
        ) from None


@router.post("", response_model=PaymentRead, status_code=status.HTTP_201_CREATED)
def create_pending_payment(
    payment_data: PaymentCreate,
    response: Response,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_payment_admin),
) -> PaymentRead:
    """Create a pending record; retries with the same key cannot create duplicates."""
    try:
        existing = db.scalar(
            _payment_statement().where(
                PaymentModel.idempotency_key == payment_data.idempotency_key
            )
        )
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Payment records are unavailable. Check the database connection and payment schema.",
        ) from None
    if existing is not None:
        if _same_payment_request(existing, payment_data):
            response.status_code = status.HTTP_200_OK
            return _payment_response(existing)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This idempotency key was already used for a different payment record.",
        )

    try:
        booking = db.scalar(
            select(BookingModel)
            .where(BookingModel.id == payment_data.booking_id)
            .options(
                joinedload(BookingModel.customer),
                joinedload(BookingModel.equipment),
            )
            .with_for_update(of=BookingModel)
        )
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The booking could not be checked. Check the database connection.",
        ) from None
    if booking is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Booking was not found.",
        )

    try:
        # The booking lock serializes payment creation and status updates.
        existing = db.scalar(
            _payment_statement().where(
                PaymentModel.idempotency_key == payment_data.idempotency_key
            )
        )

        if existing is not None:
            if _same_payment_request(existing, payment_data):
                response.status_code = status.HTTP_200_OK
                return _payment_response(existing)

            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="This request key belongs to another payment.",
            )

        _validate_payable_booking(booking)
        _validate_payment_amount(payment_data.amount)
        _ensure_no_pending_payment(db, booking.id)

        remaining_balance = _remaining_balance(
            booking,
            _paid_total_for_booking(db, booking.id),
        )
    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The booking balance could not be checked. Check the database connection.",
        ) from None
    if payment_data.amount > remaining_balance:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=(
                "Payment amount cannot exceed the booking's remaining balance "
                f"of \u20b9{remaining_balance:,.2f}."
            ),
        )

    payment = PaymentModel(
        booking_id=booking.id,
        amount=payment_data.amount,
        payment_method=payment_data.payment_method,
        payment_status="pending",
        idempotency_key=payment_data.idempotency_key,
    )
    db.add(payment)
    try:
        db.commit()
        db.refresh(payment)
        return _payment_response(payment)
    except IntegrityError:
        db.rollback()
        try:
            existing = db.scalar(
                _payment_statement().where(
                    PaymentModel.idempotency_key == payment_data.idempotency_key
                )
            )
        except SQLAlchemyError:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="Payment records are unavailable. Check the database connection and payment schema.",
            ) from None
        if existing is not None and _same_payment_request(existing, payment_data):
            response.status_code = status.HTTP_200_OK
            return _payment_response(existing)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The payment record conflicts with an existing database record.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The payment record could not be saved. Check the database connection.",
        ) from None


@router.patch("/{payment_id}", response_model=PaymentRead)
def update_payment_status(
    payment_id: int,
    status_update: PaymentStatusUpdate,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_payment_admin),
) -> PaymentRead:
    """Update an Admin-reviewed payment status without processing any money."""
    try:
        booking_id = db.scalar(
            select(PaymentModel.booking_id).where(PaymentModel.id == payment_id)
        )
        if booking_id is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Payment record was not found.",
            )

        booking = db.scalar(
            select(BookingModel)
            .where(BookingModel.id == booking_id)
            .with_for_update(of=BookingModel)
        )
        if booking is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Booking was not found.",
            )

        payment = db.scalar(
            _payment_statement()
            .where(PaymentModel.id == payment_id)
            .with_for_update(of=PaymentModel)
        )
        if payment is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Payment record was not found.",
            )

        previous_status = payment.payment_status
        next_status = status_update.payment_status
        if (
            next_status != previous_status
            and next_status not in PAYMENT_STATUS_TRANSITIONS.get(previous_status, set())
        ):
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail=f"A payment cannot move from {previous_status} to {next_status}.",
            )

        if next_status == "pending" and previous_status != "pending":
            _validate_payable_booking(booking)
            _validate_payment_amount(payment.amount)
            _ensure_no_pending_payment(db, booking.id, payment.id)

            if payment.amount > _remaining_balance(
                booking, _paid_total_for_booking(db, booking.id)
            ):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Payment exceeds the current outstanding balance.",
                )

        if next_status == "paid" and previous_status != "paid":
            _validate_payable_booking(booking)
            _validate_payment_amount(payment.amount)
            remaining_balance = _remaining_balance(
                booking,
                _paid_total_for_booking(db, booking.id),
            )
            if payment.amount > remaining_balance:
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail=(
                        "Payment cannot be marked paid because it exceeds the "
                        f"booking's remaining balance of \u20b9{remaining_balance:,.2f}."
                    ),
                )

        reference = payment.transaction_reference

        if status_update.transaction_reference is not None:
            proposed_reference = status_update.transaction_reference.strip() or None

            if (
                previous_status in {"paid", "refunded"}
                and proposed_reference != payment.transaction_reference
            ):
                raise HTTPException(
                    status_code=status.HTTP_409_CONFLICT,
                    detail="Transaction references on settled payments cannot be changed.",
                )

            reference = proposed_reference

        if next_status == "paid" and previous_status != "paid":
            if not reference:
                raise HTTPException(
                    status_code=422,
                    detail="A verified transaction reference or cash receipt number is required.",
                )

        payment.payment_status = cast(PaymentStatus, next_status)

        if status_update.transaction_reference is not None:
            payment.transaction_reference = reference
        if next_status == "paid" and payment.paid_at is None:
            payment.paid_at = datetime.now(timezone.utc)
        elif next_status in {"pending", "failed"}:
            payment.paid_at = None

        db.commit()
        db.refresh(payment)
        return _payment_response(payment)
    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Payment status could not be saved. Check the database connection.",
        ) from None

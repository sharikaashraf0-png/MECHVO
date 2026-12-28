"""Administrator endpoints for contracts linked to approved bookings."""

from datetime import date, datetime, timezone
from typing import cast

from fastapi import APIRouter, Depends, HTTPException, Path, Query, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app.auth import get_current_user, get_db
from app.models import Booking as BookingModel
from app.models import Contract as ContractModel
from app.models import User as UserModel
from app.schemas import (
    AdminContractRead,
    ContractBookingRead,
    ContractCustomerRead,
    ContractEquipmentRead,
    ContractStatus,
    ContractStatusUpdate,
    BookingStatus,
)

router = APIRouter(prefix="/admin/contracts", tags=["Admin Contracts"])
EXPIRY_REMINDER_DAYS = 30
VALID_CONTRACT_TRANSITIONS = {
    "Draft": {"Active", "Cancelled"},
    "Active": {"Expired", "Cancelled"},
    "Expired": set(),
    "Cancelled": set(),
}


def require_contract_admin(
    current_user: UserModel = Depends(get_current_user),
) -> UserModel:
    """Restrict contract management to authenticated Admin accounts."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Admin accounts can manage contracts.",
        )
    return current_user


def _contract_statement():
    return select(ContractModel).options(
        joinedload(ContractModel.booking).joinedload(BookingModel.customer),
        joinedload(ContractModel.booking).joinedload(BookingModel.equipment),
    )


def _contract_response(contract: ContractModel) -> AdminContractRead:
    booking = contract.booking
    days_until_expiry = (booking.end_date - date.today()).days
    return AdminContractRead(
        id=contract.id,
        contract_number=contract.contract_number,
        booking_id=contract.booking_id,
        status=cast(ContractStatus, contract.status),
        created_at=contract.created_at,
        updated_at=contract.updated_at,
        days_until_expiry=days_until_expiry,
        expiry_reminder=(
            contract.status == "Active"
            and 0 <= days_until_expiry <= EXPIRY_REMINDER_DAYS
        ),
        booking=ContractBookingRead(
            id=booking.id,
            booking_status=cast(BookingStatus, booking.booking_status),
            start_date=booking.start_date,
            end_date=booking.end_date,
            total_amount=booking.total_amount,
            customer=ContractCustomerRead(
                id=booking.customer.id,
                full_name=booking.customer.full_name,
                email=booking.customer.email,
                phone=booking.customer.phone,
            ),
            equipment=ContractEquipmentRead(
                id=booking.equipment.id,
                name=booking.equipment.name,
                category=booking.equipment.category,
                brand=booking.equipment.brand,
                model=booking.equipment.model,
                location=booking.equipment.location,
            ),
        ),
    )


@router.get("", response_model=list[AdminContractRead])
def list_contracts(
    contract_status: ContractStatus | None = Query(default=None, alias="status"),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_contract_admin),
) -> list[AdminContractRead]:
    """List real contracts and indicate whether each needs an expiry reminder."""
    statement = _contract_statement().order_by(
        ContractModel.created_at.desc(),
        ContractModel.id.desc(),
    )
    if contract_status is not None:
        statement = statement.where(ContractModel.status == contract_status)
    try:
        contracts = db.scalars(statement).unique().all()
        return [_contract_response(contract) for contract in contracts]
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Contracts could not be loaded. Check the database connection.",
        ) from None


@router.get("/{contract_id}", response_model=AdminContractRead)
def read_contract(
    contract_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_contract_admin),
) -> AdminContractRead:
    """Return one contract with its linked booking, customer, and equipment."""
    try:
        contract = db.scalar(
            _contract_statement().where(ContractModel.id == contract_id)
        )
        if contract is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Contract was not found.",
            )
        return _contract_response(contract)
    except HTTPException:
        raise
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The contract could not be loaded.",
        ) from None


@router.post(
    "/from-booking/{booking_id}",
    response_model=AdminContractRead,
    status_code=status.HTTP_201_CREATED,
)
def create_contract_from_booking(
    booking_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_contract_admin),
) -> AdminContractRead:
    """Create one Draft contract from an existing approved booking."""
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
        if booking.booking_status != "approved":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A contract can only be created from an approved booking.",
            )

        existing_contract = db.scalar(
            select(ContractModel.id).where(ContractModel.booking_id == booking_id)
        )
        if existing_contract is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="A contract already exists for this booking.",
            )

        contract = ContractModel(
            contract_number=f"MECHVO-CT-{date.today().year}-{booking.id:06d}",
            booking=booking,
            status="Draft",
        )
        db.add(contract)
        db.commit()
        db.refresh(contract)
        return _contract_response(contract)
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A contract already exists for this booking.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The contract could not be created. Check the database connection.",
        ) from None


@router.patch("/{contract_id}", response_model=AdminContractRead)
def update_contract_status(
    contract_update: ContractStatusUpdate,
    contract_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_contract_admin),
) -> AdminContractRead:
    """Update a contract's status without changing its booking-derived details."""
    try:
        contract = db.scalar(
            _contract_statement()
            .where(ContractModel.id == contract_id)
            .with_for_update(of=ContractModel)
        )
        if contract is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Contract was not found.",
            )

        if contract_update.status not in VALID_CONTRACT_TRANSITIONS[contract.status]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    f"A contract cannot move from {contract.status} "
                    f"to {contract_update.status}."
                ),
            )

        if (
            contract_update.status == "Expired"
            and date.today() <= contract.booking.end_date
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=(
                    "A contract cannot be marked Expired until its rental "
                    "end date has passed."
                ),
            )

        contract.status = contract_update.status
        contract.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(contract)
        return _contract_response(contract)
    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The contract status could not be updated.",
        ) from None

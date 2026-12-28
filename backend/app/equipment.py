"""CRUD (create, read, update, delete) endpoints for MECHVO equipment."""

from datetime import date

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.auth import get_current_user, get_db
from app.equipment_availability import (
    calculated_availability_status,
    currently_rented_equipment_ids,
)
from app.models import Equipment as EquipmentModel
from app.models import User as UserModel
from app.schemas import EquipmentBatchCreate, EquipmentCreate, EquipmentRead, EquipmentUpdate

router = APIRouter(prefix="/equipment", tags=["Equipment"])


def require_equipment_manager(
    current_user: UserModel = Depends(get_current_user),
) -> UserModel:
    """Allow equipment changes only for admins."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only an admin can manage equipment.",
        )
    return current_user


def get_visible_equipment(
    equipment_id: int,
    db: Session,
) -> EquipmentModel:
    """Load one equipment record or report that it does not exist."""
    equipment = db.get(EquipmentModel, equipment_id)
    if equipment is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Equipment was not found.",
        )
    return equipment


def _equipment_read(equipment: EquipmentModel, rented_ids: set[int]) -> EquipmentRead:
    response = EquipmentRead.model_validate(equipment)
    return response.model_copy(
        update={
            "availability_status": calculated_availability_status(
                equipment.availability_status,
                equipment.id in rented_ids,
            ),
            "rental_listing_id": (
                equipment.rental_listing_link.rental_listing_id
                if equipment.rental_listing_link is not None
                else None
            ),
        }
    )


@router.post("", response_model=EquipmentRead, status_code=status.HTTP_201_CREATED)
def create_equipment(
    equipment_data: EquipmentCreate,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_equipment_manager),
) -> EquipmentModel:
    """Add a new equipment record associated with an active account."""
    owner = db.get(UserModel, equipment_data.owner_id)
    if owner is None or owner.role not in {"admin", "customer"} or not owner.is_active:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="owner_id must identify an active customer or admin account.",
        )

    equipment = EquipmentModel(**equipment_data.model_dump())
    db.add(equipment)
    try:
        db.commit()
        db.refresh(equipment)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="The equipment data conflicts with a database constraint.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Equipment could not be saved. Check the database connection.",
        ) from None
    return equipment


@router.post("/bulk", response_model=list[EquipmentRead], status_code=status.HTTP_201_CREATED)
def create_equipment_batch(
    batch_data: EquipmentBatchCreate,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_equipment_manager),
) -> list[EquipmentModel]:
    """Add quantity separate physical-unit records in one atomic operation."""
    equipment_data = batch_data.equipment
    owner = db.get(UserModel, equipment_data.owner_id)
    if owner is None or owner.role not in {"admin", "customer"} or not owner.is_active:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="owner_id must identify an active customer or admin account.",
        )

    records = [
        EquipmentModel(**equipment_data.model_dump())
        for _ in range(batch_data.quantity)
    ]
    db.add_all(records)
    try:
        db.flush()
        db.commit()
        for record in records:
            db.refresh(record)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="The equipment data conflicts with a database constraint; no units were added.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Equipment could not be saved. Check the database connection; no units were added.",
        ) from None
    return records


@router.get("", response_model=list[EquipmentRead])
def list_equipment(
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> list[EquipmentRead]:
    """List equipment with status derived from current rental and return records."""
    statement = select(EquipmentModel).order_by(EquipmentModel.id)
    try:
        equipment = list(db.scalars(statement).all())
        rented_ids = currently_rented_equipment_ids(
            db,
            {item.id for item in equipment},
            date.today(),
        )
        return [_equipment_read(item, rented_ids) for item in equipment]
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Equipment could not be loaded. Check the database connection.",
        ) from None


@router.get("/{equipment_id}", response_model=EquipmentRead)
def read_equipment(
    equipment_id: int,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> EquipmentRead:
    """Return the details of one equipment record."""
    equipment = get_visible_equipment(equipment_id, db)
    try:
        rented_ids = currently_rented_equipment_ids(
            db,
            {equipment.id},
            date.today(),
        )
        return _equipment_read(equipment, rented_ids)
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Equipment status could not be calculated. Check the database connection.",
        ) from None


@router.put("/{equipment_id}", response_model=EquipmentRead)
def update_equipment(
    equipment_id: int,
    equipment_data: EquipmentUpdate,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_equipment_manager),
) -> EquipmentModel:
    """Update supplied fields without allowing ownership to be transferred."""
    equipment = get_visible_equipment(equipment_id, db)
    for field, value in equipment_data.model_dump(exclude_unset=True).items():
        if value is None and field in {"name", "category", "daily_rate", "availability_status"}:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"{field} cannot be set to null.",
            )
        setattr(equipment, field, value)

    try:
        db.commit()
        db.refresh(equipment)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="The equipment data conflicts with a database constraint.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Equipment could not be updated. Check the database connection and submitted values.",
        ) from None
    return equipment


@router.delete("/{equipment_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_equipment(
    equipment_id: int,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_equipment_manager),
) -> None:
    """Delete one item only when no booking or maintenance row references it."""
    equipment = get_visible_equipment(equipment_id, db)
    db.delete(equipment)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="This equipment is linked to bookings or maintenance records and cannot be deleted.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Equipment could not be deleted. Check the database connection.",
        ) from None

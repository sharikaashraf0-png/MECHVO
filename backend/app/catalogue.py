"""CRUD (create, read) endpoints for the MECHVO equipment master catalogue.

The catalogue is independent of the rental inventory. It stores equipment
type definitions only - no prices, availability, or stock quantities.
"""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.auth import get_current_user, get_db
from app.models import EquipmentCatalogue as CatalogueModel
from app.schemas import (
    EquipmentCatalogueCreate,
    EquipmentCatalogueRead,
    EquipmentCatalogueUpdate,
)

router = APIRouter(prefix="/catalogue", tags=["Equipment Catalogue"])


def require_catalogue_manager(
    current_user=Depends(get_current_user),
):
    """Allow catalogue changes only for admins."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only an admin can manage the equipment catalogue.",
        )
    return current_user


def get_catalogue_entry(entry_id: int, db: Session) -> CatalogueModel:
    """Load one catalogue entry or report that it does not exist."""
    entry = db.get(CatalogueModel, entry_id)
    if entry is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Catalogue entry was not found.",
        )
    return entry


@router.post(
    "", response_model=EquipmentCatalogueRead, status_code=status.HTTP_201_CREATED
)
def create_catalogue_entry(
    entry_data: EquipmentCatalogueCreate,
    db: Session = Depends(get_db),
    current_user=Depends(require_catalogue_manager),
) -> CatalogueModel:
    """Add a new equipment type to the master catalogue."""
    entry = CatalogueModel(**entry_data.model_dump())
    db.add(entry)
    try:
        db.commit()
        db.refresh(entry)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A catalogue entry with this name already exists.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Catalogue entry could not be saved. Check the database connection.",
        ) from None
    return entry


@router.get("", response_model=list[EquipmentCatalogueRead])
def list_catalogue_entries(
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
) -> list[CatalogueModel]:
    """List all active catalogue entries."""
    statement = select(CatalogueModel).where(
        CatalogueModel.is_active == True  # noqa: E712
    ).order_by(CatalogueModel.category, CatalogueModel.name)
    try:
        return list(db.scalars(statement).all())
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Catalogue could not be loaded. Check the database connection.",
        ) from None


@router.get("/{entry_id}", response_model=EquipmentCatalogueRead)
def read_catalogue_entry(
    entry_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(get_current_user),
) -> CatalogueModel:
    """Return the details of one catalogue entry."""
    return get_catalogue_entry(entry_id, db)


@router.put("/{entry_id}", response_model=EquipmentCatalogueRead)
def update_catalogue_entry(
    entry_id: int,
    entry_data: EquipmentCatalogueUpdate,
    db: Session = Depends(get_db),
    current_user=Depends(require_catalogue_manager),
) -> CatalogueModel:
    """Update supplied fields of an existing catalogue entry."""
    entry = get_catalogue_entry(entry_id, db)
    for field, value in entry_data.model_dump(exclude_unset=True).items():
        if value is None and field in {"name", "category"}:
            raise HTTPException(
                status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
                detail=f"{field} cannot be set to null.",
            )
        setattr(entry, field, value)

    try:
        db.commit()
        db.refresh(entry)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="A catalogue entry with this name already exists.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Catalogue entry could not be updated. Check the database connection.",
        ) from None
    return entry


@router.delete("/{entry_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_catalogue_entry(
    entry_id: int,
    db: Session = Depends(get_db),
    current_user=Depends(require_catalogue_manager),
) -> None:
    """Soft-delete a catalogue entry by setting is_active to false."""
    entry = get_catalogue_entry(entry_id, db)
    entry.is_active = False
    try:
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Catalogue entry could not be deleted. Check the database connection.",
        ) from None
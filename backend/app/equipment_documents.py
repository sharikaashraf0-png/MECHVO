"""Private documents attached to physical equipment records."""

import logging
from pathlib import Path

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app import documents as private_documents
from app.auth import get_current_user, get_db
from app.models import Equipment as EquipmentModel
from app.models import EquipmentDocument as EquipmentDocumentModel
from app.models import RentalListing as RentalListingModel
from app.models import RentalListingEquipment as RentalListingEquipmentModel
from app.models import User as UserModel
from app.schemas import (
    CustomerEquipmentDocumentRead,
    EquipmentDocumentRead,
    EquipmentDocumentType,
    EquipmentDocumentUpdate,
    EquipmentDocumentVisibility,
)

router = APIRouter(prefix="/equipment-documents", tags=["Equipment Documents"])
logger = logging.getLogger(__name__)
CUSTOMER_DOCUMENT_TYPES = {
    "insurance_certificate",
    "safety_inspection_certificate",
    "registration_certificate",
    "maintenance_service_record",
    "other_supporting_document",
}
RESTRICTED_DOCUMENT_TYPES = {"purchase_invoice", "ownership_document"}


def _require_admin(user: UserModel) -> UserModel:
    if user.role != "admin":
        raise HTTPException(status_code=403, detail="Only an Admin can manage equipment documents.")
    return user


def _require_customer(user: UserModel) -> UserModel:
    if user.role != "customer":
        raise HTTPException(status_code=403, detail="Only a customer can view approved equipment documents.")
    return user


def _read(document: EquipmentDocumentModel) -> EquipmentDocumentRead:
    return EquipmentDocumentRead(
        id=document.id,
        equipment_id=document.equipment_id,
        equipment_name=document.equipment.name,
        document_type=document.document_type,
        original_filename=document.original_filename,
        content_type=document.content_type,
        file_size=document.file_size,
        customer_visibility=document.customer_visibility,
        is_demo=document.is_demo,
        uploader_id=document.uploader_id,
        uploader_name=document.uploader.full_name,
        created_at=document.created_at,
    )


def _customer_read(document: EquipmentDocumentModel) -> CustomerEquipmentDocumentRead:
    return CustomerEquipmentDocumentRead(
        id=document.id,
        equipment_id=document.equipment_id,
        equipment_name=document.equipment.name,
        document_type=document.document_type,
        original_filename=document.original_filename,
        content_type=document.content_type,
        file_size=document.file_size,
        is_demo=document.is_demo,
        created_at=document.created_at,
    )


def _admin_document(db: Session, document_id: int) -> EquipmentDocumentModel:
    document = db.scalar(
        select(EquipmentDocumentModel)
        .where(EquipmentDocumentModel.id == document_id)
        .options(joinedload(EquipmentDocumentModel.equipment), joinedload(EquipmentDocumentModel.uploader))
    )
    if document is None:
        raise HTTPException(status_code=404, detail="Equipment document was not found.")
    return document


def _customer_document(db: Session, document_id: int) -> EquipmentDocumentModel:
    document = db.scalar(
        select(EquipmentDocumentModel)
        .join(EquipmentDocumentModel.equipment)
        .join(EquipmentModel.rental_listing_link)
        .join(RentalListingEquipmentModel.rental_listing)
        .where(
            EquipmentDocumentModel.id == document_id,
            EquipmentDocumentModel.customer_visibility == "customer_approved",
            EquipmentDocumentModel.document_type.in_(CUSTOMER_DOCUMENT_TYPES),
            RentalListingModel.is_active.is_(True),
        )
        .options(joinedload(EquipmentDocumentModel.equipment), joinedload(EquipmentDocumentModel.uploader))
    )
    if document is None:
        raise HTTPException(status_code=404, detail="Approved equipment document was not found.")
    return document


def _write_file(document: EquipmentDocumentModel, disposition: str):
    return private_documents._serve_file(document, disposition)


@router.get("/admin/{equipment_id}", response_model=list[EquipmentDocumentRead])
def list_admin_equipment_documents(
    equipment_id: int,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> list[EquipmentDocumentRead]:
    _require_admin(current_user)
    try:
        rows = db.scalars(
            select(EquipmentDocumentModel)
            .where(EquipmentDocumentModel.equipment_id == equipment_id)
            .options(joinedload(EquipmentDocumentModel.equipment), joinedload(EquipmentDocumentModel.uploader))
            .order_by(EquipmentDocumentModel.created_at.desc(), EquipmentDocumentModel.id.desc())
        ).unique().all()
        return [_read(row) for row in rows]
    except SQLAlchemyError:
        raise HTTPException(status_code=503, detail="Equipment documents could not be loaded.") from None


@router.post("/admin/{equipment_id}", response_model=EquipmentDocumentRead, status_code=201)
async def upload_equipment_document(
    equipment_id: int,
    document_type: EquipmentDocumentType = Form(),
    customer_visibility: EquipmentDocumentVisibility = Form("private"),
    file: UploadFile = File(),
    is_demo: bool = Form(False),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> EquipmentDocumentRead:
    _require_admin(current_user)
    if customer_visibility == "customer_approved" and document_type in RESTRICTED_DOCUMENT_TYPES:
        raise HTTPException(status_code=422, detail="Purchase invoices and ownership documents must remain private.")
    equipment = db.get(EquipmentModel, equipment_id)
    if equipment is None:
        raise HTTPException(status_code=404, detail="Equipment was not found.")

    original_filename, content_type, contents = await private_documents._read_valid_upload(file)
    extension = Path(original_filename).suffix.lower()
    storage_filename, stored_path = private_documents._store_file(contents, extension)
    document = EquipmentDocumentModel(
        equipment=equipment,
        document_type=document_type,
        original_filename=original_filename,
        storage_filename=storage_filename,
        content_type=content_type,
        file_size=len(contents),
        customer_visibility=customer_visibility,
        is_demo=is_demo,
        uploader=current_user,
    )
    db.add(document)
    try:
        db.commit()
        db.refresh(document)
        return _read(document)
    except IntegrityError:
        db.rollback()
        private_documents._remove_file(stored_path)
        raise HTTPException(status_code=409, detail="The equipment document conflicts with an existing record.") from None
    except SQLAlchemyError:
        db.rollback()
        private_documents._remove_file(stored_path)
        raise HTTPException(status_code=503, detail="The equipment document could not be saved.") from None


@router.patch("/admin/documents/{document_id}", response_model=EquipmentDocumentRead)
def update_equipment_document(
    document_id: int,
    update: EquipmentDocumentUpdate,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> EquipmentDocumentRead:
    _require_admin(current_user)
    document = _admin_document(db, document_id)
    changes = update.model_dump(exclude_unset=True)
    document_type = changes.get("document_type", document.document_type)
    customer_visibility = changes.get("customer_visibility", document.customer_visibility)
    if customer_visibility == "customer_approved" and document_type in RESTRICTED_DOCUMENT_TYPES:
        raise HTTPException(status_code=422, detail="Purchase invoices and ownership documents must remain private.")
    for field, value in changes.items():
        setattr(document, field, value)
    try:
        db.commit()
        db.refresh(document)
        return _read(document)
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(status_code=503, detail="Equipment document changes could not be saved.") from None


@router.delete("/admin/documents/{document_id}", status_code=204)
def delete_equipment_document(
    document_id: int,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> Response:
    _require_admin(current_user)
    document = _admin_document(db, document_id)
    try:
        stored_path = private_documents._stored_file_path(document.storage_filename)
        db.delete(document)
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except (OSError, RuntimeError):
        db.rollback()
        raise HTTPException(status_code=503, detail="Private equipment document storage is unavailable.") from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(status_code=503, detail="Equipment document could not be deleted.") from None
    try:
        stored_path.unlink(missing_ok=True)
    except OSError:
        logger.exception("Equipment document row deleted, but private file cleanup failed.")
        raise HTTPException(status_code=503, detail="Document record deleted, but its private file could not be removed.") from None
    return Response(status_code=204)


@router.get("/admin/documents/{document_id}/preview")
def preview_admin_equipment_document(
    document_id: int,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
):
    _require_admin(current_user)
    return _write_file(_admin_document(db, document_id), "inline")


@router.get("/admin/documents/{document_id}/download")
def download_admin_equipment_document(
    document_id: int,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
):
    _require_admin(current_user)
    return _write_file(_admin_document(db, document_id), "attachment")


@router.get("/listings/{listing_id}", response_model=list[CustomerEquipmentDocumentRead])
def list_customer_equipment_documents(
    listing_id: int,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> list[CustomerEquipmentDocumentRead]:
    _require_customer(current_user)
    try:
        rows = db.scalars(
            select(EquipmentDocumentModel)
            .join(EquipmentDocumentModel.equipment)
            .join(EquipmentModel.rental_listing_link)
            .join(RentalListingEquipmentModel.rental_listing)
            .where(
                RentalListingModel.id == listing_id,
                RentalListingModel.is_active.is_(True),
                EquipmentDocumentModel.customer_visibility == "customer_approved",
                EquipmentDocumentModel.document_type.in_(CUSTOMER_DOCUMENT_TYPES),
            )
            .options(joinedload(EquipmentDocumentModel.equipment), joinedload(EquipmentDocumentModel.uploader))
            .order_by(EquipmentDocumentModel.created_at.desc(), EquipmentDocumentModel.id.desc())
        ).unique().all()
        return [_customer_read(row) for row in rows]
    except SQLAlchemyError:
        raise HTTPException(status_code=503, detail="Approved equipment documents could not be loaded.") from None


@router.get("/customer/documents/{document_id}/preview")
def preview_customer_equipment_document(
    document_id: int,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
):
    _require_customer(current_user)
    return _write_file(_customer_document(db, document_id), "inline")


@router.get("/customer/documents/{document_id}/download")
def download_customer_equipment_document(
    document_id: int,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
):
    _require_customer(current_user)
    return _write_file(_customer_document(db, document_id), "attachment")

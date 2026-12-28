"""Private customer and administrator document endpoints."""

import logging
import os
import re
import secrets
from datetime import datetime, timezone
from http import HTTPStatus
from pathlib import Path
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Form, HTTPException, Response, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import or_, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, joinedload

from app.auth import get_current_user, get_db
from app.models import Booking as BookingModel
from app.models import Document as DocumentModel
from app.models import RentalListing as RentalListingModel
from app.models import RentalRequest as RentalRequestModel
from app.models import User as UserModel
from app.schemas import DocumentRead, DocumentStatus, DocumentType, DocumentUpdate

router = APIRouter(prefix="/documents", tags=["Documents"])
logger = logging.getLogger(__name__)

BACKEND_DIR = Path(__file__).resolve().parents[1]
PROJECT_ROOT = BACKEND_DIR.parent
DEFAULT_DOCUMENT_STORAGE_DIR = BACKEND_DIR / "private_documents"
DOCUMENT_STORAGE_DIR = Path(
    os.getenv("MECHVO_DOCUMENT_STORAGE_DIR", str(DEFAULT_DOCUMENT_STORAGE_DIR))
)
MAX_UPLOAD_SIZE_BYTES = 10 * 1024 * 1024

ALLOWED_FILE_TYPES = {
    ".pdf": ("application/pdf", lambda data: data.startswith(b"%PDF-") and b"%%EOF" in data[-2048:]),
    ".png": ("image/png", lambda data: data.startswith(b"\x89PNG\r\n\x1a\n")),
    ".jpg": ("image/jpeg", lambda data: data.startswith(b"\xff\xd8\xff")),
    ".jpeg": ("image/jpeg", lambda data: data.startswith(b"\xff\xd8\xff")),
    ".webp": ("image/webp", lambda data: len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP"),
}
CUSTOMER_UPLOAD_TYPES = {"identity", "insurance", "permit", "other"}
CUSTOMER_DELETABLE_STATUS = "uploaded"
STORAGE_FILENAME_PATTERN = re.compile(r"^[a-f0-9]{48}\.(pdf|png|jpg|jpeg|webp)$")


def require_document_customer(
    current_user: UserModel = Depends(get_current_user),
) -> UserModel:
    if current_user.role != "customer":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only a customer can use customer document operations.",
        )
    return current_user


def require_document_admin(
    current_user: UserModel = Depends(get_current_user),
) -> UserModel:
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only an admin can manage official documents.",
        )
    return current_user


def _document_statement():
    return select(DocumentModel).options(
        joinedload(DocumentModel.booking).joinedload(BookingModel.customer),
        joinedload(DocumentModel.booking).joinedload(BookingModel.equipment),
        joinedload(DocumentModel.rental_request).joinedload(RentalRequestModel.customer),
        joinedload(DocumentModel.rental_request)
        .joinedload(RentalRequestModel.rental_listing)
        .joinedload(RentalListingModel.catalogue_entry),
        joinedload(DocumentModel.uploader),
    )


def _document_response(
    document: DocumentModel,
    current_user: UserModel,
) -> DocumentRead:
    booking = document.booking
    rental_request = document.rental_request
    customer = booking.customer if booking else rental_request.customer
    equipment_name = (
        booking.equipment.name
        if booking
        else rental_request.rental_listing.catalogue_entry.name
    )
    can_delete = (
        current_user.role == "customer"
        and customer.id == current_user.id
        and document.uploader_id == current_user.id
        and not document.is_official
        and document.document_status == CUSTOMER_DELETABLE_STATUS
    )
    return DocumentRead(
        id=document.id,
        booking_id=booking.id if booking else None,
        rental_request_id=rental_request.id if rental_request else None,
        customer_id=customer.id,
        customer_name=customer.full_name,
        equipment_name=equipment_name,
        document_type=document.document_type,
        original_filename=document.original_filename,
        content_type=document.content_type,
        file_size=document.file_size,
        uploader_id=document.uploader_id,
        uploader_name=document.uploader.full_name,
        is_official=document.is_official,
        issued_at=document.issued_at,
        document_status=document.document_status,
        created_at=document.created_at,
        can_delete=can_delete,
    )


def _storage_root() -> Path:
    configured_path = DOCUMENT_STORAGE_DIR.expanduser()
    if not configured_path.is_absolute():
        raise RuntimeError("Custom private document storage must use an absolute path.")

    root = configured_path.resolve()
    default_path = DEFAULT_DOCUMENT_STORAGE_DIR.absolute()
    if root != default_path and (root == PROJECT_ROOT or PROJECT_ROOT in root.parents):
        raise RuntimeError(
            "Custom private document storage must be outside the MECHVO project directory."
        )

    public_directory = (PROJECT_ROOT / "frontend" / "public").resolve()
    if root == public_directory or public_directory in root.parents:
        raise RuntimeError("Private document storage cannot be inside frontend/public.")
    return root


def _stored_file_path(storage_filename: str) -> Path:
    if not STORAGE_FILENAME_PATTERN.fullmatch(storage_filename):
        raise RuntimeError("Stored document filename is invalid.")
    root = _storage_root()
    path = (root / storage_filename).resolve()
    if path.parent != root:
        raise RuntimeError("Stored document path is outside private storage.")
    return path


def _validate_original_filename(filename: str | None) -> str:
    cleaned = (filename or "").strip()
    unsafe_characters = {"/", "\\", ":", "<", ">", '"', "|", "?", "*"}
    if (
        not cleaned
        or len(cleaned) > 255
        or cleaned in {".", ".."}
        or any(character in unsafe_characters for character in cleaned)
        or any(ord(character) < 32 or ord(character) == 127 for character in cleaned)
    ):
        raise HTTPException(
            status_code=HTTPStatus.UNPROCESSABLE_ENTITY,
            detail="Use a safe filename of at most 255 characters without path separators or control characters.",
        )
    return cleaned


async def _read_valid_upload(upload: UploadFile) -> tuple[str, str, bytes]:
    original_filename = _validate_original_filename(upload.filename)
    extension = Path(original_filename).suffix.lower()
    allowed = ALLOWED_FILE_TYPES.get(extension)
    if allowed is None:
        raise HTTPException(
            status_code=HTTPStatus.UNPROCESSABLE_ENTITY,
            detail="Allowed document files are PDF, PNG, JPG, JPEG, and WEBP.",
        )

    expected_content_type, content_validator = allowed
    supplied_content_type = (upload.content_type or "").lower()
    if supplied_content_type != expected_content_type:
        raise HTTPException(
            status_code=HTTPStatus.UNPROCESSABLE_ENTITY,
            detail=f"The file content type must be {expected_content_type} for this extension.",
        )

    contents = await upload.read(MAX_UPLOAD_SIZE_BYTES + 1)
    if not contents:
        raise HTTPException(
            status_code=HTTPStatus.UNPROCESSABLE_ENTITY,
            detail="The uploaded document is empty.",
        )
    if len(contents) > MAX_UPLOAD_SIZE_BYTES:
        raise HTTPException(
            status_code=HTTPStatus.REQUEST_ENTITY_TOO_LARGE,
            detail="Documents must be 10 MB or smaller.",
        )
    if not content_validator(contents):
        raise HTTPException(
            status_code=HTTPStatus.UNPROCESSABLE_ENTITY,
            detail="The file contents do not match the selected document type.",
        )
    return original_filename, expected_content_type, contents


def _store_file(contents: bytes, extension: str) -> tuple[str, Path]:
    try:
        root = _storage_root()
        root.mkdir(parents=True, exist_ok=True)
        storage_filename = f"{secrets.token_hex(24)}{extension}"
        path = _stored_file_path(storage_filename)
        with path.open("xb") as stored_file:
            stored_file.write(contents)
        return storage_filename, path
    except (OSError, RuntimeError):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Private document storage is unavailable. Try again later.",
        ) from None


def _remove_file(path: Path) -> None:
    try:
        path.unlink(missing_ok=True)
    except OSError:
        logger.exception("Could not remove a private document file.")


def _load_customer_booking(
    db: Session,
    booking_id: int,
    customer_id: int,
) -> BookingModel:
    try:
        booking = db.scalar(
            select(BookingModel)
            .where(
                BookingModel.id == booking_id,
                BookingModel.customer_id == customer_id,
            )
            .options(
                joinedload(BookingModel.customer),
                joinedload(BookingModel.equipment),
            )
        )
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The booking could not be verified. Check the database connection.",
        ) from None
    if booking is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Booking was not found for this customer.",
        )
    return booking


def _load_booking(db: Session, booking_id: int) -> BookingModel:
    try:
        booking = db.scalar(
            select(BookingModel)
            .where(BookingModel.id == booking_id)
            .options(
                joinedload(BookingModel.customer),
                joinedload(BookingModel.equipment),
            )
        )
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The booking could not be verified. Check the database connection.",
        ) from None
    if booking is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking was not found.")
    return booking


def _lock_editable_booking(db: Session, booking_id: int) -> BookingModel:
    booking = db.scalar(
        select(BookingModel)
        .where(BookingModel.id == booking_id)
        .with_for_update(of=BookingModel)
    )
    if booking is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Booking was not found.")
    if booking.booking_status == "completed":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Documents for completed bookings are read-only.",
        )
    return booking


def _lock_editable_rental_request(
    db: Session,
    rental_request_id: int,
) -> RentalRequestModel:
    rental_request = db.scalar(
        select(RentalRequestModel)
        .where(RentalRequestModel.id == rental_request_id)
        .with_for_update(of=RentalRequestModel)
    )
    if rental_request is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rental request was not found.")
    if rental_request.status not in {"approved", "quotation_sent"}:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Documents can only be uploaded to an approved rental request.",
        )
    return rental_request


def _lock_editable_document_owner(
    db: Session,
    document: DocumentModel,
) -> None:
    if document.booking_id is not None:
        _lock_editable_booking(db, document.booking_id)
    elif document.rental_request_id is not None:
        _lock_editable_rental_request(db, document.rental_request_id)
    else:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The document is not linked to an editable booking or rental request.",
        )


async def _create_document(
    *,
    booking: BookingModel | None = None,
    rental_request: RentalRequestModel | None = None,
    document_type: DocumentType,
    upload: UploadFile,
    uploader: UserModel,
    is_official: bool,
    db: Session,
) -> DocumentRead:
    if (booking is None) == (rental_request is None):
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="A document must be linked to one booking or rental request.",
        )
    original_filename, content_type, contents = await _read_valid_upload(upload)
    extension = Path(original_filename).suffix.lower()
    storage_filename, stored_path = _store_file(contents, extension)
    document = DocumentModel(
        booking=booking,
        rental_request=rental_request,
        document_type=document_type,
        original_filename=original_filename,
        storage_filename=storage_filename,
        content_type=content_type,
        file_size=len(contents),
        uploader=uploader,
        is_official=is_official,
        issued_at=datetime.now(timezone.utc) if is_official else None,
        document_status="issued" if is_official else "uploaded",
    )
    db.add(document)
    try:
        db.commit()
        db.refresh(document)
        return _document_response(document, uploader)
    except IntegrityError:
        db.rollback()
        _remove_file(stored_path)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="The document record conflicts with an existing record.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        _remove_file(stored_path)
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The document could not be saved. Check the database connection.",
        ) from None


def _get_customer_document(
    db: Session,
    document_id: int,
    customer_id: int,
) -> DocumentModel:
    try:
        document = db.scalar(
            _document_statement()
            .outerjoin(DocumentModel.booking)
            .outerjoin(DocumentModel.rental_request)
            .where(
                DocumentModel.id == document_id,
                or_(
                    BookingModel.customer_id == customer_id,
                    RentalRequestModel.customer_id == customer_id,
                ),
            )
        )
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The document could not be loaded. Check the database connection.",
        ) from None
    if document is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document was not found.",
        )
    return document


def _get_admin_document(db: Session, document_id: int) -> DocumentModel:
    try:
        document = db.scalar(
            _document_statement().where(DocumentModel.id == document_id)
        )
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The document could not be loaded. Check the database connection.",
        ) from None
    if document is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Document was not found.",
        )
    return document


def _serve_file(document: DocumentModel, disposition: str) -> FileResponse:
    try:
        path = _stored_file_path(document.storage_filename)
    except (OSError, RuntimeError):
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The private document location is not available.",
        ) from None
    try:
        file_exists = path.is_file()
    except OSError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The private document location is not available.",
        ) from None
    if not file_exists:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="The document file is unavailable.",
        )
    encoded_filename = quote(document.original_filename, safe="")
    return FileResponse(
        path,
        media_type=document.content_type,
        headers={
            "Content-Disposition": f"{disposition}; filename*=UTF-8''{encoded_filename}",
            "X-Content-Type-Options": "nosniff",
            "Content-Security-Policy": "default-src 'none'; sandbox",
            "Cache-Control": "private, no-store",
        },
    )


@router.get("/admin", response_model=list[DocumentRead])
def list_admin_documents(
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_document_admin),
) -> list[DocumentRead]:
    try:
        documents = db.scalars(
            _document_statement().order_by(
                DocumentModel.created_at.desc(),
                DocumentModel.id.desc(),
            )
        ).unique().all()
        return [_document_response(document, current_user) for document in documents]
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Documents could not be loaded. Check the database connection.",
        ) from None


@router.get("/admin/bookings/{booking_id}", response_model=list[DocumentRead])
def list_admin_booking_documents(
    booking_id: int,
    response: Response,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_document_admin),
) -> list[DocumentRead]:
    response.headers["Cache-Control"] = "private, no-store"
    _load_booking(db, booking_id)
    try:
        documents = db.scalars(
            _document_statement()
            .where(DocumentModel.booking_id == booking_id)
            .order_by(DocumentModel.created_at.desc(), DocumentModel.id.desc())
        ).unique().all()
        return [_document_response(document, current_user) for document in documents]
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Booking documents could not be loaded. Check the database connection.",
        ) from None


@router.get(
    "/admin/rental-requests/{rental_request_id}",
    response_model=list[DocumentRead],
)
def list_admin_rental_request_documents(
    rental_request_id: int,
    response: Response,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_document_admin),
) -> list[DocumentRead]:
    response.headers["Cache-Control"] = "private, no-store"
    if db.get(RentalRequestModel, rental_request_id) is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Rental request was not found.")
    try:
        documents = db.scalars(
            _document_statement()
            .where(DocumentModel.rental_request_id == rental_request_id)
            .order_by(DocumentModel.created_at.desc(), DocumentModel.id.desc())
        ).unique().all()
        return [_document_response(document, current_user) for document in documents]
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Rental request documents could not be loaded. Check the database connection.",
        ) from None


@router.post(
    "/admin",
    response_model=DocumentRead,
    status_code=status.HTTP_201_CREATED,
)
async def upload_admin_document(
    booking_id: int = Form(gt=0),
    document_type: DocumentType = Form(),
    file: UploadFile = File(),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_document_admin),
) -> DocumentRead:
    booking = _lock_editable_booking(db, booking_id)
    return await _create_document(
        booking=booking,
        document_type=document_type,
        upload=file,
        uploader=current_user,
        is_official=True,
        db=db,
    )


@router.post(
    "/admin/rental-requests/{rental_request_id}",
    response_model=DocumentRead,
    status_code=status.HTTP_201_CREATED,
)
async def upload_admin_rental_request_document(
    rental_request_id: int,
    document_type: DocumentType = Form(),
    file: UploadFile = File(),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_document_admin),
) -> DocumentRead:
    rental_request = _lock_editable_rental_request(db, rental_request_id)
    return await _create_document(
        rental_request=rental_request,
        document_type=document_type,
        upload=file,
        uploader=current_user,
        is_official=True,
        db=db,
    )


@router.get("/admin/{document_id}", response_model=DocumentRead)
def read_admin_document(
    document_id: int,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_document_admin),
) -> DocumentRead:
    try:
        return _document_response(_get_admin_document(db, document_id), current_user)
    except HTTPException:
        raise
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The document could not be loaded.",
        ) from None


@router.patch("/admin/{document_id}", response_model=DocumentRead)
def update_admin_document(
    document_id: int,
    document_update: DocumentUpdate,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_document_admin),
) -> DocumentRead:
    try:
        document = db.scalar(
            _document_statement()
            .where(DocumentModel.id == document_id)
            .with_for_update(of=DocumentModel)
        )
        if document is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Document was not found.",
            )
        _lock_editable_document_owner(db, document)

        updates = document_update.model_dump(exclude_unset=True)
        next_status = updates.get("document_status", document.document_status)
        if next_status == "issued" and not document.is_official:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Only an Admin-issued official document can have Issued status.",
            )
        for field in ("document_type", "document_status", "issued_at"):
            if field in updates:
                setattr(document, field, updates[field])
        if document.document_status == "issued" and document.issued_at is None:
            document.issued_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(document)
        return _document_response(document, current_user)
    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The document update could not be saved.",
        ) from None


@router.get("/admin/{document_id}/preview")
def preview_admin_document(
    document_id: int,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_document_admin),
) -> FileResponse:
    return _serve_file(_get_admin_document(db, document_id), "inline")


@router.get("/admin/{document_id}/download")
def download_admin_document(
    document_id: int,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_document_admin),
) -> FileResponse:
    return _serve_file(_get_admin_document(db, document_id), "attachment")


@router.delete("/admin/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_admin_document(
    document_id: int,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_document_admin),
) -> Response:
    try:
        document = _get_admin_document(db, document_id)
        _lock_editable_document_owner(db, document)
        stored_path = _stored_file_path(document.storage_filename)
        db.delete(document)
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except (OSError, RuntimeError):
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The private document location is not available.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The document could not be deleted.",
        ) from None

    try:
        stored_path.unlink(missing_ok=True)
    except OSError:
        logger.exception("Admin deleted a document record, but private file cleanup failed.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The document record was deleted, but its private file could not be removed. Contact support.",
        ) from None
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("", response_model=list[DocumentRead])
def list_customer_documents(
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_document_customer),
) -> list[DocumentRead]:
    try:
        documents = db.scalars(
            _document_statement()
            .outerjoin(DocumentModel.booking)
            .outerjoin(DocumentModel.rental_request)
            .where(or_(
                BookingModel.customer_id == current_user.id,
                RentalRequestModel.customer_id == current_user.id,
            ))
            .order_by(DocumentModel.created_at.desc(), DocumentModel.id.desc())
        ).unique().all()
        return [_document_response(document, current_user) for document in documents]
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Your documents could not be loaded. Check the database connection.",
        ) from None


@router.post("", response_model=DocumentRead, status_code=status.HTTP_201_CREATED)
async def upload_customer_document(
    booking_id: int = Form(gt=0),
    document_type: DocumentType = Form(),
    file: UploadFile = File(),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_document_customer),
) -> DocumentRead:
    if document_type not in CUSTOMER_UPLOAD_TYPES:
        raise HTTPException(
            status_code=HTTPStatus.UNPROCESSABLE_ENTITY,
            detail="Customers may upload identity, insurance, permit, or other supporting documents.",
        )
    booking = _load_customer_booking(db, booking_id, current_user.id)
    return await _create_document(
        booking=booking,
        document_type=document_type,
        upload=file,
        uploader=current_user,
        is_official=False,
        db=db,
    )


@router.get("/{document_id}", response_model=DocumentRead)
def read_customer_document(
    document_id: int,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_document_customer),
) -> DocumentRead:
    try:
        return _document_response(
            _get_customer_document(db, document_id, current_user.id),
            current_user,
        )
    except HTTPException:
        raise
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The document could not be loaded.",
        ) from None


@router.get("/{document_id}/preview")
def preview_customer_document(
    document_id: int,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_document_customer),
) -> FileResponse:
    return _serve_file(
        _get_customer_document(db, document_id, current_user.id),
        "inline",
    )


@router.get("/{document_id}/download")
def download_customer_document(
    document_id: int,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_document_customer),
) -> FileResponse:
    return _serve_file(
        _get_customer_document(db, document_id, current_user.id),
        "attachment",
    )


@router.delete("/{document_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_customer_document(
    document_id: int,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_document_customer),
) -> Response:
    try:
        document = _get_customer_document(db, document_id, current_user.id)
        if (
            document.is_official
            or document.uploader_id != current_user.id
            or document.document_status != CUSTOMER_DELETABLE_STATUS
        ):
            raise HTTPException(
                status_code=status.HTTP_403_FORBIDDEN,
                detail="Only your own uploaded documents that are still awaiting review can be deleted.",
            )
        try:
            stored_path = _stored_file_path(document.storage_filename)
        except (OSError, RuntimeError):
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="The private document location is not available.",
            ) from None
        db.delete(document)
        db.commit()
    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The document could not be deleted.",
        ) from None
    except (OSError, RuntimeError):
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Private document storage is unavailable.",
        ) from None

    try:
        stored_path.unlink(missing_ok=True)
    except OSError:
        logger.exception("Document record deleted, but private file cleanup failed.")
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The document record was deleted, but its private file could not be removed. Contact support.",
        ) from None
    return Response(status_code=status.HTTP_204_NO_CONTENT)

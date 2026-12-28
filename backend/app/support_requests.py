"""Authenticated customer support-request endpoints."""

from datetime import datetime, timezone
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.auth import get_current_user, get_db
from app.models import SupportRequest as SupportRequestModel
from app.models import User as UserModel
from app.schemas import (
    AdminSupportRequestRead,
    AdminSupportRequestUpdate,
    SupportRequestCategory,
    SupportRequestCreate,
    SupportRequestRead,
    SupportRequestStatus,
)

router = APIRouter(prefix="/support/requests", tags=["Support Requests"])
admin_router = APIRouter(
    prefix="/admin/support/requests",
    tags=["Admin Support Requests"],
)


def require_support_customer(
    current_user: UserModel = Depends(get_current_user),
) -> UserModel:
    """Keep customer support requests available only in the customer portal."""
    if current_user.role != "customer":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only customer accounts can access customer support requests.",
        )
    return current_user


@router.post(
    "",
    response_model=SupportRequestRead,
    status_code=status.HTTP_201_CREATED,
)
def create_support_request(
    request_data: SupportRequestCreate,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_support_customer),
) -> SupportRequestModel:
    """Create a request owned by the authenticated customer."""
    support_request = SupportRequestModel(
        request_number=f"SR-{uuid4().hex[:12].upper()}",
        customer_id=current_user.id,
        subject=request_data.subject,
        category=request_data.category,
        message=request_data.message,
    )
    try:
        db.add(support_request)
        db.commit()
        db.refresh(support_request)
        return support_request
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Your support request could not be saved. Please try again.",
        ) from None


@router.get("", response_model=list[SupportRequestRead])
def list_support_requests(
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_support_customer),
) -> list[SupportRequestModel]:
    """List only the authenticated customer's requests."""
    statement = (
        select(SupportRequestModel)
        .where(SupportRequestModel.customer_id == current_user.id)
        .order_by(
            SupportRequestModel.created_at.desc(),
            SupportRequestModel.id.desc(),
        )
    )
    try:
        return list(db.scalars(statement).all())
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Support requests could not be loaded. Please try again.",
        ) from None


@router.get("/{request_id}", response_model=SupportRequestRead)
def read_support_request(
    request_id: int,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_support_customer),
) -> SupportRequestModel:
    """Read one request only when it belongs to the authenticated customer."""
    statement = select(SupportRequestModel).where(
        SupportRequestModel.id == request_id,
        SupportRequestModel.customer_id == current_user.id,
    )
    try:
        support_request = db.scalar(statement)
        if support_request is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Support request was not found.",
            )
        return support_request
    except HTTPException:
        raise
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The support request could not be loaded. Please try again.",
        ) from None


def require_support_admin(
    current_user: UserModel = Depends(get_current_user),
) -> UserModel:
    """Restrict support management endpoints to authenticated administrators."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Admin accounts can manage support requests.",
        )
    return current_user


def _admin_request_query():
    return select(
        SupportRequestModel,
        UserModel.full_name,
        UserModel.email,
    ).join(UserModel, SupportRequestModel.customer_id == UserModel.id)


def _admin_request_response(
    support_request: SupportRequestModel,
    customer_name: str,
    customer_email: str,
) -> dict[str, object]:
    return {
        "id": support_request.id,
        "request_number": support_request.request_number,
        "customer_id": support_request.customer_id,
        "customer_name": customer_name,
        "customer_email": customer_email,
        "subject": support_request.subject,
        "category": support_request.category,
        "message": support_request.message,
        "status": support_request.status,
        "admin_response": support_request.admin_response,
        "created_at": support_request.created_at,
        "updated_at": support_request.updated_at,
    }


@admin_router.get("", response_model=list[AdminSupportRequestRead])
def list_admin_support_requests(
    request_status: SupportRequestStatus | None = Query(default=None, alias="status"),
    category: SupportRequestCategory | None = None,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_support_admin),
) -> list[dict[str, object]]:
    """List all support requests with customer identity and optional filters."""
    del current_user
    statement = _admin_request_query()
    if request_status is not None:
        statement = statement.where(SupportRequestModel.status == request_status)
    if category is not None:
        statement = statement.where(SupportRequestModel.category == category)
    statement = statement.order_by(
        SupportRequestModel.created_at.desc(),
        SupportRequestModel.id.desc(),
    )
    try:
        return [
            _admin_request_response(request, customer_name, customer_email)
            for request, customer_name, customer_email in db.execute(statement).all()
        ]
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Support requests could not be loaded. Please try again.",
        ) from None


@admin_router.get("/{request_id}", response_model=AdminSupportRequestRead)
def read_admin_support_request(
    request_id: int,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_support_admin),
) -> dict[str, object]:
    """Return one support request and its customer details to an Admin."""
    del current_user
    statement = _admin_request_query().where(SupportRequestModel.id == request_id)
    try:
        row = db.execute(statement).first()
        if row is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Support request was not found.",
            )
        request, customer_name, customer_email = row
        return _admin_request_response(request, customer_name, customer_email)
    except HTTPException:
        raise
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The support request could not be loaded. Please try again.",
        ) from None


@admin_router.patch("/{request_id}", response_model=AdminSupportRequestRead)
def update_admin_support_request(
    request_id: int,
    request_update: AdminSupportRequestUpdate,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_support_admin),
) -> dict[str, object]:
    """Update only the support status and response, preserving ownership metadata."""
    del current_user
    try:
        support_request = db.get(SupportRequestModel, request_id)
        if support_request is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Support request was not found.",
            )

        if "status" in request_update.model_fields_set:
            support_request.status = request_update.status
        if "admin_response" in request_update.model_fields_set:
            support_request.admin_response = request_update.admin_response
        support_request.updated_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(support_request)

        row = db.execute(
            _admin_request_query().where(SupportRequestModel.id == request_id)
        ).one()
        request, customer_name, customer_email = row
        return _admin_request_response(request, customer_name, customer_email)
    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The support request could not be updated. Please try again.",
        ) from None

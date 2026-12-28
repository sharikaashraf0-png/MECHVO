"""Authenticated customer notification endpoints."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.auth import get_current_user, get_db
from app.models import Notification as NotificationModel
from app.models import User as UserModel
from app.schemas import NotificationRead

router = APIRouter(prefix="/notifications", tags=["Notifications"])


def require_notification_customer(
    current_user: UserModel = Depends(get_current_user),
) -> UserModel:
    """Keep the notification feed and read-state endpoint customer-only."""
    if current_user.role != "customer":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only customer accounts can access customer notifications.",
        )
    return current_user


@router.get("", response_model=list[NotificationRead])
def list_notifications(
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_notification_customer),
) -> list[NotificationModel]:
    """List only the authenticated customer's notifications."""
    statement = (
        select(NotificationModel)
        .where(NotificationModel.customer_id == current_user.id)
        .order_by(NotificationModel.created_at.desc(), NotificationModel.id.desc())
    )
    try:
        return list(db.scalars(statement).all())
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Notifications could not be loaded. Check the database connection.",
        ) from None


@router.patch("/{notification_id}/read", response_model=NotificationRead)
def mark_notification_read(
    notification_id: int,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_notification_customer),
) -> NotificationModel:
    """Mark one of the authenticated customer's notifications as read."""
    statement = (
        select(NotificationModel)
        .where(
            NotificationModel.id == notification_id,
            NotificationModel.customer_id == current_user.id,
        )
        .with_for_update()
    )
    try:
        notification = db.scalar(statement)
        if notification is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Notification was not found.",
            )
        if not notification.is_read:
            notification.is_read = True
            db.commit()
            db.refresh(notification)
        return notification
    except HTTPException:
        raise
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Notification read state could not be saved.",
        ) from None

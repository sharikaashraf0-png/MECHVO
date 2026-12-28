"""Authenticated administrator notification endpoints."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.auth import get_current_user, get_db
from app.admin_notification_sync import sync_admin_notifications
from app.models import AdminNotification as AdminNotificationModel
from app.models import User as UserModel
from app.schemas import AdminNotificationRead

router = APIRouter(prefix="/admin/notifications", tags=["Admin Notifications"])


def require_admin(
    current_user: UserModel = Depends(get_current_user),
) -> UserModel:
    """Restrict Admin notification endpoints to Admin accounts."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Admin accounts can access Admin notifications.",
        )
    return current_user


@router.get("", response_model=list[AdminNotificationRead])
def list_admin_notifications(
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_admin),
) -> list[AdminNotificationModel]:
    """List only the authenticated Admin's notifications."""
    statement = (
        select(AdminNotificationModel)
        .where(AdminNotificationModel.admin_id == current_user.id)
        .order_by(
            AdminNotificationModel.created_at.desc(),
            AdminNotificationModel.id.desc(),
        )
    )
    try:
        sync_admin_notifications(db, current_user.id)
        db.commit()
        return list(db.scalars(statement).all())
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Admin notifications could not be loaded.",
        ) from None


@router.patch("/{notification_id}/read", response_model=AdminNotificationRead)
def mark_admin_notification_read(
    notification_id: int,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_admin),
) -> AdminNotificationModel:
    """Mark one of the authenticated Admin's notifications as read."""
    statement = (
        select(AdminNotificationModel)
        .where(
            AdminNotificationModel.id == notification_id,
            AdminNotificationModel.admin_id == current_user.id,
        )
        .with_for_update()
    )
    try:
        notification = db.scalar(statement)
        if notification is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Admin notification was not found.",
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
            detail="Admin notification read state could not be saved.",
        ) from None

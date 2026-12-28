"""Admin-only customer account directory."""

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.auth import get_current_user, get_db
from app.models import User as UserModel
from app.schemas import AdminCustomerRead

router = APIRouter(prefix="/admin/customers", tags=["Admin Customers"])


def require_customer_directory_admin(
    current_user: UserModel = Depends(get_current_user),
) -> UserModel:
    """Restrict the customer directory to authenticated Admin accounts."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Admin accounts can view customer accounts.",
        )
    return current_user


@router.get("", response_model=list[AdminCustomerRead])
def list_admin_customers(
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_customer_directory_admin),
) -> list[UserModel]:
    """Return safe fields for registered customers, excluding Admin accounts."""
    del current_user
    statement = (
        select(UserModel)
        .where(UserModel.role == "customer")
        .order_by(UserModel.created_at.desc(), UserModel.id.desc())
    )
    try:
        return list(db.scalars(statement).all())
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Customer accounts could not be loaded. Check the database connection.",
        ) from None

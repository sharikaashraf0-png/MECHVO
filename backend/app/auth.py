"""Registration, login, and current-user endpoints for MECHVO."""

import os
from datetime import datetime, timedelta, timezone
from typing import Generator

import jwt
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jwt.exceptions import InvalidTokenError
from pwdlib import PasswordHash
from pwdlib.exceptions import UnknownHashError
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.database import SessionLocal
from app.models import User as UserModel
from app.password_reset import (
    PasswordResetConfigurationError,
    PasswordResetDeliveryError,
    get_password_reset_subject,
    password_reset_is_configured,
    send_password_reset_email,
    verify_password_reset_token,
)
from app.schemas import (
    AdminProfileUpdate,
    AdminPasswordChange,
    AccessTokenResponse,
    CustomerProfileRead,
    CustomerProfileUpdate,
    PasswordResetConfirmation,
    PasswordResetRequest,
    UserLogin,
    UserPublic,
    UserRegister,
    UserRegistrationDetails,
)

router = APIRouter(prefix="/auth", tags=["Authentication"])

# pwdlib's recommended hasher uses Argon2id when the Argon2 extra is installed.
password_hasher = PasswordHash.recommended()

# HS256 is a signed-token algorithm. The signing key comes only from the
# SECRET_KEY environment variable and is never included in API responses.
JWT_ALGORITHM = "HS256"
ACCESS_TOKEN_MINUTES = 30
bearer_scheme = HTTPBearer(auto_error=False)


def get_db() -> Generator[Session, None, None]:
    """Open one database session for a request and always close it afterward."""
    if SessionLocal is None:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Database is not configured. Check the backend environment settings.",
        )

    session = SessionLocal()
    try:
        yield session
    finally:
        session.close()


def get_secret_key() -> str:
    """Read and validate the private JWT signing key without providing a fallback."""
    secret_key = os.getenv("SECRET_KEY")
    if not secret_key or len(secret_key) < 32:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Authentication is not configured. Set SECRET_KEY to a random value of at least 32 characters.",
        )
    return secret_key


def create_access_token(user: UserModel) -> str:
    """Create a signed JWT containing the user's ID, role, and expiry time."""
    now = datetime.now(timezone.utc)
    claims = {
        "sub": str(user.id),
        "role": user.role,
        "iat": now,
        "exp": now + timedelta(minutes=ACCESS_TOKEN_MINUTES),
    }
    return jwt.encode(claims, get_secret_key(), algorithm=JWT_ALGORITHM)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> UserModel:
    """Verify the bearer token and load a matching active customer or admin."""
    unauthorized = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired access token.",
        headers={"WWW-Authenticate": "Bearer"},
    )
    if credentials is None or credentials.scheme.lower() != "bearer":
        raise unauthorized

    secret_key = get_secret_key()
    try:
        claims = jwt.decode(
            credentials.credentials,
            secret_key,
            algorithms=[JWT_ALGORITHM],
            options={"require": ["sub", "role", "exp"]},
        )
        user_id = int(claims["sub"])
        token_role = claims["role"]
    except (InvalidTokenError, KeyError, TypeError, ValueError):
        raise unauthorized from None

    user = db.get(UserModel, user_id)
    if (
        user is None
        or not user.is_active
        or user.role not in {"admin", "customer"}
        or token_role != user.role
    ):
        raise unauthorized
    return user


def _create_user_account(
    user_data: UserRegistrationDetails,
    role: str,
    db: Session,
) -> UserModel:
    existing_user = db.scalar(
        select(UserModel).where(UserModel.email == str(user_data.email))
    )
    if existing_user is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        )

    new_user = UserModel(
        full_name=user_data.full_name,
        email=str(user_data.email),
        hashed_password=password_hasher.hash(user_data.password.get_secret_value()),
        phone=user_data.phone,
        role=role,
    )
    db.add(new_user)
    try:
        db.commit()
        db.refresh(new_user)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="An account with this email already exists.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="The account could not be saved. Check the database connection.",
        ) from None

    return new_user


@router.post(
    "/register",
    response_model=UserPublic,
    status_code=status.HTTP_201_CREATED,
)
def register_user(
    user_data: UserRegister,
    db: Session = Depends(get_db),
) -> UserModel:
    """Validate, hash, and save a new customer account."""
    return _create_user_account(user_data, "customer", db)


@router.post("/login", response_model=AccessTokenResponse)
def login_user(
    login_data: UserLogin,
    db: Session = Depends(get_db),
) -> AccessTokenResponse:
    """Check the submitted password and return a short-lived access token."""
    user = db.scalar(select(UserModel).where(UserModel.email == str(login_data.email)))

    # Use the same error for a missing account and a wrong password.
    invalid_credentials = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Incorrect email or password.",
        headers={"WWW-Authenticate": "Bearer"},
    )
    password_is_valid = False
    if user is not None:
        try:
            password_is_valid = password_hasher.verify(
                login_data.password.get_secret_value(), user.hashed_password
            )
        except UnknownHashError:
            # An invalid stored hash must not turn a bad login into a server error.
            password_is_valid = False

    if user is None or not password_is_valid or user.role not in {"admin", "customer"}:
        raise invalid_credentials
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="This account is inactive.",
        )

    return AccessTokenResponse(access_token=create_access_token(user))


@router.post("/password-reset/request", status_code=status.HTTP_202_ACCEPTED)
def request_password_reset(
    reset_request: PasswordResetRequest,
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Send a reset link when configured, without disclosing account existence."""
    if not password_reset_is_configured():
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail=(
                "Password reset email is not configured. Set SMTP_HOST, SMTP_PORT, "
                "SMTP_FROM_EMAIL, and FRONTEND_BASE_URL on the backend."
            ),
        )
    secret_key = get_secret_key()
    user = db.scalar(select(UserModel).where(UserModel.email == str(reset_request.email)))
    if user is not None and user.is_active:
        try:
            send_password_reset_email(user, secret_key)
        except PasswordResetConfigurationError:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail=(
                    "Password reset email is not configured. Check SMTP_HOST, "
                    "SMTP_PORT, SMTP_FROM_EMAIL, and FRONTEND_BASE_URL."
                ),
            ) from None
        except PasswordResetDeliveryError:
            raise HTTPException(
                status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
                detail="The password reset email could not be sent. Please try again later.",
            ) from None
    return {
        "message": "If an account exists for that email, a password reset link will be sent."
    }


@router.post("/password-reset/confirm")
def confirm_password_reset(
    reset: PasswordResetConfirmation,
    db: Session = Depends(get_db),
) -> dict[str, str]:
    """Change an account password using an active, password-bound reset token."""
    token = reset.token.get_secret_value()
    secret_key = get_secret_key()
    user_id = get_password_reset_subject(token, secret_key)
    user = db.get(UserModel, user_id) if user_id is not None else None
    if user is None or not verify_password_reset_token(token, user, secret_key):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="This reset link is invalid or expired. Request a new link.",
        )

    user.hashed_password = password_hasher.hash(reset.password.get_secret_value())
    try:
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Your password could not be changed. Please try again.",
        ) from None
    return {"message": "Your password has been changed. You can now sign in."}


@router.get("/me", response_model=UserPublic)
def read_current_user(
    current_user: UserModel = Depends(get_current_user),
) -> UserModel:
    """Return the signed-in user's public details, without password data."""
    return current_user


def require_customer_profile(
    current_user: UserModel = Depends(get_current_user),
) -> UserModel:
    """Restrict profile endpoints to the customer portal."""
    if current_user.role != "customer":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only customer accounts can access customer profiles.",
        )
    return current_user


@router.get("/profile", response_model=CustomerProfileRead)
def read_customer_profile(
    current_user: UserModel = Depends(require_customer_profile),
) -> UserModel:
    """Return profile fields for the authenticated customer only."""
    return current_user


@router.put("/profile", response_model=CustomerProfileRead)
def update_customer_profile(
    profile_update: CustomerProfileUpdate,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_customer_profile),
) -> UserModel:
    """Validate and save profile fields without accepting a target user ID."""
    normalized_email = str(profile_update.email).lower()
    try:
        existing_user_id = db.scalar(
            select(UserModel.id).where(
                func.lower(UserModel.email) == normalized_email,
                UserModel.id != current_user.id,
            )
        )
        if existing_user_id is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="That email address is already associated with another account.",
            )

        current_user.full_name = profile_update.full_name
        current_user.email = normalized_email
        current_user.phone = profile_update.phone
        current_user.company_name = profile_update.company_name
        current_user.delivery_address = profile_update.delivery_address
        db.commit()
        db.refresh(current_user)
        return current_user
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="That email address is already associated with another account.",
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Your profile could not be saved. Check the database connection.",
        ) from None


def require_admin_profile(
    current_user: UserModel = Depends(get_current_user),
) -> UserModel:
    if current_user.role != "admin" or not current_user.is_active:
        raise HTTPException(
            status_code=403,
            detail="Administrator access is required.",
        )
    return current_user


@router.get("/admin/profile", response_model=UserPublic)
def read_admin_profile(
    current_user: UserModel = Depends(require_admin_profile),
) -> UserModel:
    return current_user


@router.put("/admin/profile", response_model=UserPublic)
def update_admin_profile(
    profile: AdminProfileUpdate,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_admin_profile),
) -> UserModel:
    try:
        current_user.full_name = profile.full_name
        current_user.phone = profile.phone
        db.commit()
        db.refresh(current_user)
        return current_user
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=503,
            detail="Profile could not be saved. Please try again.",
        ) from None


@router.post("/admin/change-password")
def change_admin_password(
    payload: AdminPasswordChange,
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_admin_profile),
) -> dict[str, str]:
    try:
        user = db.scalar(
            select(UserModel)
            .where(UserModel.id == current_user.id)
            .with_for_update()
            .execution_options(populate_existing=True)
        )

        if user is None or user.role != "admin" or not user.is_active:
            raise HTTPException(
                status_code=403,
                detail="Administrator access is required.",
            )

        try:
            valid = password_hasher.verify(
                payload.current_password.get_secret_value(),
                user.hashed_password,
            )
        except UnknownHashError:
            valid = False

        if not valid:
            raise HTTPException(
                status_code=400,
                detail="Current password is incorrect.",
            )

        user.hashed_password = password_hasher.hash(
            payload.new_password.get_secret_value()
        )

        db.commit()

        return {
            "message": "Password changed successfully. Sign in again."
        }

    except HTTPException:
        db.rollback()
        raise
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=503,
            detail="Password could not be changed. Please try again.",
        ) from None

"""Password reset email delivery and short-lived, password-bound tokens."""

import hashlib
import hmac
import os
import smtplib
import ssl
from datetime import datetime, timedelta, timezone
from email.message import EmailMessage
from urllib.parse import quote

import jwt
from jwt.exceptions import InvalidTokenError

from app.models import User as UserModel

RESET_TOKEN_MINUTES = 30


class PasswordResetConfigurationError(Exception):
    """Raised when reset email delivery has not been configured."""


class PasswordResetDeliveryError(Exception):
    """Raised when the configured email service cannot send a reset message."""


def _email_settings() -> dict[str, str | int | bool]:
    required = {
        "SMTP_HOST": os.getenv("SMTP_HOST", "").strip(),
        "SMTP_PORT": os.getenv("SMTP_PORT", "").strip(),
        "SMTP_FROM_EMAIL": os.getenv("SMTP_FROM_EMAIL", "").strip(),
        "FRONTEND_BASE_URL": os.getenv("FRONTEND_BASE_URL", "").strip().rstrip("/"),
    }
    if any(not value for value in required.values()):
        raise PasswordResetConfigurationError

    try:
        port = int(required["SMTP_PORT"])
    except ValueError:
        raise PasswordResetConfigurationError from None
    if not 1 <= port <= 65535:
        raise PasswordResetConfigurationError

    username = os.getenv("SMTP_USERNAME", "").strip()
    password = os.getenv("SMTP_PASSWORD", "")
    if bool(username) != bool(password):
        raise PasswordResetConfigurationError

    use_ssl = os.getenv("SMTP_USE_SSL", "false").strip().lower() == "true"
    use_starttls = os.getenv("SMTP_USE_STARTTLS", "true").strip().lower() == "true"
    if use_ssl and use_starttls:
        use_starttls = False

    return {
        "host": required["SMTP_HOST"],
        "port": port,
        "from_email": required["SMTP_FROM_EMAIL"],
        "frontend_base_url": required["FRONTEND_BASE_URL"],
        "username": username,
        "password": password,
        "use_ssl": use_ssl,
        "use_starttls": use_starttls,
    }


def password_reset_is_configured() -> bool:
    """Return whether all required reset email settings are present and valid."""
    try:
        _email_settings()
    except PasswordResetConfigurationError:
        return False
    return True


def _password_fingerprint(password_hash: str, secret_key: str) -> str:
    return hmac.new(
        secret_key.encode("utf-8"),
        password_hash.encode("utf-8"),
        hashlib.sha256,
    ).hexdigest()


def create_password_reset_token(user: UserModel, secret_key: str) -> str:
    """Create a signed, expiring token invalidated by the next password change."""
    return jwt.encode(
        {
            "sub": str(user.id),
            "purpose": "password_reset",
            "password_version": _password_fingerprint(user.hashed_password, secret_key),
            "exp": datetime.now(timezone.utc)
            + timedelta(minutes=RESET_TOKEN_MINUTES),
        },
        secret_key,
        algorithm="HS256",
    )


def get_password_reset_subject(token: str, secret_key: str) -> int | None:
    """Return the signed token's user ID only when purpose and expiry are valid."""
    try:
        claims = jwt.decode(
            token,
            secret_key,
            algorithms=["HS256"],
            options={"require": ["sub", "purpose", "password_version", "exp"]},
        )
        subject = int(claims["sub"])
    except (InvalidTokenError, KeyError, TypeError, ValueError):
        return None
    if claims.get("purpose") != "password_reset" or subject < 1:
        return None
    return subject


def verify_password_reset_token(token: str, user: UserModel, secret_key: str) -> bool:
    """Validate token purpose, expiry, identity, and current password version."""
    try:
        claims = jwt.decode(
            token,
            secret_key,
            algorithms=["HS256"],
            options={"require": ["sub", "purpose", "password_version", "exp"]},
        )
    except InvalidTokenError:
        return False

    expected_fingerprint = _password_fingerprint(user.hashed_password, secret_key)
    return (
        claims.get("purpose") == "password_reset"
        and claims.get("sub") == str(user.id)
        and isinstance(claims.get("password_version"), str)
        and hmac.compare_digest(claims["password_version"], expected_fingerprint)
    )


def send_password_reset_email(user: UserModel, secret_key: str) -> None:
    """Send the reset link without logging email contents or token values."""
    settings = _email_settings()
    token = create_password_reset_token(user, secret_key)
    reset_url = (
        f"{settings['frontend_base_url']}/reset-password#token={quote(token)}"
    )
    message = EmailMessage()
    message["Subject"] = "Reset your MECHVO password"
    message["From"] = str(settings["from_email"])
    message["To"] = user.email
    message.set_content(
        "We received a request to reset your MECHVO password. "
        f"Use this link within {RESET_TOKEN_MINUTES} minutes:\n\n"
        f"{reset_url}\n\n"
        "If you did not request this, you can ignore this email."
    )

    try:
        smtp_class = smtplib.SMTP_SSL if settings["use_ssl"] else smtplib.SMTP
        smtp_options = {"timeout": 10}
        if settings["use_ssl"]:
            smtp_options["context"] = ssl.create_default_context()
        with smtp_class(
            str(settings["host"]), int(settings["port"]), **smtp_options
        ) as server:
            if settings["use_starttls"]:
                server.starttls(context=ssl.create_default_context())
            if settings["username"]:
                server.login(str(settings["username"]), str(settings["password"]))
            server.send_message(message)
    except (OSError, smtplib.SMTPException, ValueError):
        # Do not include provider exceptions: they can contain addresses or secrets.
        raise PasswordResetDeliveryError from None

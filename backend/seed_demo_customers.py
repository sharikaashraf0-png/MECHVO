"""Seed five fictional MECHVO customer accounts without changing existing users.

Run from the backend directory after setting DEMO_CUSTOMER_PASSWORD:
    .\.venv\Scripts\python.exe .\seed_demo_customers.py
"""

import os
import sys

from pydantic import ValidationError
from sqlalchemy import func, select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.auth import password_hasher
from app.database import SessionLocal, engine
from app.models import User
from app.schemas import UserRegistrationDetails

DEMO_CUSTOMERS = (
    ("Avery Stone", "avery.stone.demo@example.com", "+1-202-555-0101"),
    ("Morgan Ellis", "morgan.ellis.demo@example.com", "+1-202-555-0102"),
    ("Riley Navarro", "riley.navarro.demo@example.com", "+1-202-555-0103"),
    ("Casey Bennett", "casey.bennett.demo@example.com", "+1-202-555-0104"),
    ("Jordan Quinn", "jordan.quinn.demo@example.com", "+1-202-555-0105"),
)

SEED_LOCK_ID = 0x4D45434843555354


def seed_demo_customers(
    session: Session,
    temporary_password: str,
) -> tuple[list[tuple[str, str]], list[tuple[str, str]]]:
    """Insert only missing demo emails and return created and skipped identities."""
    if session.get_bind().dialect.name == "postgresql":
        session.execute(
            text("SELECT pg_advisory_xact_lock(:lock_id)"),
            {"lock_id": SEED_LOCK_ID},
        )

    email_keys = [email.casefold() for _, email, _ in DEMO_CUSTOMERS]
    existing_emails = {
        email.casefold()
        for email in session.scalars(
            select(User.email).where(func.lower(User.email).in_(email_keys))
        ).all()
    }

    created: list[tuple[str, str]] = []
    skipped: list[tuple[str, str]] = []
    for full_name, email, phone in DEMO_CUSTOMERS:
        identity = (full_name, email)
        if email.casefold() in existing_emails:
            skipped.append(identity)
            continue

        account = UserRegistrationDetails(
            full_name=full_name,
            email=email,
            phone=phone,
            password=temporary_password,
        )
        session.add(
            User(
                full_name=account.full_name,
                email=str(account.email),
                hashed_password=password_hasher.hash(
                    account.password.get_secret_value()
                ),
                phone=account.phone,
                role="customer",
                is_active=True,
            )
        )
        created.append(identity)

    session.flush()
    return created, skipped


def main() -> int:
    """Run the seed in one transaction and never print the temporary password."""
    if engine is None or SessionLocal is None:
        print("Database setup is missing; configure DATABASE_URL.", file=sys.stderr)
        return 1

    temporary_password = os.environ.get("DEMO_CUSTOMER_PASSWORD")
    if temporary_password is None or not temporary_password.strip():
        print("DEMO_CUSTOMER_PASSWORD must be set to a non-empty value.", file=sys.stderr)
        return 1

    try:
        # Validate the shared password using the same account schema as registration.
        UserRegistrationDetails(
            full_name=DEMO_CUSTOMERS[0][0],
            email=DEMO_CUSTOMERS[0][1],
            phone=DEMO_CUSTOMERS[0][2],
            password=temporary_password,
        )
    except ValidationError:
        print(
            "DEMO_CUSTOMER_PASSWORD must meet the existing registration requirements.",
            file=sys.stderr,
        )
        return 1

    try:
        with SessionLocal() as session:
            with session.begin():
                created, skipped = seed_demo_customers(session, temporary_password)
    except SQLAlchemyError:
        print("Seed failed; the transaction was rolled back.", file=sys.stderr)
        return 1
    finally:
        engine.dispose()

    for full_name, email in created:
        print(f"Created: {full_name} <{email}>")
    for full_name, email in skipped:
        print(f"Skipped: {full_name} <{email}>")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

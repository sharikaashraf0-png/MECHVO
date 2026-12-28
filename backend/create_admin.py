"""Interactively create the first MECHVO admin account.

Run from the backend directory with ``python create_admin.py`` after creating
the database tables. The password is read with terminal echo disabled.
"""

import sys
from getpass import getpass

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session

from app.auth import password_hasher
from app.database import SessionLocal, engine
from app.models import User as UserModel
from app.schemas import UserRegistrationDetails


def create_initial_admin(
    db: Session,
    account_data: UserRegistrationDetails,
) -> UserModel:
    """Create one admin account and refuse to bootstrap a second one."""
    existing_admin = db.scalar(
        select(UserModel.id).where(UserModel.role == "admin").limit(1)
    )
    if existing_admin is not None:
        raise RuntimeError(
            "An admin account already exists; initial setup is already complete."
        )

    admin = UserModel(
        full_name=account_data.full_name,
        email=str(account_data.email),
        hashed_password=password_hasher.hash(
            account_data.password.get_secret_value()
        ),
        phone=account_data.phone,
        role="admin",
    )
    db.add(admin)
    try:
        db.commit()
        db.refresh(admin)
    except IntegrityError:
        db.rollback()
        raise RuntimeError(
            "An account with this email already exists."
        ) from None
    except SQLAlchemyError:
        db.rollback()
        raise RuntimeError(
            "The admin account could not be saved. Check the database connection."
        ) from None
    return admin


def main() -> None:
    if SessionLocal is None or engine is None:
        print(
            "Database setup is missing. Check that DATABASE_URL is set in backend/.env.",
            file=sys.stderr,
        )
        raise SystemExit(1)

    try:
        password = getpass("Admin password (minimum 8 characters): ")
        confirmation = getpass("Confirm admin password: ")
        if password != confirmation:
            raise ValueError("The passwords do not match.")

        account_data = UserRegistrationDetails(
            full_name=input("Admin full name: "),
            email=input("Admin email: "),
            phone=input("Admin phone (optional): ") or None,
            password=password,
        )
        with SessionLocal() as db:
            admin = create_initial_admin(db, account_data)
    except (ValidationError, ValueError, RuntimeError) as error:
        print(f"Admin setup failed: {error}", file=sys.stderr)
        raise SystemExit(1) from None
    finally:
        engine.dispose()

    print(f"Created the initial admin account for {admin.email}.")


if __name__ == "__main__":
    main()

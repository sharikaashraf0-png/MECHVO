r"""Seed missing approved equipment catalogue types without altering existing data.

Run manually from the backend directory after applying the catalogue table
migration:
    .\.venv\Scripts\python.exe .\seed_catalogue.py

This script only reads and inserts rows in ``equipment_catalogue``. It never
creates the table or accesses physical equipment, bookings, customers, or
maintenance records.
"""

import sys

from sqlalchemy import inspect, select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.database import SessionLocal, engine
from app.equipment_catalogue_constants import (
    APPROVED_EQUIPMENT_NAMES,
    CANONICAL_EQUIPMENT_CATEGORIES,
)
from app.models import EquipmentCatalogue

# The approved name tuple is grouped in canonical category order. These group
# sizes preserve the frontend catalogue's name-to-category assignments without
# duplicating its names or category strings here.
_NAME_COUNTS_BY_CATEGORY = (16, 10, 6, 10, 11, 14, 9, 9)
_EQUIPMENT_SIZES_BY_CATEGORY = (
    ("Small",) * 16,
    ("Medium",) * 10,
    ("Large",) * 6,
    ("Large",) * 5 + ("Medium",) * 4 + ("Large",),
    ("Large",) * 5 + ("Medium",) * 3 + ("Small", "Medium", "Large"),
    ("Large",) * 3 + ("Medium",) * 7 + ("Large",) * 3 + ("Medium",),
    ("Medium",) * 4 + ("Small",) * 2 + ("Medium",) * 3,
    ("Large",) * 3 + ("Medium",) * 4 + ("Large",) * 2,
)
_SEED_LOCK_ID = 0x4D454348434154


class CatalogueTableMissingError(RuntimeError):
    """Raised when the catalogue table has not been created by a migration."""


def _approved_catalogue_entries() -> tuple[tuple[str, str, str], ...]:
    """Pair approved names with categories and sizes in their established order."""
    if len(CANONICAL_EQUIPMENT_CATEGORIES) != len(_NAME_COUNTS_BY_CATEGORY):
        raise RuntimeError("Catalogue category grouping does not match the approved categories.")
    if len(_EQUIPMENT_SIZES_BY_CATEGORY) != len(_NAME_COUNTS_BY_CATEGORY):
        raise RuntimeError("Catalogue size grouping does not match the approved categories.")
    if sum(_NAME_COUNTS_BY_CATEGORY) != len(APPROVED_EQUIPMENT_NAMES):
        raise RuntimeError("Catalogue category grouping does not cover all approved names.")
    if any(
        len(sizes) != count
        for count, sizes in zip(_NAME_COUNTS_BY_CATEGORY, _EQUIPMENT_SIZES_BY_CATEGORY)
    ):
        raise RuntimeError("Catalogue size grouping does not cover its approved names.")

    entries: list[tuple[str, str, str]] = []
    start = 0
    for category, count, sizes in zip(
        CANONICAL_EQUIPMENT_CATEGORIES,
        _NAME_COUNTS_BY_CATEGORY,
        _EQUIPMENT_SIZES_BY_CATEGORY,
    ):
        entries.extend(
            (name, category, size)
            for name, size in zip(
                APPROVED_EQUIPMENT_NAMES[start : start + count], sizes
            )
        )
        start += count
    return tuple(entries)


def seed_catalogue(session: Session) -> tuple[int, int]:
    """Insert missing approved catalogue entries and return inserted/existing counts."""
    connection = session.connection()
    if not inspect(connection).has_table(EquipmentCatalogue.__tablename__):
        raise CatalogueTableMissingError(
            "The equipment_catalogue table does not exist. Apply its migration before seeding; "
            "this script will not create it."
        )

    # Serialize concurrent runs of this script on PostgreSQL. The transaction
    # scoped advisory lock does not modify application tables or records.
    if connection.dialect.name == "postgresql":
        session.execute(
            text("SELECT pg_advisory_xact_lock(:lock_id)"),
            {"lock_id": _SEED_LOCK_ID},
        )

    entries = _approved_catalogue_entries()
    existing_names = {
        name.strip().casefold()
        for name in session.scalars(select(EquipmentCatalogue.name)).all()
    }
    existing_count = sum(
        name.casefold() in existing_names for name, _category, _size in entries
    )
    missing_entries = [
        (name, category, size)
        for name, category, size in entries
        if name.casefold() not in existing_names
    ]

    session.add_all(
        EquipmentCatalogue(name=name, category=category, equipment_size=size)
        for name, category, size in missing_entries
    )
    session.flush()
    return len(missing_entries), existing_count


def main() -> int:
    """Run the catalogue seed in one transaction and report its outcome."""
    if engine is None or SessionLocal is None:
        print(
            "Database setup is missing. Configure DATABASE_URL in backend/.env.",
            file=sys.stderr,
        )
        return 1

    try:
        with SessionLocal() as session:
            with session.begin():
                inserted_count, existing_count = seed_catalogue(session)
    except CatalogueTableMissingError as error:
        print(f"Seed stopped: {error}", file=sys.stderr)
        return 1
    except SQLAlchemyError as error:
        print(
            "Catalogue seed failed; the transaction was rolled back. "
            f"Database error: {type(error).__name__}.",
            file=sys.stderr,
        )
        return 1
    except Exception as error:
        print(
            "Catalogue seed failed; the transaction was rolled back. "
            f"Error: {type(error).__name__}.",
            file=sys.stderr,
        )
        return 1
    finally:
        engine.dispose()

    print("Equipment catalogue seed completed.")
    print(f"Inserted: {inserted_count}")
    print(f"Already existing: {existing_count}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

"""Safely create listing rows for the approved catalogue types.

Run manually only after migration 013 and only after reviewing the database
backup. This script never creates or edits physical equipment, bookings, or
catalogue rows.
"""

from collections import Counter

from sqlalchemy import inspect, select, text
from sqlalchemy.exc import SQLAlchemyError

from app.database import SessionLocal, engine
from app.equipment_catalogue_constants import (
    APPROVED_EQUIPMENT_NAMES,
    CANONICAL_EQUIPMENT_CATEGORIES,
    normalize_approved_equipment_category,
)
from app.models import (
    Equipment,
    EquipmentCatalogue,
    RentalListing,
    RentalListingEquipment,
)
from seed_catalogue import _approved_catalogue_entries

_SEED_LOCK_ID = 0x4D454348524C53


def seed_rental_listings() -> tuple[int, int, int]:
    if engine is None or SessionLocal is None:
        raise RuntimeError("DATABASE_URL is not configured; no listings were changed.")
    inspector = inspect(engine)
    required = {"equipment_catalogue", "rental_listings"}
    missing = required.difference(inspector.get_table_names())
    if missing:
        raise RuntimeError(
            "Required table(s) are missing: " + ", ".join(sorted(missing))
            + ". Apply the reviewed schema migration first; no listings were changed."
        )

    session = SessionLocal()
    try:
        with session.begin():
            if session.bind is not None and session.bind.dialect.name == "postgresql":
                session.execute(
                    text("SELECT pg_advisory_xact_lock(:lock_id)"),
                    {"lock_id": _SEED_LOCK_ID},
                )
            catalogue = session.scalars(
                select(EquipmentCatalogue).where(
                    EquipmentCatalogue.name.in_(APPROVED_EQUIPMENT_NAMES),
                    EquipmentCatalogue.is_active.is_(True),
                )
            ).all()
            by_name = {entry.name: entry for entry in catalogue}
            missing_names = set(APPROVED_EQUIPMENT_NAMES).difference(by_name)
            if missing_names or len(by_name) != len(APPROVED_EQUIPMENT_NAMES):
                raise RuntimeError(
                    "The active catalogue does not contain exactly the 85 approved names; "
                    "no rental listings were changed."
                )
            approved_details = {
                name: (category, size)
                for name, category, size in _approved_catalogue_entries()
            }
            mismatches = [
                entry.name
                for entry in catalogue
                if (entry.category, entry.equipment_size) != approved_details.get(entry.name)
            ]
            if mismatches:
                raise RuntimeError(
                    "The active catalogue has category or size mismatches for approved names; "
                    "no rental listings were changed."
                )
            if set(entry.category for entry in catalogue) != set(CANONICAL_EQUIPMENT_CATEGORIES):
                raise RuntimeError(
                    "The active catalogue does not represent all 8 canonical categories; "
                    "no rental listings were changed."
                )
            sizes = Counter(entry.equipment_size for entry in catalogue)
            if sizes != Counter({"Small": 19, "Medium": 37, "Large": 29}):
                raise RuntimeError(
                    "The active catalogue size counts do not match 19 Small, 37 Medium, "
                    "and 29 Large; no rental listings were changed."
                )

            existing_ids = set(
                session.scalars(
                    select(RentalListing.catalogue_entry_id).where(
                        RentalListing.catalogue_entry_id.in_(
                            [entry.id for entry in catalogue]
                        )
                    )
                ).all()
            )
            to_insert = [
                RentalListing(catalogue_entry_id=entry.id)
                for entry in catalogue
                if entry.id not in existing_ids
            ]
            session.add_all(to_insert)
            inserted = len(to_insert)
            skipped = len(existing_ids)
            session.flush()
            listing_ids_by_catalogue = dict(
                session.execute(
                    select(
                        RentalListing.catalogue_entry_id,
                        RentalListing.id,
                    ).where(
                        RentalListing.catalogue_entry_id.in_(
                            [entry.id for entry in catalogue]
                        )
                    )
                ).all()
            )

            listing_by_type = {
                (
                    entry.name.strip().casefold(),
                    entry.category,
                    entry.equipment_size,
                ): listing_ids_by_catalogue[entry.id]
                for entry in catalogue
            }
            existing_links = {
                link.equipment_id: link.rental_listing_id
                for link in session.scalars(select(RentalListingEquipment)).all()
            }
            linked = 0
            for unit in session.scalars(select(Equipment)).all():
                canonical_category = normalize_approved_equipment_category(unit.category)
                type_key = (
                    unit.name.strip().casefold(),
                    canonical_category,
                    unit.equipment_size,
                )
                listing_id = listing_by_type.get(type_key)
                if listing_id is None:
                    continue
                current_listing_id = existing_links.get(unit.id)
                if current_listing_id is not None:
                    if current_listing_id != listing_id:
                        raise RuntimeError(
                            f"Physical equipment {unit.id} is already linked to a different "
                            "rental listing; no records were changed."
                        )
                    continue
                session.add(
                    RentalListingEquipment(
                        equipment_id=unit.id,
                        rental_listing_id=listing_id,
                    )
                )
                linked += 1
        return inserted, skipped, linked
    except Exception:
        session.rollback()
        raise
    finally:
        session.close()


if __name__ == "__main__":
    try:
        inserted_count, existing_count, linked_count = seed_rental_listings()
    except (RuntimeError, SQLAlchemyError) as error:
        raise SystemExit(f"Rental listing seed stopped: {error}") from None
    print(
        f"Inserted: {inserted_count}; already existing: {existing_count}; "
        f"matching physical units linked: {linked_count}."
    )

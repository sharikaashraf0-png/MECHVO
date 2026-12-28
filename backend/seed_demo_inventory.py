"""Idempotently create and link approved MECHVO local demo equipment units."""

from __future__ import annotations

import ipaddress

from sqlalchemy import select, text
from sqlalchemy.engine import Engine, make_url
from sqlalchemy.orm import Session, joinedload, selectinload

from app.bookings import ACTIVE_BOOKING_STATUSES
from app.database import DATABASE_URL, SessionLocal, engine
from app.equipment_catalogue_constants import (
    APPROVED_EQUIPMENT_NAMES,
    normalize_approved_equipment_category,
    normalize_approved_equipment_name,
)
from app.models import (
    Booking as BookingModel,
    Equipment as EquipmentModel,
    EquipmentCatalogue as EquipmentCatalogueModel,
    RentalListing as RentalListingModel,
    RentalListingEquipment as RentalListingEquipmentModel,
    User as UserModel,
)

DEMO_MARKER = "[MECHVO DEMO INVENTORY v1]"
_DEMO_INVENTORY_TARGETS = (
    ("Demolition hammer", 5),
    ("Rotary hammer drill", 3),
    ("Concrete poker vibrator", 3),
    ("Plate compactor", 2),
    ("Brush cutter", 3),
    ("Grass trimmer", 2),
    ("Concrete power trowel", 2),
    ("High-pressure washer", 2),
    ("Mini dumper", 2),
    ("Walk-behind roller", 2),
)
_DEMO_TARGETS_BY_NAME = dict(_DEMO_INVENTORY_TARGETS)
DEMO_INVENTORY_TARGETS = tuple(
    (name, _DEMO_TARGETS_BY_NAME.get(name, 1))
    for name in APPROVED_EQUIPMENT_NAMES
)


def verify_local_demo_database(database_url: str, identity: dict[str, object]) -> None:
    """Refuse database writes unless URL and server identity both prove local demo DB."""
    url = make_url(database_url)
    allowed_hosts = {"localhost", "127.0.0.1", "::1"}
    if url.host not in allowed_hosts or url.database != "mechvo_db":
        raise RuntimeError("Refusing to seed: configured database is not localhost/mechvo_db.")

    server_address = str(identity.get("server_address") or "").split("/")[0]
    try:
        parsed_address = ipaddress.ip_address(server_address)
    except ValueError as error:
        raise RuntimeError("Refusing to seed: PostgreSQL server address is not loopback.") from error

    if (
        identity.get("database_name") != "mechvo_db"
        or not parsed_address.is_loopback
        or identity.get("server_port") != url.port
    ):
        raise RuntimeError("Refusing to seed: connected PostgreSQL identity is not local mechvo_db.")


def _is_matching_unit(unit: EquipmentModel, listing: RentalListingModel) -> bool:
    expected_name = normalize_approved_equipment_name(listing.catalogue_entry.name)
    actual_name = normalize_approved_equipment_name(unit.name) or {
        "cat 320 hydraulic excavator": "Hydraulic excavator",
    }.get(unit.name.strip().casefold())
    expected_category = normalize_approved_equipment_category(listing.catalogue_entry.category)
    actual_category = normalize_approved_equipment_category(unit.category)
    return (
        expected_name is not None
        and actual_name == expected_name
        and actual_category is not None
        and actual_category == expected_category
        and unit.equipment_size == listing.catalogue_entry.equipment_size
    )


def seed_demo_inventory(session: Session) -> list[dict[str, object]]:
    """Create only missing, explicitly marked demo units and link each once."""
    results: list[dict[str, object]] = []
    with session.begin():
        owner = session.scalar(
            select(UserModel)
            .where(UserModel.role == "admin", UserModel.is_active.is_(True))
            .order_by(UserModel.id)
            .limit(1)
        )
        if owner is None:
            raise RuntimeError("No active Admin account is available to own demo equipment.")

        from datetime import date

        booked_ids = set(
            session.scalars(
                select(BookingModel.equipment_id).where(
                    BookingModel.booking_status.in_(ACTIVE_BOOKING_STATUSES),
                    BookingModel.start_date <= date.today(),
                    BookingModel.end_date > date.today(),
                )
            ).all()
        )

        target_quantities = dict(DEMO_INVENTORY_TARGETS)
        listings = session.scalars(
            select(RentalListingModel)
            .join(RentalListingModel.catalogue_entry)
            .where(
                EquipmentCatalogueModel.name.in_(APPROVED_EQUIPMENT_NAMES),
                EquipmentCatalogueModel.is_active.is_(True),
                RentalListingModel.is_active.is_(True),
                RentalListingModel.daily_rate.is_not(None),
            )
            .options(
                joinedload(RentalListingModel.catalogue_entry),
                selectinload(RentalListingModel.physical_units).joinedload(
                    RentalListingEquipmentModel.equipment
                ),
            )
            .order_by(RentalListingModel.catalogue_entry_id)
            .with_for_update(of=RentalListingModel)
        ).all()

        for listing in listings:
            name = listing.catalogue_entry.name
            target_quantity = target_quantities[name]
            if normalize_approved_equipment_category(listing.catalogue_entry.category) is None:
                raise RuntimeError(f"Rental listing '{name}' has an invalid equipment category.")
            linked_units = [link.equipment for link in listing.physical_units]
            if any(not _is_matching_unit(unit, listing) for unit in linked_units):
                raise RuntimeError(
                    f"Rental listing '{name}' already has an incompatible physical-unit link."
                )
            shortage = max(target_quantity - len(linked_units), 0)

            created_units: list[EquipmentModel] = []
            for _ in range(shortage):
                unit = EquipmentModel(
                    owner_id=owner.id,
                    name=listing.catalogue_entry.name,
                    category=listing.catalogue_entry.category,
                    equipment_size=listing.catalogue_entry.equipment_size,
                    description=(
                        f"{DEMO_MARKER} Sample stock for final-year project demonstration; "
                        "not verified real-world physical stock."
                    ),
                    daily_rate=listing.daily_rate,
                    availability_status="available",
                )
                session.add(unit)
                session.flush()
                listing.physical_units.append(
                    RentalListingEquipmentModel(equipment=unit)
                )
                created_units.append(unit)

            all_linked_units = linked_units + created_units
            results.append(
                {
                    "name": name,
                    "listing_id": listing.id,
                    "target_quantity": target_quantity,
                    "existing_linked": len(linked_units),
                    "created_demo_ids": [unit.id for unit in created_units],
                    "linked_total": len(all_linked_units),
                    "available_today": sum(
                        unit.availability_status == "available" and unit.id not in booked_ids
                        for unit in all_linked_units
                    ),
                    "daily_rate_preserved": str(listing.daily_rate),
                }
            )

    return results


def _verify_local_target(database_engine: Engine, database_url: str) -> dict[str, object]:
    with database_engine.connect() as connection:
        transaction = connection.begin()
        try:
            connection.exec_driver_sql("SET TRANSACTION READ ONLY")
            identity = dict(
                connection.execute(
                    text(
                        "SELECT current_database() AS database_name, "
                        "inet_server_addr()::text AS server_address, "
                        "inet_server_port() AS server_port"
                    )
                ).mappings().one()
            )
            verify_local_demo_database(database_url, identity)
            return identity
        finally:
            transaction.rollback()


def main() -> int:
    if not DATABASE_URL or engine is None or SessionLocal is None:
        print("Database is not configured; no demo inventory was added.")
        return 1

    try:
        identity = _verify_local_target(engine, DATABASE_URL)
        with SessionLocal() as session:
            results = seed_demo_inventory(session)
    except Exception as error:
        # Avoid emitting connection strings, credentials, or database internals.
        print(f"Demo inventory seeding stopped ({type(error).__name__}); no credentials were emitted.")
        return 1

    print(f"Verified local {identity['database_name']} at loopback; demo inventory transaction committed.")
    for row in results:
        print(
            f"{row['name']}: listing {row['listing_id']}, linked {row['linked_total']}/"
            f"{row['target_quantity']}, available today {row['available_today']}, "
            f"created {len(row['created_demo_ids'])}."
        )
    print(f"Total demo physical units created: {sum(len(row['created_demo_ids']) for row in results)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

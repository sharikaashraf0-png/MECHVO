r"""Seed the MECHVO equipment catalog without replacing existing records.

Run from the backend directory with:
    .\.venv\Scripts\python.exe .\seed_equipment.py
"""

import sys
from decimal import Decimal

from sqlalchemy import func, select, text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.database import SessionLocal, engine
from app.models import Equipment, User

EQUIPMENT_SEED = (
    (
        "Hydraulic Excavator",
        "Excavators",
        "1850.00",
        "Hydraulic excavator suited to trenching, earthmoving, and general construction work.",
    ),
    (
        "Bulldozer",
        "Bulldozers",
        "2500.00",
        "Crawler bulldozer for site clearing, grading, and moving heavy soil.",
    ),
    (
        "Wheel Loader",
        "Wheel Loaders",
        "2000.00",
        "Wheel loader for loading, carrying, and stockpiling construction materials.",
    ),
    (
        "Mobile Crane",
        "Cranes",
        "3500.00",
        "Mobile crane for lifting and positioning materials on construction sites.",
    ),
    (
        "Road Roller",
        "Compaction Equipment",
        "1500.00",
        "Road roller for compacting asphalt and preparing road surfaces.",
    ),
    (
        "Backhoe Loader",
        "Backhoe Loaders",
        "1700.00",
        "Backhoe loader combining excavation and front-loading capability for utility and site work.",
    ),
    (
        "Motor Grader",
        "Graders",
        "2800.00",
        "Motor grader for leveling, shaping, and finishing road or site surfaces.",
    ),
    (
        "Soil Compactor",
        "Compaction Equipment",
        "1800.00",
        "Soil compactor for preparing stable foundations and compacted earth surfaces.",
    ),
    (
        "Skid Steer Loader",
        "Skid Steer Loaders",
        "1400.00",
        "Compact skid steer loader for material handling and work in confined areas.",
    ),
    (
        "Telehandler",
        "Telehandlers",
        "2200.00",
        "Telescopic handler for lifting and placing materials at varied working heights.",
    ),
    (
        "Concrete Mixer Truck",
        "Concrete Equipment",
        "3000.00",
        "Concrete mixer truck for transporting and continuously mixing ready-mix concrete.",
    ),
    (
        "Concrete Pump",
        "Concrete Equipment",
        "3800.00",
        "Concrete pump for conveying concrete to pours with limited vehicle access.",
    ),
    (
        "Boom Lift",
        "Aerial Lifts",
        "2100.00",
        "Boom lift for elevated access during construction, installation, and maintenance work.",
    ),
    (
        "Scissor Lift",
        "Aerial Lifts",
        "1200.00",
        "Scissor lift for stable vertical access on indoor and outdoor work sites.",
    ),
    (
        "Dump Truck",
        "Trucks",
        "2700.00",
        "Dump truck for hauling and unloading soil, aggregate, and construction materials.",
    ),
    (
        "Crawler Crane",
        "Cranes",
        "4500.00",
        "Crawler crane for heavy lifting and positioning on prepared construction sites.",
    ),
    (
        "Asphalt Paver",
        "Paving Equipment",
        "3200.00",
        "Asphalt paver for placing and distributing asphalt during road construction.",
    ),
    (
        "Air Compressor",
        "Air Compressors",
        "900.00",
        "Portable air compressor for powering pneumatic tools and construction equipment.",
    ),
)

NORTH_YARD = "North Yard"
SEED_LOCK_ID = 0x4D454348564F


def find_existing_admin(session: Session) -> User:
    """Resolve the required owner relationship without creating an account."""
    admins = session.scalars(
        select(User)
        .where(User.role == "admin", User.is_active.is_(True))
        .order_by(User.id)
    ).all()
    if len(admins) != 1:
        raise RuntimeError(
            "Expected exactly one active Admin account to own seeded equipment; "
            f"found {len(admins)}. No equipment was inserted."
        )
    return admins[0]


def seed_equipment(session: Session) -> tuple[list[str], list[str]]:
    """Insert missing named records and return inserted and skipped names."""
    # Serialize this script against another simultaneous run without adding
    # schema objects or changing existing equipment.
    if session.get_bind().dialect.name == "postgresql":
        session.execute(
            text("SELECT pg_advisory_xact_lock(:lock_id)"),
            {"lock_id": SEED_LOCK_ID},
        )

    seed_names = [record[0] for record in EQUIPMENT_SEED]
    existing_names = {
        name.casefold()
        for name in session.scalars(
            select(Equipment.name).where(
                func.lower(Equipment.name).in_([item.lower() for item in seed_names])
            )
        ).all()
    }

    inserted: list[str] = []
    skipped = [name for name in seed_names if name.casefold() in existing_names]
    missing = [
        record
        for record in EQUIPMENT_SEED
        if record[0].casefold() not in existing_names
    ]
    if not missing:
        return inserted, skipped

    owner = find_existing_admin(session)
    for name, category, daily_rate, description in missing:
        session.add(
            Equipment(
                owner_id=owner.id,
                name=name,
                category=category,
                description=description,
                location=NORTH_YARD,
                daily_rate=Decimal(daily_rate),
                availability_status="available",
            )
        )
        inserted.append(name)

    session.flush()
    return inserted, skipped


def main() -> int:
    """Run the seed in one transaction; report failures after rollback."""
    if engine is None or SessionLocal is None:
        print(
            "Database setup is missing. Configure DATABASE_URL in backend/.env.",
            file=sys.stderr,
        )
        return 1

    try:
        with SessionLocal() as session:
            with session.begin():
                inserted, skipped = seed_equipment(session)
    except RuntimeError as error:
        print(f"Seed stopped: {error}", file=sys.stderr)
        return 1
    except SQLAlchemyError as error:
        print(
            "Seed failed; the transaction was rolled back. "
            f"Database error: {type(error).__name__}.",
            file=sys.stderr,
        )
        return 1
    finally:
        engine.dispose()

    print("Equipment seed completed.")
    print(f"Inserted: {len(inserted)}")
    for name in inserted:
        print(f"  + {name}")
    print(f"Skipped (already present): {len(skipped)}")
    for name in skipped:
        print(f"  = {name}")
    print(f"Owner: the existing active Admin account; location: {NORTH_YARD}.")
    print("Rates use the project's dollar display convention.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

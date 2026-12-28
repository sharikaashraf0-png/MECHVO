r"""Update local image paths for the 18 specifically seeded equipment names.

Run from the backend directory with:
    .\.venv\Scripts\python.exe .\update_equipment_images.py
"""

import sys

from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.database import SessionLocal, engine
from app.models import Equipment

EQUIPMENT_IMAGE_URLS = {
    "Hydraulic Excavator": "/equipment/hydraulic-excavator.jpg",
    "Bulldozer": "/equipment/bulldozer.jpg",
    "Wheel Loader": "/equipment/wheel-loader.jpg",
    "Mobile Crane": "/equipment/mobile-crane.jpg",
    "Road Roller": "/equipment/road-roller.jpg",
    "Backhoe Loader": "/equipment/backhoe-loader.jpg",
    "Motor Grader": "/equipment/motor-grader.jpg",
    "Soil Compactor": "/equipment/soil-compactor.jpg",
    "Skid Steer Loader": "/equipment/skid-steer-loader.jpg",
    "Telehandler": "/equipment/telehandler.jpg",
    "Concrete Mixer Truck": "/equipment/concrete-mixer-truck.jpg",
    "Concrete Pump": "/equipment/concrete-pump.jpg",
    "Boom Lift": "/equipment/boom-lift.jpg",
    "Scissor Lift": "/equipment/scissor-lift.jpg",
    "Dump Truck": "/equipment/dump-truck.jpg",
    "Crawler Crane": "/equipment/crawler-crane.jpg",
    "Asphalt Paver": "/equipment/asphalt-paver.jpg",
    "Air Compressor": "/equipment/air-compressor.jpg",
}


def update_equipment_images(session: Session) -> tuple[list[str], list[str]]:
    """Set only image_url on one exact matching row per seeded equipment name."""
    updated: list[str] = []
    missing: list[str] = []
    for equipment_name, image_url in EQUIPMENT_IMAGE_URLS.items():
        matches = session.scalars(
            select(Equipment)
            .where(Equipment.name == equipment_name)
            .with_for_update()
        ).all()
        if not matches:
            missing.append(equipment_name)
            continue
        if len(matches) != 1:
            raise RuntimeError(
                f"Expected exactly one equipment row named {equipment_name!r}; "
                f"found {len(matches)}. No image paths were committed."
            )
        matches[0].image_url = image_url
        updated.append(equipment_name)

    session.flush()
    return updated, missing


def main() -> int:
    """Update matching records atomically without creating or replacing rows."""
    if engine is None or SessionLocal is None:
        print(
            "Database setup is missing. Configure DATABASE_URL in backend/.env.",
            file=sys.stderr,
        )
        return 1

    try:
        with SessionLocal() as session:
            with session.begin():
                updated, missing = update_equipment_images(session)
    except RuntimeError as error:
        print(f"Image update stopped: {error}", file=sys.stderr)
        return 1
    except SQLAlchemyError as error:
        print(
            "Image update failed; the transaction was rolled back. "
            f"Database error: {type(error).__name__}.",
            file=sys.stderr,
        )
        return 1
    finally:
        engine.dispose()

    print("Equipment image path update completed.")
    print(f"Updated: {len(updated)}")
    for name in updated:
        print(f"  + {name}")
    print(f"Not found (not inserted): {len(missing)}")
    for name in missing:
        print(f"  - {name}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

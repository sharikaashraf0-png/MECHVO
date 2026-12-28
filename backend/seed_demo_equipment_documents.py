"""Idempotently attach clearly marked CAT 320 demonstration PDFs to demo stock."""

from pathlib import Path

from sqlalchemy import func, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.database import DATABASE_URL, SessionLocal, engine
from app.documents import _remove_file, _store_file
from app.models import Equipment as EquipmentModel
from app.models import EquipmentDocument as EquipmentDocumentModel
from app.models import User as UserModel
from seed_demo_inventory import DEMO_MARKER, _verify_local_target

SAMPLE_DIR = Path(__file__).resolve().parent / "demo_equipment_documents"
SAMPLE_DOCUMENTS = (
    ("cat_320_insurance_certificate.pdf", "insurance_certificate"),
    ("cat_320_safety_inspection_certificate.pdf", "safety_inspection_certificate"),
    ("cat_320_maintenance_record.pdf", "maintenance_service_record"),
)


def seed_demo_equipment_documents(session: Session) -> int:
    """Add sample document rows to marked demo stock or the existing CAT 320 unit."""
    equipment = session.scalar(
        select(EquipmentModel)
        .where(
            func.lower(EquipmentModel.name) == "hydraulic excavator",
            EquipmentModel.description.contains(DEMO_MARKER),
        )
        .order_by(EquipmentModel.id)
        .with_for_update()
    )
    # Older local demo databases contain a specifically named CAT 320 unit
    # linked to the Hydraulic excavator listing, but predate the generic demo
    # inventory marker. Target only that exact existing unit as a safe fallback.
    if equipment is None:
        equipment = session.scalar(
            select(EquipmentModel)
            .where(
                EquipmentModel.name == "CAT 320 Hydraulic Excavator",
                EquipmentModel.brand == "Caterpillar",
                EquipmentModel.model == "320",
            )
            .order_by(EquipmentModel.id)
            .with_for_update()
        )
    if equipment is None:
        raise RuntimeError(
            "No marked Hydraulic excavator demo unit or existing CAT 320 unit exists. "
            "Run seed_demo_inventory.py first."
        )
    uploader = session.scalar(
        select(UserModel)
        .where(UserModel.role == "admin", UserModel.is_active.is_(True))
        .order_by(UserModel.id)
        .limit(1)
    )
    if uploader is None:
        raise RuntimeError("No active Admin account is available for demo document attribution.")

    created = 0
    for filename, document_type in SAMPLE_DOCUMENTS:
        exists = session.scalar(
            select(EquipmentDocumentModel.id).where(
                EquipmentDocumentModel.equipment_id == equipment.id,
                EquipmentDocumentModel.document_type == document_type,
                EquipmentDocumentModel.is_demo.is_(True),
            )
        )
        if exists is not None:
            continue
        original_filename = filename.replace("_", " ")
        source = SAMPLE_DIR / filename
        contents = source.read_bytes()
        if not contents.startswith(b"%PDF-") or b"%%EOF" not in contents[-2048:]:
            raise RuntimeError(f"The demonstration PDF {filename} is invalid.")
        storage_filename, stored_path = _store_file(contents, ".pdf")
        record = EquipmentDocumentModel(
            equipment_id=equipment.id,
            document_type=document_type,
            original_filename=original_filename,
            storage_filename=storage_filename,
            content_type="application/pdf",
            file_size=len(contents),
            customer_visibility="customer_approved",
            is_demo=True,
            uploader_id=uploader.id,
        )
        session.add(record)
        try:
            session.commit()
            created += 1
        except SQLAlchemyError:
            session.rollback()
            _remove_file(stored_path)
            raise
    return created


def main() -> int:
    if not DATABASE_URL or engine is None or SessionLocal is None:
        print("Database is not configured; no sample document records were added.")
        return 1
    try:
        identity = _verify_local_target(engine, DATABASE_URL)
        with SessionLocal() as session:
            created = seed_demo_equipment_documents(session)
    except Exception as error:
        print(f"Sample equipment document seeding stopped ({type(error).__name__}).")
        return 1
    print(
        f"Verified local {identity['database_name']} at loopback; "
        f"created {created} explicitly marked CAT 320 demonstration documents."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

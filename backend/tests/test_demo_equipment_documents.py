"""Isolated checks for the explicitly marked equipment document samples."""

import tempfile
import unittest
from pathlib import Path

from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker

from app import documents
from app.models import Base, Equipment, EquipmentDocument, User
from create_demo_equipment_document_samples import SAMPLE_MARK, SAMPLES, make_pdf
from seed_demo_equipment_documents import seed_demo_equipment_documents
from seed_demo_inventory import DEMO_MARKER


class DemoEquipmentDocumentTests(unittest.TestCase):
    def setUp(self) -> None:
        self.engine = create_engine("sqlite://")
        Base.metadata.create_all(self.engine)
        self.sessions = sessionmaker(bind=self.engine, expire_on_commit=False)
        self.storage = tempfile.TemporaryDirectory()
        self.previous_storage = documents.DOCUMENT_STORAGE_DIR
        documents.DOCUMENT_STORAGE_DIR = Path(self.storage.name)
        with self.sessions() as session:
            admin = User(
                full_name="Demo Admin",
                email="demo-admin@example.com",
                hashed_password="test-hash",
                role="admin",
                is_active=True,
            )
            session.add(admin)
            session.flush()
            self.equipment = Equipment(
                owner_id=admin.id,
                name="Hydraulic excavator",
                category="Large Construction Machinery",
                equipment_size="Large",
                daily_rate=1500,
                description=f"{DEMO_MARKER} sample-only physical demo record",
                availability_status="available",
            )
            session.add(self.equipment)
            session.commit()
            self.equipment_id = self.equipment.id

    def tearDown(self) -> None:
        documents.DOCUMENT_STORAGE_DIR = self.previous_storage
        self.storage.cleanup()
        self.engine.dispose()

    def test_each_sample_pdf_is_marked_and_demo_records_are_idempotently_linked(self) -> None:
        marker = SAMPLE_MARK.encode("cp1252")
        for title, lines in SAMPLES.values():
            pdf = make_pdf(title, lines)
            self.assertTrue(pdf.startswith(b"%PDF-"))
            self.assertIn(marker, pdf)
            self.assertIn(b"%%EOF", pdf)

        with self.sessions() as session:
            self.assertEqual(seed_demo_equipment_documents(session), 3)
            self.assertEqual(seed_demo_equipment_documents(session), 0)
            records = session.scalars(
                select(EquipmentDocument).where(EquipmentDocument.equipment_id == self.equipment_id)
            ).all()
            self.assertEqual(len(records), 3)
            self.assertTrue(all(item.is_demo for item in records))
            self.assertTrue(all(item.customer_visibility == "customer_approved" for item in records))
            self.assertEqual({item.document_type for item in records}, {
                "insurance_certificate",
                "safety_inspection_certificate",
                "maintenance_service_record",
            })


if __name__ == "__main__":
    unittest.main()

"""Safe, idempotent demo inventory seed tests; these use SQLite only."""

import importlib
import sys
import types
import unittest
from decimal import Decimal
from unittest.mock import patch

from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import Session, sessionmaker

from app.models import (
    Base,
    Booking,
    Equipment,
    EquipmentCatalogue,
    RentalListing,
    RentalListingEquipment,
    User,
)

_database_stub = types.ModuleType("app.database")
_database_stub.DATABASE_URL = None
_database_stub.SessionLocal = None
_database_stub.engine = None
with patch.dict(sys.modules, {"app.database": _database_stub}):
    seed_demo_inventory = importlib.import_module("seed_demo_inventory")


class SeedDemoInventoryTests(unittest.TestCase):
    def setUp(self) -> None:
        self.engine = create_engine("sqlite+pysqlite:///:memory:")
        self.addCleanup(self.engine.dispose)
        tables = [
            User.__table__,
            Equipment.__table__,
            EquipmentCatalogue.__table__,
            RentalListing.__table__,
            RentalListingEquipment.__table__,
            Booking.__table__,
        ]
        Base.metadata.create_all(self.engine, tables=tables)
        self.SessionLocal = sessionmaker(bind=self.engine, expire_on_commit=False)
        self.session = self.SessionLocal()
        self.addCleanup(self.session.close)
        self._create_demo_listings()

    def _create_demo_listings(self) -> None:
        admin = User(
            full_name="Demo Admin",
            email="admin@example.test",
            hashed_password="not-a-real-password-hash",
            role="admin",
            is_active=True,
        )
        self.session.add(admin)
        for name, _quantity in seed_demo_inventory.DEMO_INVENTORY_TARGETS:
            catalogue = EquipmentCatalogue(
                name=name,
                category="Small Equipment & Tools",
                equipment_size="Small",
                is_active=True,
            )
            listing = RentalListing(
                catalogue_entry=catalogue,
                daily_rate=Decimal("1234.56"),
                is_active=True,
            )
            self.session.add(listing)
        self.session.commit()

    def test_creates_exact_approved_quantity_and_second_run_is_idempotent(self) -> None:
        rates_before = dict(
            self.session.execute(
                select(EquipmentCatalogue.name, RentalListing.daily_rate)
                .join(RentalListing, RentalListing.catalogue_entry_id == EquipmentCatalogue.id)
            ).all()
        )
        self.session.commit()

        first = seed_demo_inventory.seed_demo_inventory(self.session)
        second = seed_demo_inventory.seed_demo_inventory(self.session)

        expected_total = sum(quantity for _, quantity in seed_demo_inventory.DEMO_INVENTORY_TARGETS)
        self.assertEqual(sum(len(row["created_demo_ids"]) for row in first), expected_total)
        self.assertEqual(sum(len(row["created_demo_ids"]) for row in second), 0)
        self.assertEqual(
            self.session.scalar(select(func.count()).select_from(Equipment)),
            expected_total,
        )
        for row in first:
            self.assertEqual(row["linked_total"], row["target_quantity"])
            self.assertEqual(row["available_today"], row["target_quantity"])
        self.assertTrue(
            all(
                equipment.description.startswith(seed_demo_inventory.DEMO_MARKER)
                for equipment in self.session.scalars(select(Equipment)).all()
            )
        )
        rates_after = dict(
            self.session.execute(
                select(EquipmentCatalogue.name, RentalListing.daily_rate)
                .join(RentalListing, RentalListing.catalogue_entry_id == EquipmentCatalogue.id)
            ).all()
        )
        self.assertEqual(rates_after, rates_before)

    def test_skips_inactive_listings_and_does_not_reuse_unlinked_physical_units(self) -> None:
        inactive = self.session.scalar(
            select(RentalListing).join(RentalListing.catalogue_entry).where(
                EquipmentCatalogue.name == "Concrete cut-off saw"
            )
        )
        inactive.is_active = False
        existing_unit = Equipment(
            owner_id=self.session.scalar(select(User.id)),
            name="Concrete cut-off saw",
            category="Small Equipment & Tools",
            equipment_size="Small",
            description="Existing physical record; do not alter or link it.",
            daily_rate=Decimal("999.00"),
            availability_status="available",
        )
        self.session.add(existing_unit)
        self.session.commit()
        existing_id = existing_unit.id

        created = seed_demo_inventory.seed_demo_inventory(self.session)

        self.assertNotIn("Concrete cut-off saw", {row["name"] for row in created})
        preserved = self.session.get(Equipment, existing_id)
        self.assertEqual(preserved.description, "Existing physical record; do not alter or link it.")
        self.assertEqual(preserved.daily_rate, Decimal("999.00"))
        self.assertIsNone(preserved.rental_listing_link)
        self.assertTrue(
            all(
                equipment.description.startswith(seed_demo_inventory.DEMO_MARKER)
                for equipment in self.session.scalars(
                    select(Equipment).where(Equipment.id != existing_id)
                ).all()
            )
        )

    def test_database_guard_rejects_non_local_or_wrong_database(self) -> None:
        local_identity = {
            "database_name": "mechvo_db",
            "server_address": "::1/128",
            "server_port": 5432,
        }
        seed_demo_inventory.verify_local_demo_database(
            "postgresql+psycopg://user:secret@localhost:5432/mechvo_db",
            local_identity,
        )
        with self.assertRaises(RuntimeError):
            seed_demo_inventory.verify_local_demo_database(
                "postgresql+psycopg://user:secret@example.com:5432/mechvo_db",
                local_identity,
            )
        with self.assertRaises(RuntimeError):
            seed_demo_inventory.verify_local_demo_database(
                "postgresql+psycopg://user:secret@localhost:5432/production",
                local_identity,
            )


if __name__ == "__main__":
    unittest.main()

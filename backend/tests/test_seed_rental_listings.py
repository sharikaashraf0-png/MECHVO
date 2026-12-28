"""Database-isolated tests for the opt-in rental listing initializer."""

import importlib
import sys
import types
import unittest
from unittest.mock import patch

from sqlalchemy import create_engine, func, select, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.models import Equipment, EquipmentCatalogue, RentalListing, RentalListingEquipment

_database_stub = types.ModuleType("app.database")
_database_stub.SessionLocal = None
_database_stub.engine = None
with patch.dict(sys.modules, {"app.database": _database_stub}):
    seed_catalogue = importlib.import_module("seed_catalogue")
    seed_rental_listings = importlib.import_module("seed_rental_listings")


class RentalListingSeedTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        EquipmentCatalogue.__table__.create(self.engine)
        RentalListing.__table__.create(self.engine)
        Equipment.__table__.create(self.engine)
        RentalListingEquipment.__table__.create(self.engine)
        self.sessions = sessionmaker(bind=self.engine, expire_on_commit=False)
        with self.sessions.begin() as session:
            session.add_all(
                EquipmentCatalogue(name=name, category=category, equipment_size=size, is_active=True)
                for name, category, size in seed_catalogue._approved_catalogue_entries()
            )
        self.engine_patch = patch.object(seed_rental_listings, "engine", self.engine)
        self.sessions_patch = patch.object(seed_rental_listings, "SessionLocal", self.sessions)
        self.engine_patch.start()
        self.sessions_patch.start()

    def tearDown(self):
        self.sessions_patch.stop()
        self.engine_patch.stop()
        self.engine.dispose()

    def count_listings(self):
        with self.sessions() as session:
            return session.scalar(select(func.count()).select_from(RentalListing))

    def test_inserts_all_85_approved_types(self):
        self.assertEqual(seed_rental_listings.seed_rental_listings(), (85, 0, 0))
        self.assertEqual(self.count_listings(), 85)

    def test_preserves_existing_listing_and_second_run_is_idempotent(self):
        with self.sessions.begin() as session:
            entry = session.scalar(select(EquipmentCatalogue).where(EquipmentCatalogue.name == "Demolition hammer"))
            session.add(RentalListing(catalogue_entry_id=entry.id, daily_rate=123.45))
        self.assertEqual(seed_rental_listings.seed_rental_listings(), (84, 1, 0))
        with self.sessions() as session:
            saved = session.scalar(select(RentalListing).where(RentalListing.daily_rate == 123.45))
            self.assertIsNotNone(saved)
        self.assertEqual(seed_rental_listings.seed_rental_listings(), (0, 85, 0))
        self.assertEqual(self.count_listings(), 85)

    def test_links_only_exact_approved_physical_type_without_changing_unit(self):
        with self.sessions.begin() as session:
            unit = Equipment(
                owner_id=1,
                name="Demolition hammer",
                category="Small Equipment & Tools",
                equipment_size="Small",
                daily_rate=250,
                availability_status="maintenance",
            )
            session.add(unit)
        self.assertEqual(seed_rental_listings.seed_rental_listings(), (85, 0, 1))
        with self.sessions() as session:
            unit = session.scalar(select(Equipment))
            self.assertEqual(unit.name, "Demolition hammer")
            self.assertEqual(unit.daily_rate, 250)
            self.assertEqual(unit.availability_status, "maintenance")
            self.assertEqual(session.scalar(select(func.count()).select_from(RentalListingEquipment)), 1)

    def test_insertion_error_rolls_back_all_rows(self):
        @event.listens_for(self.sessions, "before_flush")
        def fail_flush(session, _flush_context, _instances):
            if any(isinstance(row, RentalListing) for row in session.new):
                raise RuntimeError("simulated insert failure")

        with self.assertRaisesRegex(RuntimeError, "simulated insert failure"):
            seed_rental_listings.seed_rental_listings()
        self.assertEqual(self.count_listings(), 0)
        event.remove(self.sessions, "before_flush", fail_flush)

    def test_missing_rental_table_stops_safely(self):
        self.engine_patch.stop()
        self.engine = create_engine("sqlite://")
        EquipmentCatalogue.__table__.create(self.engine)
        self.engine_patch = patch.object(seed_rental_listings, "engine", self.engine)
        self.engine_patch.start()
        with self.assertRaisesRegex(RuntimeError, "rental_listings"):
            seed_rental_listings.seed_rental_listings()


if __name__ == "__main__":
    unittest.main()

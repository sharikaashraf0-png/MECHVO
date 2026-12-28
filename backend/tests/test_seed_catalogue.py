"""Database-free tests for the catalogue seed logic."""

import importlib
import re
import sys
import types
import unittest
from collections import Counter
from pathlib import Path
from unittest.mock import patch

from sqlalchemy import create_engine, func, inspect, select
from sqlalchemy.orm import Session, sessionmaker

from app.equipment_catalogue_constants import (
    APPROVED_EQUIPMENT_NAMES,
    CANONICAL_EQUIPMENT_CATEGORIES,
)
from app.models import EquipmentCatalogue


# Import the seed module with database configuration stubbed. This prevents
# loading the PostgreSQL driver and does not run the script's main entry point.
_database_stub = types.ModuleType("app.database")
_database_stub.SessionLocal = None
_database_stub.engine = None
with patch.dict(sys.modules, {"app.database": _database_stub}):
    seed_catalogue = importlib.import_module("seed_catalogue")


class SeedCatalogueTests(unittest.TestCase):
    def setUp(self) -> None:
        self.engine = create_engine("sqlite+pysqlite:///:memory:")
        self.addCleanup(self.engine.dispose)
        self.SessionLocal = sessionmaker(bind=self.engine, expire_on_commit=False)

    def create_catalogue_session(self) -> Session:
        EquipmentCatalogue.__table__.create(self.engine)
        session = self.SessionLocal()
        self.addCleanup(session.close)
        return session

    @staticmethod
    def catalogue_count(session: Session) -> int:
        return session.scalar(
            select(func.count()).select_from(EquipmentCatalogue)
        )

    def test_inserts_all_85_missing_entries(self) -> None:
        session = self.create_catalogue_session()

        with session.begin():
            inserted, existing = seed_catalogue.seed_catalogue(session)

        rows = session.scalars(select(EquipmentCatalogue)).all()
        self.assertEqual((inserted, existing), (85, 0))
        self.assertEqual(len(rows), 85)
        self.assertEqual({row.name for row in rows}, set(APPROVED_EQUIPMENT_NAMES))
        self.assertTrue(all(row.category in CANONICAL_EQUIPMENT_CATEGORIES for row in rows))
        self.assertTrue(all(row.equipment_size in {"Small", "Medium", "Large"} for row in rows))

    def test_existing_entry_is_skipped_without_modification(self) -> None:
        session = self.create_catalogue_session()
        existing = EquipmentCatalogue(
            name="Mini excavator",
            category="Existing category label",
            equipment_size="Small",
            description="Preserve this description.",
            is_active=False,
        )
        session.add(existing)
        session.commit()

        with session.begin():
            inserted, already_existing = seed_catalogue.seed_catalogue(session)

        session.refresh(existing)
        self.assertEqual((inserted, already_existing), (84, 1))
        self.assertEqual(existing.category, "Existing category label")
        self.assertEqual(existing.equipment_size, "Small")
        self.assertEqual(existing.description, "Preserve this description.")
        self.assertFalse(existing.is_active)
        self.assertEqual(self.catalogue_count(session), 85)

    def test_second_run_inserts_no_duplicates(self) -> None:
        session = self.create_catalogue_session()

        with session.begin():
            first_result = seed_catalogue.seed_catalogue(session)
        with session.begin():
            second_result = seed_catalogue.seed_catalogue(session)

        self.assertEqual(first_result, (85, 0))
        self.assertEqual(second_result, (0, 85))
        self.assertEqual(self.catalogue_count(session), 85)

    def test_flush_failure_rolls_back_inserted_entries(self) -> None:
        session = self.create_catalogue_session()
        original_flush = session.flush

        def flush_then_fail(*args, **kwargs):
            original_flush(*args, **kwargs)
            raise RuntimeError("forced test failure after flush")

        with self.assertRaisesRegex(RuntimeError, "forced test failure"):
            with session.begin():
                with patch.object(session, "flush", side_effect=flush_then_fail):
                    seed_catalogue.seed_catalogue(session)

        self.assertEqual(self.catalogue_count(session), 0)

    def test_missing_catalogue_table_stops_without_creating_it(self) -> None:
        session = self.SessionLocal()
        self.addCleanup(session.close)

        with self.assertRaisesRegex(
            seed_catalogue.CatalogueTableMissingError,
            "equipment_catalogue table does not exist",
        ):
            with session.begin():
                seed_catalogue.seed_catalogue(session)

        self.assertFalse(inspect(self.engine).has_table("equipment_catalogue"))

    def test_approved_names_categories_and_sizes_match_frontend(self) -> None:
        repo_root = Path(__file__).resolve().parents[2]
        frontend_source = (
            repo_root / "frontend" / "src" / "api" / "equipmentCatalog.js"
        ).read_text(encoding="utf-8")
        category_block = frontend_source.split(
            "export const CANONICAL_EQUIPMENT_CATEGORIES = [", 1
        )[1].split("]", 1)[0]
        frontend_categories = tuple(re.findall(r"'([^']+)'", category_block))
        template_block = frontend_source.split(
            "export const EQUIPMENT_TYPE_TEMPLATES = [", 1
        )[1].split("\n]", 1)[0]
        frontend_entries = tuple(
            re.findall(
                r"\{ name: '([^']+)', category: '([^']+)', equipmentSize: '(Small|Medium|Large)'(?:, description: '[^']*')? \}",
                template_block,
            )
        )
        generated_entries = seed_catalogue._approved_catalogue_entries()

        self.assertEqual(len(APPROVED_EQUIPMENT_NAMES), 85)
        self.assertEqual(len(CANONICAL_EQUIPMENT_CATEGORIES), 8)
        self.assertEqual(frontend_categories, CANONICAL_EQUIPMENT_CATEGORIES)
        self.assertEqual(generated_entries, frontend_entries)
        self.assertEqual(
            Counter(size for _name, _category, size in generated_entries),
            Counter({"Small": 19, "Medium": 37, "Large": 29}),
        )


if __name__ == "__main__":
    unittest.main()

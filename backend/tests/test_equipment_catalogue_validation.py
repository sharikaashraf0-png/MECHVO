"""Database-free tests for approved equipment catalogue input validation."""

import unittest

from pydantic import ValidationError

from app.equipment_catalogue_constants import (
    APPROVED_EQUIPMENT_NAMES,
    CANONICAL_EQUIPMENT_CATEGORIES,
)
from app.schemas import EquipmentCatalogueCreate, EquipmentCatalogueUpdate


class EquipmentCatalogueValidationTests(unittest.TestCase):
    def test_backend_constants_have_expected_counts(self) -> None:
        self.assertEqual(len(APPROVED_EQUIPMENT_NAMES), 85)
        self.assertEqual(len(CANONICAL_EQUIPMENT_CATEGORIES), 8)

    def test_create_trims_name_and_normalizes_category_alias(self) -> None:
        entry = EquipmentCatalogueCreate(
            name="  Mini excavator  ",
            category="  medium equipment  ",
        )

        self.assertEqual(entry.name, "Mini excavator")
        self.assertEqual(entry.category, "Medium Construction Equipment")

    def test_telehandler_name_alias_normalizes_to_approved_canonical_name(self) -> None:
        created = EquipmentCatalogueCreate(
            name="  Telehandler ",
            category="Medium Construction Equipment",
        )
        updated = EquipmentCatalogueUpdate(name="TELEHANDLER")

        self.assertEqual(created.name, "Telescopic handler")
        self.assertEqual(updated.name, "Telescopic handler")
        self.assertEqual(len(APPROVED_EQUIPMENT_NAMES), 85)

    def test_update_trims_name_and_normalizes_canonical_category_case(self) -> None:
        entry = EquipmentCatalogueUpdate(
            name="  HYDRAULIC EXCAVATOR ",
            category=" large construction machinery ",
        )

        self.assertEqual(entry.name, "Hydraulic excavator")
        self.assertEqual(entry.category, "Large Construction Machinery")

    def test_create_rejects_unapproved_name(self) -> None:
        with self.assertRaises(ValidationError) as raised:
            EquipmentCatalogueCreate(
                name="Unapproved machine",
                category="Small Equipment & Tools",
            )

        self.assertIn("85 approved equipment names", str(raised.exception))

    def test_update_rejects_unapproved_name(self) -> None:
        with self.assertRaises(ValidationError) as raised:
            EquipmentCatalogueUpdate(name="Unapproved machine")

        self.assertIn("85 approved equipment names", str(raised.exception))

    def test_create_rejects_unapproved_category(self) -> None:
        with self.assertRaises(ValidationError) as raised:
            EquipmentCatalogueCreate(
                name="Mini excavator",
                category="Unapproved category",
            )

        self.assertIn("8 canonical equipment categories", str(raised.exception))

    def test_update_rejects_unapproved_category(self) -> None:
        with self.assertRaises(ValidationError) as raised:
            EquipmentCatalogueUpdate(category="Unapproved category")

        self.assertIn("8 canonical equipment categories", str(raised.exception))


if __name__ == "__main__":
    unittest.main()

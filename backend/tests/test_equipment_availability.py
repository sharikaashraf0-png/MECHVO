"""Unit tests for calculated physical-equipment availability precedence."""

import unittest

from app.equipment_availability import calculated_availability_status


class CalculatedAvailabilityTests(unittest.TestCase):
    def test_active_started_rental_overrides_an_available_stored_status(self) -> None:
        self.assertEqual(calculated_availability_status("available", True), "rented")

    def test_confirmed_return_clears_stale_rented_status(self) -> None:
        self.assertEqual(calculated_availability_status("rented", False), "available")

    def test_maintenance_takes_priority_over_an_active_rental(self) -> None:
        self.assertEqual(calculated_availability_status("maintenance", True), "maintenance")

    def test_other_non_rented_statuses_are_preserved(self) -> None:
        self.assertEqual(calculated_availability_status("unavailable", False), "unavailable")


if __name__ == "__main__":
    unittest.main()

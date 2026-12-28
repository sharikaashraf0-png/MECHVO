"""Deterministic task routing keeps Gemini recommendations task-specific."""

import unittest

from app.customer_assistant import CustomerAssistantTurn, _match_equipment_task


class CustomerAssistantMatchingTests(unittest.TestCase):
    def match(self, message: str) -> dict[str, object]:
        return _match_equipment_task(message, [])

    def test_gardening_without_a_specific_job_asks_one_clarifying_question(self) -> None:
        result = self.match("I want to prepare my garden for landscaping.")
        self.assertEqual(result["equipment_names"], ())
        self.assertEqual(
            result["follow_up"],
            "For the garden, do you need to prepare soil, remove grass, trim hedges, or clear trees?",
        )

    def test_lawn_cutting_matches_only_lawn_care_equipment(self) -> None:
        result = self.match("I want to cut grass on my land.")
        self.assertEqual(result["equipment_names"], ("Commercial lawn mower", "Grass trimmer"))
        self.assertIsNone(result["follow_up"])

    def test_excavation_matches_relevant_excavators(self) -> None:
        result = self.match("I need to dig a foundation for a building.")
        self.assertEqual(
            result["equipment_names"],
            ("Mini excavator", "Backhoe loader", "Hydraulic excavator", "Crawler excavator"),
        )

    def test_unspecified_tree_removal_asks_which_part_of_the_work(self) -> None:
        result = self.match("I need equipment for tree removal.")
        self.assertEqual(result["equipment_names"], ())
        self.assertIn("stump", result["follow_up"].lower())

    def test_specific_stump_removal_matches_stump_grinder(self) -> None:
        result = self.match("I need to remove a tree stump.")
        self.assertEqual(result["equipment_names"], ("Stump grinder",))

    def test_road_construction_matches_only_road_equipment(self) -> None:
        result = self.match("We are doing road construction.")
        self.assertEqual(
            result["equipment_names"],
            ("Road roller", "Asphalt paver", "Motor grader", "Plate compactor"),
        )

    def test_road_surface_compaction_matches_rollers_and_compactors(self) -> None:
        result = self.match("I need to compact a road surface.")
        self.assertEqual(
            result["equipment_names"],
            ("Road roller", "Soil compactor", "Plate compactor", "Walk-behind roller"),
        )

    def test_road_rolling_matches_road_compaction(self) -> None:
        result = self.match("We need road rolling after paving.")
        self.assertEqual(result["task_key"], "road_compaction")

    def test_task_relevance_excludes_an_explicit_but_unrelated_machine(self) -> None:
        result = self.match("I need a bulldozer for lawn cutting.")
        self.assertEqual(result["equipment_names"], ("Commercial lawn mower", "Grass trimmer"))
        self.assertNotIn("Bulldozer", result["equipment_names"])

    def test_gardening_clarification_followed_by_grass_cutting_is_a_resolved_task(self) -> None:
        history = [CustomerAssistantTurn(role="user", content="I need help with my garden.")]
        result = _match_equipment_task("I want to cut grass on my land.", history)
        self.assertEqual(result["equipment_names"], ("Commercial lawn mower", "Grass trimmer"))
        self.assertIsNone(result["follow_up"])
        self.assertFalse(result["conversation_reset"])

    def test_new_road_task_overrides_stale_stump_task_history(self) -> None:
        history = [CustomerAssistantTurn(role="user", content="I need to remove a tree stump.")]
        result = _match_equipment_task("I need to compact a road surface.", history)
        self.assertEqual(result["task_key"], "road_compaction")
        self.assertEqual(result["equipment_names"][0], "Road roller")
        self.assertEqual(result["history"], [])
        self.assertTrue(result["conversation_reset"])

    def test_new_stump_task_overrides_stale_road_task_history(self) -> None:
        history = [CustomerAssistantTurn(role="user", content="We are compacting a road surface.")]
        result = _match_equipment_task("I need stump removal.", history)
        self.assertEqual(result["task_key"], "stump_removal")
        self.assertEqual(result["equipment_names"], ("Stump grinder",))
        self.assertEqual(result["history"], [])
        self.assertTrue(result["conversation_reset"])

    def test_unrelated_unclear_task_does_not_guess_equipment(self) -> None:
        result = self.match("I need help with a project.")
        self.assertEqual(result["equipment_names"], ())
        self.assertTrue(result["follow_up"])

    def test_greetings_thanks_and_capability_questions_are_normal_conversation(self) -> None:
        for message in ("Hi", "Thank you", "What can you do?"):
            with self.subTest(message=message):
                result = self.match(message)
                self.assertTrue(result["social"])
                self.assertIsNone(result["follow_up"])

    def test_follow_up_questions_inherit_only_the_previous_relevant_task(self) -> None:
        history = [
            CustomerAssistantTurn(role="user", content="I need to compact a road surface."),
            CustomerAssistantTurn(role="assistant", content="A Road roller is available; a Plate compactor is enquiry only."),
        ]
        cases = (
            ("It is a small residential road.", "task_detail"),
            ("Which one is cheaper?", "comparison"),
            ("Is it available?", "availability"),
        )
        for message, _kind in cases:
            with self.subTest(message=message):
                result = _match_equipment_task(message, history)
                self.assertEqual(result["task_key"], "road_compaction")
                self.assertEqual(result["equipment_names"][0], "Road roller")
                self.assertIsNone(result["follow_up"])
                self.assertEqual(result["history"], history)


if __name__ == "__main__":
    unittest.main()

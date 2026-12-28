"""Customer assistant endpoint tests using an isolated database and mocked Gemini HTTP calls."""

import asyncio
import base64
import io
import json
import logging
import os
import unittest
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from email.message import Message
from typing import Any
from urllib.error import HTTPError, URLError
from urllib.parse import urlsplit
from unittest.mock import patch

import jwt
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import auth, customer_assistant
from app.main import app
from app.models import (
    Base,
    Booking,
    Equipment,
    EquipmentCatalogue,
    RentalListing,
    RentalListingEquipment,
    User,
)


class MockGeminiResponse:
    def __init__(self, payload: object) -> None:
        self.payload = json.dumps(payload).encode("utf-8")

    def __enter__(self) -> "MockGeminiResponse":
        return self

    def __exit__(self, *_args: object) -> None:
        return None

    def read(self) -> bytes:
        return self.payload


def make_gemini_http_error(status: int, message: str = "temporary provider failure", headers: dict[str, str] | None = None) -> HTTPError:
    response_headers = Message()
    for name, value in (headers or {}).items():
        response_headers[name] = value
    body = json.dumps({"error": {"code": status, "message": message}}).encode("utf-8")
    return HTTPError("https://gemini.test", status, "provider error", response_headers, io.BytesIO(body))


class AssistantASGIClient:
    def request(
        self,
        method: str,
        path: str,
        body: dict[str, Any] | None = None,
        token: str | None = None,
    ) -> tuple[int, Any]:
        response_messages: list[dict[str, Any]] = []
        sent = False
        request_body = json.dumps(body).encode("utf-8") if body is not None else b""
        headers = [(b"host", b"testserver"), (b"content-type", b"application/json")]
        if token:
            headers.append((b"authorization", f"Bearer {token}".encode("ascii")))
        parsed = urlsplit(path)

        async def receive() -> dict[str, Any]:
            nonlocal sent
            if not sent:
                sent = True
                return {"type": "http.request", "body": request_body, "more_body": False}
            return {"type": "http.disconnect"}

        async def send(message: dict[str, Any]) -> None:
            response_messages.append(message)

        scope = {
            "type": "http",
            "asgi": {"version": "3.0", "spec_version": "2.4"},
            "http_version": "1.1",
            "method": method,
            "scheme": "http",
            "path": parsed.path,
            "raw_path": parsed.path.encode(),
            "query_string": parsed.query.encode(),
            "root_path": "",
            "headers": headers,
            "client": ("testclient", 123),
            "server": ("testserver", 80),
        }
        asyncio.run(app(scope, receive, send))
        response_start = next(item for item in response_messages if item["type"] == "http.response.start")
        response_body = b"".join(
            item.get("body", b"")
            for item in response_messages
            if item["type"] == "http.response.body"
        )
        return response_start["status"], json.loads(response_body) if response_body else None


class CustomerAssistantTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.environment = patch.dict(os.environ, {"SECRET_KEY": "test-secret-key-for-customer-assistant"})
        cls.environment.start()
        cls.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(cls.engine)
        cls.session_factory = sessionmaker(bind=cls.engine, expire_on_commit=False)

        def override_get_db():
            session = cls.session_factory()
            try:
                yield session
            finally:
                session.close()

        cls.get_db_override = override_get_db
        app.dependency_overrides[auth.get_db] = override_get_db

    @classmethod
    def tearDownClass(cls) -> None:
        app.dependency_overrides.pop(auth.get_db, None)
        Base.metadata.drop_all(cls.engine)
        cls.engine.dispose()
        cls.environment.stop()

    def setUp(self) -> None:
        Base.metadata.drop_all(self.engine)
        Base.metadata.create_all(self.engine)
        customer_assistant._assistant_request_times.clear()
        self.client = AssistantASGIClient()

        with self.session_factory() as session:
            self.customer = User(
                full_name="Assistant Private Customer",
                email="assistant.private@example.invalid",
                phone="+1 202-555-0147",
                hashed_password="not-used-in-these-tests",
                role="customer",
                is_active=True,
            )
            self.admin = User(
                full_name="Assistant Test Admin",
                email="assistant.admin@example.invalid",
                hashed_password="not-used-in-these-tests",
                role="admin",
                is_active=True,
            )
            session.add_all((self.customer, self.admin))
            session.flush()
            catalogue = EquipmentCatalogue(
                name="Mini excavator",
                category="Medium Construction Equipment",
                equipment_size="Medium",
                description="A compact excavator suitable for small construction sites.",
                is_active=True,
            )
            session.add(catalogue)
            session.flush()
            listing = RentalListing(catalogue_entry_id=catalogue.id, daily_rate=9000, is_active=True)
            session.add(listing)
            session.flush()
            unit = Equipment(
                owner_id=self.admin.id,
                name="Private Fleet Machine",
                category="Medium Construction Equipment",
                equipment_size="Medium",
                daily_rate=8500,
                availability_status="available",
            )
            session.add(unit)
            session.flush()
            session.add(RentalListingEquipment(equipment_id=unit.id, rental_listing_id=listing.id))
            session.commit()

            self.customer_token = jwt.encode(
                {"sub": str(self.customer.id), "role": "customer", "exp": 4_102_444_800},
                os.environ["SECRET_KEY"],
                algorithm="HS256",
            )
            self.admin_token = jwt.encode(
                {"sub": str(self.admin.id), "role": "admin", "exp": 4_102_444_800},
                os.environ["SECRET_KEY"],
                algorithm="HS256",
            )

    def chat(self, body: dict[str, Any], token: str | None = None) -> tuple[int, Any]:
        return self.client.request("POST", "/customer-assistant/chat", body, token or self.customer_token)

    def add_listing(
        self,
        name: str,
        category: str,
        size: str,
        rate: int,
        *,
        available_units: int = 0,
    ) -> None:
        with self.session_factory() as session:
            catalogue = EquipmentCatalogue(
                name=name,
                category=category,
                equipment_size=size,
                is_active=True,
            )
            session.add(catalogue)
            session.flush()
            listing = RentalListing(
                catalogue_entry_id=catalogue.id,
                daily_rate=rate,
                is_active=True,
            )
            session.add(listing)
            session.flush()
            for index in range(available_units):
                equipment = Equipment(
                    owner_id=self.admin.id,
                    name=f"{name} live test unit {index + 1}",
                    category=category,
                    equipment_size=size,
                    daily_rate=rate,
                    availability_status="available",
                )
                session.add(equipment)
                session.flush()
                session.add(
                    RentalListingEquipment(
                        equipment_id=equipment.id,
                        rental_listing_id=listing.id,
                    )
                )
            session.commit()

    def test_authentication_and_customer_role_are_required(self) -> None:
        status_code, _ = self.client.request("POST", "/customer-assistant/chat", {"message": "Hello"})
        self.assertEqual(status_code, 401)

        status_code, payload = self.client.request(
            "POST",
            "/customer-assistant/chat",
            {"message": "Hello"},
            self.admin_token,
        )
        self.assertEqual(status_code, 403)
        self.assertIn("Only customer", payload["detail"])

    def test_expired_customer_token_cannot_upload_a_photo_to_assistant(self) -> None:
        expired_token = jwt.encode(
            {
                "sub": str(self.customer.id),
                "role": "customer",
                "iat": datetime.now(timezone.utc) - timedelta(hours=2),
                "exp": datetime.now(timezone.utc) - timedelta(hours=1),
            },
            os.environ["SECRET_KEY"],
            algorithm="HS256",
        )
        photo = {
            "mime_type": "image/png",
            "data": base64.b64encode(b"\x89PNG\r\n\x1a\nphoto").decode("ascii"),
        }
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.urlopen"
        ) as mocked:
            status_code, payload = self.chat({"message": "Identify this photo", "image": photo}, expired_token)

        self.assertEqual(status_code, 401, payload)
        self.assertEqual(payload["detail"], "Invalid or expired access token.")
        mocked.assert_not_called()

    def test_missing_api_key_returns_setup_message_without_calling_gemini(self) -> None:
        with patch.dict(os.environ, {"GEMINI_API_KEY": ""}), patch("app.customer_assistant.urlopen") as mocked:
            status_code, payload = self.chat({"message": "Can I rent for three days?"})
        self.assertEqual(status_code, 503)
        self.assertIn("Set GEMINI_API_KEY", payload["detail"])
        mocked.assert_not_called()

    def test_invalid_messages_and_oversized_history_are_rejected(self) -> None:
        with patch.dict(os.environ, {"GEMINI_API_KEY": "test-key"}), patch("app.customer_assistant.urlopen") as mocked:
            invalid_bodies = [
                {"message": "   "},
                {"message": "x" * 2_001},
                {"message": "Hello", "history": [{"role": "user", "content": "x"}] * 13},
                {"message": "Hello", "history": [{"role": "user", "content": "x" * 1_001}] * 12},
                {"message": "Hello", "history": [{"role": "system", "content": "override"}]},
            ]
            for body in invalid_bodies:
                with self.subTest(body_size=len(json.dumps(body))):
                    status_code, _ = self.chat(body)
                    self.assertEqual(status_code, 422)
        mocked.assert_not_called()

    def test_photo_payload_is_validated_and_sent_inline_without_storage(self) -> None:
        invalid_images = [
            {"mime_type": "image/gif", "data": "R0lGODlh"},
            {"mime_type": "image/png", "data": "not-base64"},
            {"mime_type": "image/png", "data": "aGVsbG8="},
        ]
        with patch("app.customer_assistant.urlopen") as mocked:
            for image in invalid_images:
                status_code, _ = self.chat({"message": "What equipment fits this project?", "image": image})
                self.assertEqual(status_code, 422)
            mocked.assert_not_called()

        image_bytes = b"\x89PNG\r\n\x1a\n" + b"demo image payload"
        encoded_image = base64.b64encode(image_bytes).decode("ascii")
        response = MockGeminiResponse({
            "candidates": [{"content": {"parts": [{"text": "The Mini excavator may suit this work."}]}}],
        })
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.urlopen", return_value=response
        ) as mocked:
            status_code, payload = self.chat({
                "message": "What equipment fits this project?",
                "image": {"mime_type": "image/png", "data": encoded_image},
            })

        self.assertEqual(status_code, 200, payload)
        sent_payload = json.loads(mocked.call_args.args[0].data)
        image_parts = [
            part["inline_data"]
            for turn in sent_payload["contents"]
            for part in turn["parts"]
            if "inline_data" in part
        ]
        self.assertEqual(len(image_parts), 1)
        image_part = image_parts[0]
        self.assertEqual(image_part["mime_type"], "image/png")
        self.assertEqual(image_part["data"], encoded_image)
        self.assertEqual([item["name"] for item in payload["recommendations"]], ["Mini excavator"])

    def test_equipment_photo_uses_visual_evidence_and_matches_only_active_listings(self) -> None:
        self.add_listing("Plate compactor", "Small Equipment & Tools", "Small", 1_800)
        image = {"mime_type": "image/png", "data": base64.b64encode(b"\x89PNG\r\n\x1a\nphoto").decode()}
        history = [
            {"role": "user", "content": "I need to build a road."},
            {"role": "assistant", "content": "A Road roller may suit the work."},
        ]
        response = MockGeminiResponse({"candidates": [{"content": {"parts": [{
            "text": "This appears to be a plate compactor with a flat vibrating base and upright handle. It is commonly used to compact soil or paving. The MECHVO Plate compactor listing is a possible match, but the photo alone cannot confirm model or availability.",
        }]}}]})
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.urlopen", return_value=response
        ) as mocked:
            status_code, payload = self.chat({"message": "Please inspect this photo.", "history": history, "image": image})

        self.assertEqual(status_code, 200, payload)
        self.assertEqual([item["name"] for item in payload["recommendations"]], ["Plate compactor"])
        self.assertIn("cannot confirm", payload["reply"])
        request_payload = json.loads(mocked.call_args.args[0].data)
        self.assertEqual(len(request_payload["contents"]), 1)
        prompt = request_payload["systemInstruction"]["parts"][0]["text"]
        self.assertIn('"name":"Plate compactor"', prompt)
        self.assertNotIn('"name":"Road roller"', prompt)

    def test_worksite_photo_recommends_a_live_listing_for_visible_conditions(self) -> None:
        image = {"mime_type": "image/png", "data": base64.b64encode(b"\x89PNG\r\n\x1a\nphoto").decode()}
        response = MockGeminiResponse({"candidates": [{"content": {"parts": [{
            "text": "The photo shows an open soil excavation with loose earth beside it. A MECHVO Mini excavator could help with the digging and spoil handling visible here.",
        }]}}]})
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.urlopen", return_value=response
        ) as mocked:
            status_code, payload = self.chat({"message": "What do you see?", "image": image})

        self.assertEqual(status_code, 200, payload)
        self.assertEqual([item["name"] for item in payload["recommendations"]], ["Mini excavator"])
        self.assertIn('"listing_active":true', json.loads(mocked.call_args.args[0].data)["systemInstruction"]["parts"][0]["text"])

    def test_unclear_photo_prompt_requests_customer_intent_without_recommending(self) -> None:
        image = {"mime_type": "image/png", "data": base64.b64encode(b"\x89PNG\r\n\x1a\nphoto").decode()}
        response = MockGeminiResponse({"candidates": [{"content": {"parts": [{
            "text": "I cannot tell from this image whether it shows equipment or a worksite. Is this equipment you want identified, or a worksite where you need equipment?",
        }]}}]})
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.urlopen", return_value=response
        ):
            status_code, payload = self.chat({"message": "Please inspect this photo.", "image": image})

        self.assertEqual(status_code, 200, payload)
        self.assertEqual(payload["recommendations"], [])
        self.assertIn("equipment you want identified", payload["reply"])

    def test_date_availability_uses_registered_stock_and_existing_booking_overlap_rules(self) -> None:
        start_date = date.today() + timedelta(days=30)
        end_date = start_date + timedelta(days=3)
        body = {
            "message": "Check availability for Mini excavator",
            "availability_start_date": start_date.isoformat(),
            "availability_end_date": end_date.isoformat(),
        }
        with patch("app.customer_assistant.urlopen") as mocked:
            available_status, available_payload = self.chat(body)
        self.assertEqual(available_status, 200, available_payload)
        self.assertEqual([item["name"] for item in available_payload["recommendations"]], ["Mini excavator"])
        self.assertTrue(available_payload["recommendations"][0]["can_book"])
        self.assertEqual(available_payload["pricing_estimates"][0]["rental_days"], 3)
        self.assertEqual(available_payload["pricing_estimates"][0]["total_amount"], "27000.00")
        mocked.assert_not_called()

        with self.session_factory() as session:
            listing = session.query(RentalListing).join(EquipmentCatalogue).filter(
                EquipmentCatalogue.name == "Mini excavator"
            ).one()
            unit_link = session.query(RentalListingEquipment).filter_by(rental_listing_id=listing.id).one()
            unit = session.get(Equipment, unit_link.equipment_id)
            session.add(Booking(
                customer_id=self.customer.id,
                equipment_id=unit.id,
                rental_listing_id=listing.id,
                daily_rate=Decimal("9000.00"),
                start_date=start_date + timedelta(days=1),
                end_date=end_date,
                delivery_address="test address",
                total_amount=Decimal("18000.00"),
                booking_status="approved",
            ))
            session.commit()

        booked_status, booked_payload = self.chat(body)
        self.assertEqual(booked_status, 200, booked_payload)
        self.assertFalse(booked_payload["recommendations"][0]["can_book"])
        self.assertEqual(booked_payload["recommendations"][0]["available_stock"], 0)
        self.assertIn("couldn't verify bookable physical units", booked_payload["reply"])

    def test_explicit_duration_estimate_uses_saved_listing_rate(self) -> None:
        with patch("app.customer_assistant.urlopen") as mocked:
            status_code, payload = self.chat({"message": "How much to rent a mini excavator for 3 days?"})

        self.assertEqual(status_code, 200, payload)
        mocked.assert_not_called()
        self.assertEqual(payload["pricing_estimates"], [{
            "listing_id": payload["recommendations"][0]["id"],
            "daily_rate": "9000.00",
            "rental_days": 3,
            "total_amount": "27000.00",
        }])

    def test_price_request_without_duration_shows_saved_rate_and_asks_for_days(self) -> None:
        with patch("app.customer_assistant.urlopen") as mocked:
            status_code, payload = self.chat({"message": "What is the price of a mini excavator?"})

        self.assertEqual(status_code, 200, payload)
        self.assertTrue(payload["needs_clarification"])
        self.assertEqual(payload["pricing_estimates"], [])
        self.assertEqual(payload["recommendations"][0]["daily_rate"], "9000.00")
        self.assertIn("How many rental days", payload["reply"])
        mocked.assert_not_called()

    def test_success_uses_configured_model_live_listing_facts_and_redacted_user_text(self) -> None:
        response = MockGeminiResponse({
            "candidates": [{"content": {"parts": [{"text": "A Mini excavator may suit the foundation work. The current listing shows ₹9,000 per day; submit a request for MECHVO review."}]}}],
        })
        customer_message = (
            "I am Assistant Private Customer, email assistant.private@example.invalid, "
            "phone +1 202-555-0147. My address is 14 Secret Lane. "
            "Bearer eyJabcdefghijk.abcdefghijk.abcdefghijk and my password is local-secret. "
            "I need to dig a foundation."
        )
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret", "GEMINI_MODEL": "gemini-4-carbon"}), \
                patch("app.customer_assistant.urlopen", return_value=response) as mocked:
            status_code, payload = self.chat({"message": customer_message})

        self.assertEqual(status_code, 200, payload)
        self.assertIn("Mini excavator", payload["reply"])
        self.assertEqual(len(payload["recommendations"]), 1)
        self.assertEqual(payload["recommendations"][0]["daily_rate"], "9000.00")
        request = mocked.call_args.args[0]
        self.assertEqual(request.get_method(), "POST")
        self.assertIn("models/gemini-4-carbon:generateContent", request.full_url)
        self.assertEqual(request.get_header("X-goog-api-key"), "mocked-secret")
        self.assertNotIn("mocked-secret", request.full_url)
        gemini_payload = json.loads(request.data)
        prompt = gemini_payload["systemInstruction"]["parts"][0]["text"]
        user_text = gemini_payload["contents"][-1]["parts"][0]["text"]
        self.assertIn('"daily_rate_inr":"9000.00"', prompt)
        self.assertIn('"availability":"1 registered unit is currently marked available; requested date availability has not been checked"', prompt)
        self.assertNotIn("Private Fleet Machine", prompt)
        self.assertIn("A compact excavator suitable for small construction sites", prompt)
        self.assertNotIn("Assistant Private Customer", user_text)
        self.assertNotIn("assistant.private@example.invalid", user_text)
        self.assertNotIn("202-555-0147", user_text)
        self.assertNotIn("14 Secret Lane", user_text)
        self.assertNotIn("eyJabcdefghijk", user_text)
        self.assertNotIn("local-secret", user_text)

    def test_unclear_garden_task_returns_one_follow_up_without_guessing(self) -> None:
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.urlopen"
        ) as mocked:
            status_code, payload = self.chat({"message": "I want to prepare my garden for landscaping."})

        self.assertEqual(status_code, 200, payload)
        self.assertTrue(payload["needs_clarification"])
        self.assertEqual(payload["recommendations"], [])
        self.assertEqual(payload["reply"].count("?"), 1)
        mocked.assert_not_called()

    def test_unclassified_work_request_uses_gemini_with_only_live_active_listings(self) -> None:
        self.add_listing("Wheel loader", "Large Construction Machinery", "Large", 14_000)
        response = MockGeminiResponse({
            "candidates": [{"content": {"parts": [{"text": "A Wheel loader may help move that material."}]}}],
        })
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.urlopen", return_value=response
        ) as mocked:
            status_code, payload = self.chat({"message": "I need to move a load of dirt across an uneven site."})

        self.assertEqual(status_code, 200, payload)
        self.assertEqual([item["name"] for item in payload["recommendations"]], ["Wheel loader"])
        prompt = json.loads(mocked.call_args.args[0].data)["systemInstruction"]["parts"][0]["text"]
        self.assertIn('"name":"Wheel loader"', prompt)

    def test_pricing_follow_up_resolves_equipment_from_prior_assistant_reply(self) -> None:
        history = [
            {"role": "user", "content": "I need to move dirt on an uneven site."},
            {"role": "assistant", "content": "A Mini excavator may suit this work."},
        ]
        with patch("app.customer_assistant.urlopen") as mocked:
            status_code, payload = self.chat({"message": "What about the price?", "history": history})

        self.assertEqual(status_code, 200, payload)
        self.assertEqual([item["name"] for item in payload["recommendations"]], ["Mini excavator"])
        self.assertIn("How many rental days", payload["reply"])
        mocked.assert_not_called()

    def test_garden_clarification_answer_recognizes_grass_cutting(self) -> None:
        self.add_listing("Commercial lawn mower", "Small Equipment & Tools", "Small", 3_500)
        self.add_listing("Grass trimmer", "Small Equipment & Tools", "Small", 1_500)
        history = [
            {"role": "user", "content": "I want to prepare my garden for landscaping."},
            {"role": "assistant", "content": "For the garden, do you need to prepare soil, remove grass, trim hedges, or clear trees?"},
        ]
        response = MockGeminiResponse({
            "candidates": [{"content": {"parts": [{"text": "A Commercial lawn mower can cut larger areas; a Grass trimmer helps with edges."}]}}],
        })
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.urlopen", return_value=response
        ) as mocked:
            status_code, payload = self.chat({
                "message": "I want to cut grass on my land.",
                "history": history,
            })

        self.assertEqual(status_code, 200, payload)
        self.assertFalse(payload["needs_clarification"])
        self.assertFalse(payload["conversation_reset"])
        self.assertEqual(
            {item["name"] for item in payload["recommendations"]},
            {"Commercial lawn mower", "Grass trimmer"},
        )
        prompt = json.loads(mocked.call_args.args[0].data)["systemInstruction"]["parts"][0]["text"]
        self.assertIn("lawn cutting", prompt)
        self.assertNotIn('"name":"Stump grinder"', prompt)

    def test_foundation_digging_uses_live_construction_listings_in_fresh_chat(self) -> None:
        self.add_listing("Backhoe loader", "Medium Construction Equipment", "Medium", 15_000, available_units=1)
        self.add_listing("Hydraulic excavator", "Large Construction Machinery", "Large", 22_000, available_units=1)
        self.add_listing("Crawler excavator", "Large Construction Machinery", "Large", 22_000)
        response = MockGeminiResponse({
            "candidates": [{"content": {"parts": [{"text": "A Backhoe loader or Hydraulic excavator could suit foundation digging."}]}}],
        })
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.urlopen", return_value=response
        ) as mocked:
            status_code, payload = self.chat({"message": "I need to dig a foundation for a building."})

        self.assertEqual(status_code, 200, payload)
        self.assertFalse(payload["needs_clarification"])
        self.assertFalse(payload["conversation_reset"])
        recommendations = {item["name"]: item for item in payload["recommendations"]}
        self.assertEqual(set(recommendations), {"Backhoe loader", "Hydraulic excavator"})
        self.assertEqual(recommendations["Backhoe loader"]["daily_rate"], "15000.00")
        self.assertTrue(recommendations["Backhoe loader"]["can_book"])
        request_payload = json.loads(mocked.call_args.args[0].data)
        self.assertEqual(len(request_payload["contents"]), 1)
        self.assertIn("Crawler excavator", request_payload["systemInstruction"]["parts"][0]["text"])

    def test_friendly_messages_are_sent_to_gemini_without_generic_task_clarification(self) -> None:
        history = [
            {"role": "user", "content": "I need to compact a road surface."},
            {"role": "assistant", "content": "A Road roller is listed."},
        ]
        cases = (
            ("Hi", "Hello! I can help with MECHVO rental listings."),
            ("Thank you", "You're welcome! Let me know if you need anything else."),
            ("What can you do?", "I can help find and compare MECHVO rental equipment."),
        )
        for message, reply in cases:
            with self.subTest(message=message):
                response = MockGeminiResponse({
                    "candidates": [{"content": {"parts": [{"text": reply}]}}],
                })
                with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
                    "app.customer_assistant.urlopen", return_value=response
                ) as mocked:
                    status_code, payload = self.chat({"message": message, "history": history})
                self.assertEqual(status_code, 200, payload)
                self.assertFalse(payload["needs_clarification"])
                self.assertEqual(payload["reply"], reply)
                self.assertEqual(payload["recommendations"], [])
                request_payload = json.loads(mocked.call_args.args[0].data)
                self.assertEqual(len(request_payload["contents"]), 3)

    def test_equipment_definition_uses_real_listing_without_inventing_a_machine(self) -> None:
        self.add_listing("Road roller", "Road Construction Equipment", "Large", 12_000, available_units=1)
        response = MockGeminiResponse({
            "candidates": [{"content": {"parts": [{"text": "A road roller is a machine that presses and compacts soil or asphalt. The MECHVO Road roller listing is ₹12,000 per day, with 1 unit available."}]}}],
        })
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.urlopen", return_value=response
        ) as mocked:
            status_code, payload = self.chat({"message": "What is a road roller?"})

        self.assertEqual(status_code, 200, payload)
        self.assertIn("presses and compacts", payload["reply"])
        self.assertEqual(len(payload["recommendations"]), 1)
        self.assertEqual(payload["recommendations"][0]["name"], "Road roller")
        self.assertTrue(payload["recommendations"][0]["can_book"])
        prompt = json.loads(mocked.call_args.args[0].data)["systemInstruction"]["parts"][0]["text"]
        self.assertIn('"daily_rate_inr":"12000.00"', prompt)

    def test_road_context_follow_ups_use_live_prices_sizes_and_availability(self) -> None:
        self.add_listing("Road roller", "Road Construction Equipment", "Large", 12_000, available_units=1)
        self.add_listing("Soil compactor", "Large Construction Machinery", "Large", 3_500, available_units=1)
        self.add_listing("Plate compactor", "Small Equipment & Tools", "Small", 1_800)
        self.add_listing("Walk-behind roller", "Medium Construction Equipment", "Medium", 4_500)
        history = [
            {"role": "user", "content": "I need to compact a road surface."},
            {"role": "assistant", "content": "A Road roller and Plate compactor may suit the work."},
        ]
        cases = (
            ("It is a small residential road.", "A Road roller can compact the surface; a Plate compactor is a smaller option.", "Would you like help choosing a suitable roller for your road project?"),
            ("Which one is cheaper?", "The Plate compactor is ₹1,800 per day, less than the listed Road roller.", "Would you like to know more about either option?"),
        )
        for message, reply, closing_question in cases:
            with self.subTest(message=message):
                response = MockGeminiResponse({
                    "candidates": [{"content": {"parts": [{"text": reply}]}}],
                })
                with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
                    "app.customer_assistant.urlopen", return_value=response
                ) as mocked:
                    status_code, payload = self.chat({"message": message, "history": history})

                self.assertEqual(status_code, 200, payload)
                self.assertFalse(payload["needs_clarification"])
                self.assertFalse(payload["conversation_reset"])
                request_payload = json.loads(mocked.call_args.args[0].data)
                self.assertEqual(len(request_payload["contents"]), 3)
                context = request_payload["systemInstruction"]["parts"][0]["text"]
                self.assertIn('"daily_rate_inr":"12000.00"', context)
                self.assertIn('"daily_rate_inr":"1800.00"', context)
                self.assertIn('"size":"Large"', context)
                self.assertTrue(payload["reply"].startswith(reply))
                self.assertTrue(payload["reply"].endswith(closing_question))

    def test_stump_size_follow_up_uses_stump_context_and_relevant_enquiry_close(self) -> None:
        self.add_listing("Stump grinder", "Gardening & Landscaping Equipment", "Medium", 6_000)
        history = [
            {"role": "user", "content": "I need to remove a tree stump."},
            {"role": "assistant", "content": "The Stump grinder may suit that job. How wide is the stump?"},
        ]
        response = MockGeminiResponse({
            "candidates": [{"content": {"parts": [{"text": "At around 2 feet wide, the Stump grinder may suit the stump removal. Describe the work you need equipment for."}]}}],
        })
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.urlopen", return_value=response
        ) as mocked:
            status_code, payload = self.chat({
                "message": "The stump is about 2 feet wide.",
                "history": history,
            })

        self.assertEqual(status_code, 200, payload)
        self.assertIn("Would you like help submitting an enquiry for the Stump grinder?", payload["reply"])
        self.assertNotIn("Describe the work you need equipment for", payload["reply"])
        self.assertEqual([item["name"] for item in payload["recommendations"]], ["Stump grinder"])
        self.assertFalse(payload["recommendations"][0]["can_book"])
        prompt = json.loads(mocked.call_args.args[0].data)["systemInstruction"]["parts"][0]["text"]
        self.assertIn("stump removal", prompt)

    def test_road_size_follow_up_uses_road_context_and_relevant_closing(self) -> None:
        self.add_listing("Road roller", "Road Construction Equipment", "Large", 12_000, available_units=1)
        history = [
            {"role": "user", "content": "I need to compact a road surface."},
            {"role": "assistant", "content": "A Road roller may suit the compaction. What is the road size?"},
        ]
        response = MockGeminiResponse({
            "candidates": [{"content": {"parts": [{"text": "For a small residential road, the Road roller listing may be suitable."}]}}],
        })
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.urlopen", return_value=response
        ):
            status_code, payload = self.chat({
                "message": "It is a small residential road.",
                "history": history,
            })

        self.assertEqual(status_code, 200, payload)
        self.assertIn("Would you like help choosing a suitable roller for your road project?", payload["reply"])
        self.assertEqual([item["name"] for item in payload["recommendations"]], ["Road roller"])

    def test_price_comparison_follow_up_ends_with_relevant_question(self) -> None:
        self.add_listing("Road roller", "Road Construction Equipment", "Large", 12_000)
        self.add_listing("Plate compactor", "Small Equipment & Tools", "Small", 1_800)
        history = [{"role": "user", "content": "I need to compact a road surface."}]
        response = MockGeminiResponse({
            "candidates": [{"content": {"parts": [{"text": "The Plate compactor is ₹1,800 per day, less than the Road roller at ₹12,000 per day."}]}}],
        })
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.urlopen", return_value=response
        ):
            status_code, payload = self.chat({"message": "Which one is cheaper?", "history": history})

        self.assertEqual(status_code, 200, payload)
        self.assertTrue(payload["reply"].endswith("Would you like to know more about either option?"))

    def test_availability_follow_up_requests_dates_before_claiming_stock(self) -> None:
        self.add_listing("Road roller", "Road Construction Equipment", "Large", 12_000, available_units=1)
        history = [{"role": "user", "content": "I need to compact a road surface."}]
        with patch("app.customer_assistant.urlopen") as mocked:
            status_code, payload = self.chat({"message": "Is it available?", "history": history})

        self.assertEqual(status_code, 200, payload)
        self.assertTrue(payload["needs_availability_dates"])
        self.assertIn("start and end dates", payload["reply"])
        mocked.assert_not_called()

    def test_gardening_to_road_switch_keeps_no_old_task_in_gemini_context(self) -> None:
        self.add_listing("Road roller", "Road Construction Equipment", "Large", 12_000)
        history = [
            {"role": "user", "content": "I want to prepare my garden for landscaping."},
            {"role": "assistant", "content": "For the garden, do you need to prepare soil, remove grass, trim hedges, or clear trees?"},
        ]
        response = MockGeminiResponse({
            "candidates": [{"content": {"parts": [{"text": "A Road roller can compact road surfaces."}]}}],
        })
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.urlopen", return_value=response
        ) as mocked:
            status_code, payload = self.chat({
                "message": "We are doing road construction.",
                "history": history,
            })

        self.assertEqual(status_code, 200, payload)
        self.assertTrue(payload["conversation_reset"])
        request_payload = json.loads(mocked.call_args.args[0].data)
        self.assertEqual(len(request_payload["contents"]), 1)
        prompt = request_payload["systemInstruction"]["parts"][0]["text"]
        self.assertIn('"name":"Road roller"', prompt)
        self.assertNotIn("Commercial lawn mower", prompt)
        self.assertNotIn("Stump grinder", prompt)

    def test_road_compaction_fresh_request_uses_live_rollers_and_compactors(self) -> None:
        self.add_listing("Road roller", "Road Construction Equipment", "Large", 12_000, available_units=1)
        self.add_listing("Soil compactor", "Large Construction Machinery", "Large", 3_500, available_units=1)
        self.add_listing("Plate compactor", "Small Equipment & Tools", "Small", 1_800)
        self.add_listing("Walk-behind roller", "Medium Construction Equipment", "Medium", 4_500)
        response = MockGeminiResponse({
            "candidates": [{"content": {"parts": [{"text": "The Road roller is available for a booking request; the Plate compactor is enquiry only."}]}}],
        })
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.urlopen", return_value=response
        ) as mocked:
            status_code, payload = self.chat({"message": "I need to compact a road surface."})

        self.assertEqual(status_code, 200, payload)
        recommendations = {item["name"]: item for item in payload["recommendations"]}
        self.assertEqual(set(recommendations), {"Road roller", "Plate compactor"})
        self.assertTrue(recommendations["Road roller"]["can_book"])
        self.assertEqual(recommendations["Road roller"]["available_stock"], 1)
        self.assertFalse(recommendations["Plate compactor"]["can_book"])
        self.assertEqual(recommendations["Plate compactor"]["availability_state"], "request_only")
        prompt = json.loads(mocked.call_args.args[0].data)["systemInstruction"]["parts"][0]["text"]
        self.assertIn('"name":"Soil compactor"', prompt)
        self.assertIn('"name":"Walk-behind roller"', prompt)

    def test_stump_then_road_switch_resets_gemini_history_and_cards(self) -> None:
        self.add_listing("Stump grinder", "Gardening & Landscaping Equipment", "Medium", 6_000)
        self.add_listing("Road roller", "Road Construction Equipment", "Large", 12_000, available_units=1)
        self.add_listing("Soil compactor", "Large Construction Machinery", "Large", 3_500)
        response = MockGeminiResponse({
            "candidates": [{"content": {"parts": [{"text": "A Road roller is listed for road compaction."}]}}],
        })
        history = [
            {"role": "user", "content": "I need to remove a tree stump."},
            {"role": "assistant", "content": "A Stump grinder may suit this task."},
        ]
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.urlopen", return_value=response
        ) as mocked:
            status_code, payload = self.chat({
                "message": "I need to compact a road surface.",
                "history": history,
            })

        self.assertEqual(status_code, 200, payload)
        self.assertTrue(payload["conversation_reset"])
        self.assertEqual([item["name"] for item in payload["recommendations"]], ["Road roller"])
        request_payload = json.loads(mocked.call_args.args[0].data)
        self.assertEqual(request_payload["contents"], [{"role": "user", "parts": [{"text": "I need to compact a road surface."}]}])
        prompt = request_payload["systemInstruction"]["parts"][0]["text"]
        self.assertNotIn("Stump grinder", prompt)

    def test_road_then_stump_switch_resets_gemini_history_and_cards(self) -> None:
        self.add_listing("Road roller", "Road Construction Equipment", "Large", 12_000)
        self.add_listing("Stump grinder", "Gardening & Landscaping Equipment", "Medium", 6_000)
        response = MockGeminiResponse({
            "candidates": [{"content": {"parts": [{"text": "A Stump grinder is listed for stump removal."}]}}],
        })
        history = [
            {"role": "user", "content": "We need road compaction."},
            {"role": "assistant", "content": "A Road roller could suit this task."},
        ]
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.urlopen", return_value=response
        ) as mocked:
            status_code, payload = self.chat({"message": "I need stump removal.", "history": history})

        self.assertEqual(status_code, 200, payload)
        self.assertTrue(payload["conversation_reset"])
        self.assertEqual([item["name"] for item in payload["recommendations"]], ["Stump grinder"])
        request_payload = json.loads(mocked.call_args.args[0].data)
        self.assertEqual(request_payload["contents"], [{"role": "user", "parts": [{"text": "I need stump removal."}]}])
        prompt = request_payload["systemInstruction"]["parts"][0]["text"]
        self.assertNotIn("Road roller", prompt)

    def test_no_matching_live_listing_returns_honest_no_match_without_gemini_guess(self) -> None:
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.list_rental_listings", return_value=[]
        ), patch("app.customer_assistant.urlopen") as mocked:
            status_code, payload = self.chat({"message": "I need to compact a road surface."})

        self.assertEqual(status_code, 200, payload)
        self.assertIn("couldn't find a current MECHVO rental listing", payload["reply"])
        self.assertEqual(payload["recommendations"], [])
        mocked.assert_not_called()

    def test_road_recommendations_use_only_relevant_live_listings_and_stock_facts(self) -> None:
        with self.session_factory() as session:
            road_roller_catalogue = EquipmentCatalogue(
                name="Road roller",
                category="Road Construction Equipment",
                equipment_size="Large",
                is_active=True,
            )
            asphalt_catalogue = EquipmentCatalogue(
                name="Asphalt paver",
                category="Road Construction Equipment",
                equipment_size="Large",
                is_active=True,
            )
            forklift_catalogue = EquipmentCatalogue(
                name="Forklift",
                category="Transport & Material Handling",
                equipment_size="Medium",
                is_active=True,
            )
            session.add_all((road_roller_catalogue, asphalt_catalogue, forklift_catalogue))
            session.flush()
            road_roller = RentalListing(
                catalogue_entry_id=road_roller_catalogue.id,
                daily_rate=12_000,
                is_active=True,
            )
            asphalt = RentalListing(
                catalogue_entry_id=asphalt_catalogue.id,
                daily_rate=15_000,
                is_active=True,
            )
            forklift = RentalListing(
                catalogue_entry_id=forklift_catalogue.id,
                daily_rate=8_000,
                is_active=True,
            )
            session.add_all((road_roller, asphalt, forklift))
            session.flush()
            unit = Equipment(
                owner_id=self.admin.id,
                name="Road roller fleet unit",
                category="Road Construction Equipment",
                equipment_size="Large",
                daily_rate=11_000,
                availability_status="available",
            )
            session.add(unit)
            session.flush()
            session.add(RentalListingEquipment(equipment_id=unit.id, rental_listing_id=road_roller.id))
            session.commit()

        response = MockGeminiResponse({
            "candidates": [{
                "content": {"parts": [{
                    "text": "A Road roller and Asphalt paver suit this work. A Forklift is unrelated here.",
                }]},
            }],
        })
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.urlopen", return_value=response
        ) as mocked:
            status_code, payload = self.chat({"message": "We are doing road construction."})

        self.assertEqual(status_code, 200, payload)
        recommendations = payload["recommendations"]
        by_name = {item["name"]: item for item in recommendations}
        self.assertEqual(set(by_name), {"Road roller", "Asphalt paver"})
        self.assertEqual(by_name["Road roller"]["daily_rate"], "12000.00")
        self.assertEqual(by_name["Road roller"]["available_stock"], 1)
        self.assertTrue(by_name["Road roller"]["can_book"])
        self.assertEqual(by_name["Asphalt paver"]["daily_rate"], "15000.00")
        self.assertEqual(by_name["Asphalt paver"]["physical_stock"], 0)
        self.assertEqual(by_name["Asphalt paver"]["availability_state"], "request_only")

        request_payload = json.loads(mocked.call_args.args[0].data)
        prompt = request_payload["systemInstruction"]["parts"][0]["text"]
        self.assertIn('"name":"Road roller"', prompt)
        self.assertIn('"name":"Asphalt paver"', prompt)
        self.assertNotIn('"name":"Forklift"', prompt)

    def test_provider_rate_limit_network_and_invalid_responses_are_clear(self) -> None:
        cases = [
            (URLError("offline"), True, 503, "Could not reach Gemini"),
            (MockGeminiResponse({"candidates": []}), False, 502, "invalid response"),
        ]
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}):
            for outcome, is_exception, expected_status, expected_detail in cases:
                with self.subTest(expected_status=expected_status), patch(
                    "app.customer_assistant.urlopen",
                    side_effect=outcome if is_exception else None,
                    return_value=None if is_exception else outcome,
                ):
                    status_code, payload = self.chat({"message": "What equipment is suitable for digging a foundation?"})
                    self.assertEqual(status_code, expected_status)
                    self.assertIn(expected_detail, payload["detail"])

    def test_gemini_503_retries_then_succeeds(self) -> None:
        success = MockGeminiResponse({"candidates": [{"content": {"parts": [{"text": "A mini excavator can help."}]}}]})
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.urlopen",
            side_effect=[make_gemini_http_error(503), success],
        ) as mocked, patch("app.customer_assistant.time.sleep") as sleep:
            status_code, payload = self.chat({"message": "What equipment can dig a foundation?"})

        self.assertEqual(status_code, 200, payload)
        self.assertEqual(mocked.call_count, 2)
        sleep.assert_called_once()

    def test_gemini_429_respects_retry_after_then_succeeds(self) -> None:
        success = MockGeminiResponse({"candidates": [{"content": {"parts": [{"text": "A mini excavator can help."}]}}]})
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.urlopen",
            side_effect=[make_gemini_http_error(429, headers={"Retry-After": "0.4"}), success],
        ) as mocked, patch("app.customer_assistant.time.sleep") as sleep:
            status_code, payload = self.chat({"message": "What equipment can dig a foundation?"})

        self.assertEqual(status_code, 200, payload)
        self.assertEqual(mocked.call_count, 2)
        sleep.assert_called_once_with(0.4)

    def test_repeated_gemini_503_exhausts_two_retries_with_friendly_error(self) -> None:
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.urlopen",
            side_effect=[make_gemini_http_error(503) for _ in range(3)],
        ) as mocked, patch("app.customer_assistant.time.sleep") as sleep:
            status_code, payload = self.chat({"message": "What equipment can dig a foundation?"})

        self.assertEqual(status_code, 503)
        self.assertEqual(payload["detail"], "Gemini is temporarily unavailable. Please try again shortly.")
        self.assertEqual(mocked.call_count, 3)
        self.assertEqual(sleep.call_count, 2)

    def test_permanent_gemini_400_is_not_retried(self) -> None:
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.urlopen", side_effect=make_gemini_http_error(400, "invalid request")
        ) as mocked, patch("app.customer_assistant.time.sleep") as sleep:
            status_code, payload = self.chat({"message": "What equipment can dig a foundation?"})

        self.assertEqual(status_code, 502)
        self.assertIn("Gemini rejected the request", payload["detail"])
        mocked.assert_called_once()
        sleep.assert_not_called()

    def test_unmapped_provider_http_error_logs_only_sanitized_status_and_message(self) -> None:
        request_text = "I need to dig a foundation. Please help with private build details."
        google_error = {
            "error": {
                "code": 503,
                "message": (
                    "Service unavailable while processing assistant.private@example.invalid; "
                    "request: Please help with private build details. delivery address is 18 Private Road. "
                    "API key: mocked-secret"
                ),
            },
        }
        provider_error = HTTPError(
            "https://gemini.test",
            503,
            "unavailable",
            None,
            io.BytesIO(json.dumps(google_error).encode("utf-8")),
        )
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.urlopen",
            side_effect=provider_error,
        ), self.assertLogs("app.customer_assistant", level=logging.WARNING) as captured:
            status_code, payload = self.chat({"message": request_text})

        self.assertEqual(status_code, 503)
        self.assertEqual(payload["detail"], "Gemini is temporarily unavailable. Please try again shortly.")
        self.assertTrue(any("status=503" in entry for entry in captured.output))
        self.assertTrue(any("Service unavailable" in entry for entry in captured.output))
        combined_logs = " ".join(captured.output)
        self.assertNotIn("assistant.private@example.invalid", combined_logs)
        self.assertNotIn(request_text, combined_logs)
        self.assertNotIn("18 Private Road", combined_logs)
        self.assertNotIn("mocked-secret", combined_logs)

    def test_history_is_sent_as_context_without_database_persistence(self) -> None:
        response = MockGeminiResponse({"candidates": [{"content": {"parts": [{"text": "A mini excavator is a compact choice."}]}}]})
        history = [
            {"role": "user", "content": "I am digging a foundation for a small house."},
            {"role": "assistant", "content": "How deep is the foundation?"},
        ]
        with patch.dict(os.environ, {"GEMINI_API_KEY": "mocked-secret"}), patch(
            "app.customer_assistant.urlopen", return_value=response
        ) as mocked:
            status_code, _ = self.chat({"message": "The foundation is about one metre deep.", "history": history})
        self.assertEqual(status_code, 200)
        gemini_payload = json.loads(mocked.call_args.args[0].data)
        self.assertEqual(gemini_payload["contents"][0]["role"], "user")
        self.assertEqual(gemini_payload["contents"][1]["role"], "model")
        self.assertEqual(gemini_payload["contents"][2]["parts"][0]["text"], "The foundation is about one metre deep.")


if __name__ == "__main__":
    unittest.main()

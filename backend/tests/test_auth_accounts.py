"""End-to-end account and role tests using an isolated in-memory SQLite DB."""

import asyncio
import json
import os
import secrets
import tempfile
import unittest
from datetime import date, datetime, timedelta, timezone
from decimal import Decimal
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit
from unittest.mock import MagicMock, patch

from sqlalchemy import create_engine, event, select
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app import auth, documents
from app.main import app
from app.models import Base
from app.models import AdminNotification as AdminNotificationModel
from app.models import Booking as BookingModel
from app.models import BreakdownReport as BreakdownReportModel
from app.models import Contract as ContractModel
from app.models import Document as DocumentModel
from app.models import EquipmentDocument as EquipmentDocumentModel
from app.models import EquipmentCatalogue as EquipmentCatalogueModel
from app.models import Equipment as EquipmentModel
from app.models import Maintenance as MaintenanceModel
from app.models import MobilizationAcknowledgment as MobilizationAcknowledgmentModel
from app.models import MobilizationChecklistItem as MobilizationChecklistItemModel
from app.models import MobilizationInspection as MobilizationInspectionModel
from app.models import Mobilization as MobilizationModel
from app.models import MobilizationStatusEvent as MobilizationStatusEventModel
from app.models import Payment as PaymentModel
from app.models import Quotation as QuotationModel
from app.models import RentalListing as RentalListingModel
from app.models import RentalListingEquipment as RentalListingEquipmentModel
from app.models import RentalRequest as RentalRequestModel
from app.models import SupportRequest as SupportRequestModel
from app.models import User as UserModel
from app.schemas import UserRegistrationDetails
from create_admin import create_initial_admin


class ASGIClient:
    """Small standard-library HTTP helper that avoids an httpx test dependency."""

    def __init__(self, application: Any) -> None:
        self.application = application

    def request(
        self,
        method: str,
        path: str,
        body: dict[str, Any] | None = None,
        token: str | None = None,
        headers: dict[str, str] | None = None,
    ) -> tuple[int, Any]:
        request_body = json.dumps(body).encode() if body is not None else b""
        return self._request_bytes(
            method,
            path,
            request_body,
            "application/json",
            token,
            headers,
        )

    def request_multipart(
        self,
        method: str,
        path: str,
        fields: dict[str, str],
        filename: str,
        content_type: str,
        file_content: bytes,
        token: str | None = None,
        headers: dict[str, str] | None = None,
    ) -> tuple[int, Any]:
        boundary = "MECHVO-Test-Boundary"
        chunks = []
        for field_name, value in fields.items():
            chunks.append(
                f"--{boundary}\r\n"
                f'Content-Disposition: form-data; name="{field_name}"\r\n\r\n'
                f"{value}\r\n".encode()
            )
        chunks.append(
            f"--{boundary}\r\n"
            f'Content-Disposition: form-data; name="file"; filename="{filename}"\r\n'
            f"Content-Type: {content_type}\r\n\r\n".encode()
            + file_content
            + b"\r\n"
        )
        chunks.append(f"--{boundary}--\r\n".encode())
        return self._request_bytes(
            method,
            path,
            b"".join(chunks),
            f"multipart/form-data; boundary={boundary}",
            token,
            headers,
        )

    def _request_bytes(
        self,
        method: str,
        path: str,
        request_body: bytes,
        content_type: str,
        token: str | None,
        extra_headers: dict[str, str] | None = None,
    ) -> tuple[int, Any]:
        messages: list[dict[str, Any]] = []
        request_sent = False
        parsed_path = urlsplit(path)
        headers = [
            (b"host", b"testserver"),
            (b"content-type", content_type.encode()),
        ]
        if token:
            headers.append((b"authorization", f"Bearer {token}".encode()))
        headers.extend(
            (name.lower().encode(), value.encode())
            for name, value in (extra_headers or {}).items()
        )

        async def receive() -> dict[str, Any]:
            nonlocal request_sent
            if not request_sent:
                request_sent = True
                return {
                    "type": "http.request",
                    "body": request_body,
                    "more_body": False,
                }
            return {"type": "http.disconnect"}

        async def send(message: dict[str, Any]) -> None:
            messages.append(message)

        scope = {
            "type": "http",
            "asgi": {"version": "3.0", "spec_version": "2.4"},
            "http_version": "1.1",
            "method": method,
            "scheme": "http",
            "path": parsed_path.path,
            "raw_path": parsed_path.path.encode(),
            "query_string": parsed_path.query.encode(),
            "root_path": "",
            "headers": headers,
            "client": ("testclient", 123),
            "server": ("testserver", 80),
        }
        asyncio.run(self.application(scope, receive, send))
        response_start = next(message for message in messages if message["type"] == "http.response.start")
        response_body = b"".join(
            message.get("body", b"")
            for message in messages
            if message["type"] == "http.response.body"
        )
        response_headers = dict(response_start.get("headers", []))
        response_type = response_headers.get(b"content-type", b"").lower()
        payload = (
            json.loads(response_body)
            if response_body and (b"application/json" in response_type or b"+json" in response_type)
            else response_body
        )
        return (
            response_start["status"],
            payload if response_body else None,
        )


class AccountAuthenticationTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        cls.session_factory = sessionmaker(
            bind=cls.engine,
            autoflush=False,
            expire_on_commit=False,
        )
        cls.client = ASGIClient(app)
        cls.original_secret = os.environ.get("SECRET_KEY")
        os.environ["SECRET_KEY"] = secrets.token_urlsafe(48)

        def override_get_db():
            with cls.session_factory() as session:
                yield session

        app.dependency_overrides[auth.get_db] = override_get_db

    @classmethod
    def tearDownClass(cls) -> None:
        app.dependency_overrides.clear()
        if cls.original_secret is None:
            os.environ.pop("SECRET_KEY", None)
        else:
            os.environ["SECRET_KEY"] = cls.original_secret
        cls.engine.dispose()

    def setUp(self) -> None:
        Base.metadata.drop_all(bind=self.engine)
        Base.metadata.create_all(bind=self.engine)
        self.original_document_storage_dir = documents.DOCUMENT_STORAGE_DIR
        self.document_storage = tempfile.TemporaryDirectory()
        documents.DOCUMENT_STORAGE_DIR = Path(self.document_storage.name)

    def tearDown(self) -> None:
        documents.DOCUMENT_STORAGE_DIR = self.original_document_storage_dir
        self.document_storage.cleanup()

    def test_delivery_inspection_reference_model_and_migration(self) -> None:
        delivery_inspection_column = MobilizationModel.__table__.c[
            "delivery_inspection_id"
        ]
        self.assertTrue(delivery_inspection_column.nullable)

        reference = next(
            constraint
            for constraint in MobilizationModel.__table__.foreign_key_constraints
            if constraint.name == "fk_mobilizations_delivery_inspection"
        )
        self.assertEqual(
            set(reference.column_keys),
            {"delivery_inspection_id", "id"},
        )
        self.assertEqual(
            reference.column_keys,
            ["delivery_inspection_id", "id"],
        )
        self.assertEqual(
            [element.target_fullname for element in reference.elements],
            [
                "mobilization_inspections.id",
                "mobilization_inspections.mobilization_id",
            ],
        )

        migration_path = (
            Path(__file__).resolve().parents[1]
            / "migrations"
            / "010_link_delivery_inspection.sql"
        )
        migration = migration_path.read_text(encoding="utf-8")
        self.assertIn(
            "ADD COLUMN IF NOT EXISTS delivery_inspection_id INTEGER NULL",
            migration,
        )
        self.assertIn(
            "FOREIGN KEY (delivery_inspection_id, id)",
            migration,
        )
        self.assertIn(
            "REFERENCES mobilization_inspections(id, mobilization_id)",
            migration,
        )

    def test_inspection_idempotency_model_and_migration(self) -> None:
        key_column = MobilizationInspectionModel.__table__.c["idempotency_key"]
        self.assertTrue(key_column.nullable)

        idempotency_index = next(
            index
            for index in MobilizationInspectionModel.__table__.indexes
            if index.name == "uq_mobilization_inspections_idempotency_key"
        )
        self.assertTrue(idempotency_index.unique)
        self.assertEqual(
            [column.name for column in idempotency_index.columns],
            ["mobilization_id", "inspection_type", "idempotency_key"],
        )

        migration_path = (
            Path(__file__).resolve().parents[1]
            / "migrations"
            / "020_mobilization_inspection_idempotency.sql"
        )
        migration = migration_path.read_text(encoding="utf-8")
        self.assertIn(
            "ADD COLUMN IF NOT EXISTS idempotency_key VARCHAR(128) NULL",
            migration,
        )
        self.assertIn(
            "ON mobilization_inspections (mobilization_id, inspection_type, idempotency_key)",
            migration,
        )

    def register(self, email: str, role: str) -> tuple[int, dict[str, Any] | None]:
        return self.client.request(
            "POST",
            "/auth/register",
            {
                "full_name": "MECHVO Test User",
                "email": email,
                "phone": "+1 206 555 0100",
                "password": "Registration-test-123!",
                "role": role,
            },
        )

    def login(self, email: str) -> tuple[int, dict[str, Any] | None]:
        return self.client.request(
            "POST",
            "/auth/login",
            {"email": email, "password": "Registration-test-123!"},
        )

    def create_admin(self) -> str:
        account = UserRegistrationDetails(
            full_name="Initial Admin",
            email="admin@example.com",
            phone=None,
            password=secrets.token_urlsafe(18),
        )
        with self.session_factory() as session:
            create_initial_admin(session, account)
        response_status, response = self.client.request(
            "POST",
            "/auth/login",
            {
                "email": account.email,
                "password": account.password.get_secret_value(),
            },
        )
        self.assertEqual(response_status, 200)
        return response["access_token"]

    def create_customer_access(self, email: str) -> tuple[dict[str, Any], str]:
        registration_status, customer = self.register(email, "customer")
        self.assertEqual(registration_status, 201, customer)
        login_status, login_response = self.login(email)
        self.assertEqual(login_status, 200, login_response)
        return customer, login_response["access_token"]

    def create_booking_for_test(
        self,
        customer_token: str,
        equipment_id: int,
        start_offset: int,
        delivery_address: str | None = None,
    ) -> tuple[dict[str, Any], dict[str, str]]:
        start_date = date.today() + timedelta(days=start_offset)
        end_date = start_date + timedelta(days=3)
        payload = {
            "equipment_id": equipment_id,
            "start_date": start_date.isoformat(),
            "end_date": end_date.isoformat(),
        }
        if delivery_address is not None:
            payload["delivery_address"] = delivery_address
        response_status, booking = self.client.request(
            "POST", "/bookings", payload, token=customer_token
        )
        self.assertEqual(response_status, 201, booking)
        return booking, payload

    def create_approved_mobilization_booking(
        self,
        admin_token: str,
        email: str,
        delivery_address: str | None = "42 Confirmed Job Site",
        start_offset: int = 5,
    ) -> tuple[dict[str, Any], str, dict[str, Any], dict[str, Any]]:
        customer, customer_token = self.create_customer_access(email)
        equipment = self.create_test_equipment(
            admin_token,
            customer["id"],
            name=f"{email} Excavator",
        )
        booking, _ = self.create_booking_for_test(
            customer_token,
            equipment["id"],
            start_offset=start_offset,
            delivery_address=delivery_address,
        )
        approval_status, approved_booking = self.client.request(
            "PATCH",
            f"/bookings/{booking['id']}",
            {"booking_status": "approved"},
            token=admin_token,
        )
        self.assertEqual(approval_status, 200, approved_booking)
        confirmation_status, confirmed_booking = self.client.request(
            "POST",
            f"/bookings/{booking['id']}/confirm",
            token=customer_token,
        )
        self.assertEqual(confirmation_status, 200, confirmed_booking)
        return customer, customer_token, equipment, confirmed_booking

    def create_mobilization_for_test(
        self,
        admin_token: str,
        booking_id: int,
    ) -> dict[str, Any]:
        response_status, mobilization = self.client.request(
            "POST",
            f"/admin/mobilizations/from-booking/{booking_id}",
            token=admin_token,
        )
        self.assertEqual(response_status, 201, mobilization)
        return mobilization


    def complete_inspection_payload(self, inspection_type, payload):
        codes = {
            "dispatch": [
                "machine_condition", "safety_systems",
                "tires_tracks", "attachments",
            ],
            "delivery": [
                "delivered_equipment", "delivery_condition", "site_access",
            ],
            "return": [
                "returned_condition", "tires_tracks_return",
                "attachments_return", "fuel_level",
            ],
        }
        items = list(payload.get("checklist_items", []))
        present = {item["item_code"].casefold() for item in items}

        items.extend(
            {
                "item_code": code,
                "label": code.replace("_", " ").title(),
                "result": "pass",
            }
            for code in codes[inspection_type]
            if code not in present
        )
        return {**payload, "checklist_items": items}

    def create_mobilization_inspection(
        self,
        admin_token: str,
        mobilization_id: int,
        inspection_type: str,
        payload: dict[str, Any],
        idempotency_key: str | None = None,
    ) -> tuple[int, dict[str, Any] | None]:
        return self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization_id}/inspections/{inspection_type}",
            self.complete_inspection_payload(inspection_type, payload),
            token=admin_token,
            headers={
                "Idempotency-Key": idempotency_key or secrets.token_urlsafe(24),
            },
        )

    def deliver_mobilization_for_test(
        self,
        admin_token: str,
        mobilization_id: int,
        delivery_inspection: dict[str, Any] | None = None,
    ) -> dict[str, Any]:
        dispatch_status, dispatch_inspection = self.create_mobilization_inspection(
            admin_token,
            mobilization_id,
            "dispatch",
            {"result": "pass"},
        )
        self.assertEqual(dispatch_status, 201, dispatch_inspection)
        dispatch_status, dispatch = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization_id}/dispatch",
            token=admin_token,
        )
        self.assertEqual(dispatch_status, 200, dispatch)

        payload = delivery_inspection or {"result": "pass"}
        inspection_status, inspection = self.create_mobilization_inspection(
            admin_token,
            mobilization_id,
            "delivery",
            payload,
        )
        self.assertEqual(inspection_status, 201, inspection)
        delivery_status, delivered = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization_id}/deliver",
            (
                {"confirm_delivery_with_issues": True}
                if payload.get("result") == "issues_found"
                else None
            ),
            token=admin_token,
        )
        self.assertEqual(delivery_status, 200, delivered)
        with self.session_factory() as session:
            persisted_mobilization = session.get(
                MobilizationModel,
                mobilization_id,
            )
            self.assertEqual(
                persisted_mobilization.delivery_inspection_id,
                inspection["id"],
            )
        return inspection

    def create_test_equipment(
        self,
        admin_token: str,
        owner_id: int,
        name: str = "Cancellation Test Excavator",
        daily_rate: Decimal = Decimal("125.00"),
    ) -> dict[str, Any]:
        response_status, equipment = self.client.request(
            "POST",
            "/equipment",
            {
                "owner_id": owner_id,
                "name": name,
                "category": "Excavator",
                "daily_rate": str(daily_rate),
            },
            token=admin_token,
        )
        self.assertEqual(response_status, 201, equipment)
        return equipment

    def create_contract_for_test(
        self,
        customer_email: str,
        admin_token: str,
    ) -> tuple[dict[str, Any], dict[str, Any]]:
        customer, customer_token = self.create_customer_access(customer_email)
        equipment = self.create_test_equipment(
            admin_token,
            customer["id"],
            "Contract Status Test Excavator",
        )
        booking, _ = self.create_booking_for_test(
            customer_token,
            equipment["id"],
            start_offset=5,
        )
        approval_status, _ = self.client.request(
            "PATCH",
            f"/bookings/{booking['id']}",
            {"booking_status": "approved"},
            token=admin_token,
        )
        self.assertEqual(approval_status, 200)
        contract_status, contract = self.client.request(
            "POST",
            f"/admin/contracts/from-booking/{booking['id']}",
            token=admin_token,
        )
        self.assertEqual(contract_status, 201, contract)
        return contract, booking

    def create_quotation_payload(
        self,
        customer_id: int,
        equipment_id: int,
        **overrides: Any,
    ) -> dict[str, Any]:
        start_date = date.today() + timedelta(days=10)
        payload: dict[str, Any] = {
            "customer_id": customer_id,
            "equipment_id": equipment_id,
            "rental_start_date": start_date.isoformat(),
            "rental_end_date": (start_date + timedelta(days=3)).isoformat(),
        }
        payload.update(overrides)
        return payload

    def create_quotation_for_test(
        self,
        customer_id: int,
        equipment_id: int,
        admin_token: str,
        **overrides: Any,
    ) -> dict[str, Any]:
        response_status, quotation = self.client.request(
            "POST",
            "/admin/quotations",
            self.create_quotation_payload(customer_id, equipment_id, **overrides),
            token=admin_token,
        )
        self.assertEqual(response_status, 201, quotation)
        return quotation

    def set_contract_status_for_test(self, contract_id: int, contract_status: str) -> None:
        with self.session_factory() as session:
            contract = session.get(ContractModel, contract_id)
            self.assertIsNotNone(contract)
            contract.status = contract_status
            session.commit()

    def set_booking_dates_for_test(self, booking_id: int, end_date: date) -> None:
        with self.session_factory() as session:
            booking = session.get(BookingModel, booking_id)
            self.assertIsNotNone(booking)
            booking.start_date = end_date - timedelta(days=3)
            booking.end_date = end_date
            session.commit()

    def test_customer_can_register_and_login(self) -> None:
        email = "customer@example.com"
        status_code, account = self.register(email, "customer")
        self.assertEqual(status_code, 201, account)
        self.assertEqual(account["role"], "customer")
        self.assertNotIn("hashed_password", account)

        login_status, token_response = self.login(email)
        self.assertEqual(login_status, 200)
        me_status, current_user = self.client.request(
            "GET",
            "/auth/me",
            token=token_response["access_token"],
        )
        self.assertEqual(me_status, 200)
        self.assertEqual(current_user["role"], "customer")
        self.assertNotIn("hashed_password", current_user)

    def test_password_reset_requires_email_configuration_without_claiming_success(self) -> None:
        email = "reset-config@example.com"
        self.register(email, "customer")
        settings = {
            "SMTP_HOST": "",
            "SMTP_PORT": "",
            "SMTP_FROM_EMAIL": "",
            "FRONTEND_BASE_URL": "",
        }
        with patch.dict(os.environ, settings):
            known_status, known_response = self.client.request(
                "POST", "/auth/password-reset/request", {"email": email}
            )
            unknown_status, unknown_response = self.client.request(
                "POST",
                "/auth/password-reset/request",
                {"email": "not-registered@example.com"},
            )

        self.assertEqual(known_status, 503)
        self.assertEqual(unknown_status, 503)
        self.assertEqual(known_response, unknown_response)
        self.assertIn("SMTP_HOST", known_response["detail"])
        self.assertIn("FRONTEND_BASE_URL", known_response["detail"])

    def test_password_reset_email_token_changes_password_and_is_invalidated(self) -> None:
        email = "reset-working@example.com"
        self.register(email, "customer")
        settings = {
            "SMTP_HOST": "smtp.test.invalid",
            "SMTP_PORT": "587",
            "SMTP_FROM_EMAIL": "no-reply@mechvo.test",
            "FRONTEND_BASE_URL": "https://mechvo.test",
            "SMTP_USERNAME": "",
            "SMTP_PASSWORD": "",
            "SMTP_USE_SSL": "false",
            "SMTP_USE_STARTTLS": "true",
        }
        reset_tokens: list[str] = []

        def record_email(user, secret_key):
            from app.password_reset import create_password_reset_token

            reset_tokens.append(create_password_reset_token(user, secret_key))

        with patch.dict(os.environ, settings), patch.object(
            auth, "send_password_reset_email", side_effect=record_email
        ):
            request_status, request_body = self.client.request(
                "POST", "/auth/password-reset/request", {"email": email}
            )
            unknown_status, unknown_body = self.client.request(
                "POST",
                "/auth/password-reset/request",
                {"email": "not-registered@example.com"},
            )
            self.assertEqual(request_status, 202, request_body)
            self.assertEqual(unknown_status, 202, unknown_body)
            self.assertEqual(request_body, unknown_body)
            self.assertNotIn("token", str(request_body).lower())
            self.assertEqual(len(reset_tokens), 1)

            confirm_status, confirm_body = self.client.request(
                "POST",
                "/auth/password-reset/confirm",
                {
                    "token": reset_tokens[0],
                    "password": "New-password-456!",
                    "confirm_password": "New-password-456!",
                },
            )
            self.assertEqual(confirm_status, 200, confirm_body)

            old_login_status, _ = self.client.request(
                "POST",
                "/auth/login",
                {"email": email, "password": "Registration-test-123!"},
            )
            new_login_status, _ = self.client.request(
                "POST",
                "/auth/login",
                {"email": email, "password": "New-password-456!"},
            )
            self.assertEqual(old_login_status, 401)
            self.assertEqual(new_login_status, 200)

            reused_status, reused_body = self.client.request(
                "POST",
                "/auth/password-reset/confirm",
                {
                    "token": reset_tokens[0],
                    "password": "Another-password-789!",
                    "confirm_password": "Another-password-789!",
                },
            )
            self.assertEqual(reused_status, 400)
            self.assertIn("invalid or expired", reused_body["detail"])

    def test_password_reset_mailer_sends_a_fragment_token_over_configured_smtp(self) -> None:
        from app.password_reset import (
            get_password_reset_subject,
            send_password_reset_email,
        )

        email = "reset-mailer@example.com"
        account_status, account = self.register(email, "customer")
        self.assertEqual(account_status, 201)
        settings = {
            "SMTP_HOST": "smtp.test.invalid",
            "SMTP_PORT": "587",
            "SMTP_FROM_EMAIL": "no-reply@mechvo.test",
            "FRONTEND_BASE_URL": "https://mechvo.test",
            "SMTP_USERNAME": "mailer-user",
            "SMTP_PASSWORD": "mailer-secret",
            "SMTP_USE_SSL": "false",
            "SMTP_USE_STARTTLS": "true",
        }
        smtp_connection = MagicMock()
        smtp_server = smtp_connection.return_value.__enter__.return_value
        with self.session_factory() as session:
            user = session.get(UserModel, account["id"])
            with patch.dict(os.environ, settings), patch(
                "app.password_reset.smtplib.SMTP", smtp_connection
            ):
                send_password_reset_email(user, os.environ["SECRET_KEY"])

        message = smtp_server.send_message.call_args.args[0]
        self.assertEqual(message["To"], email)
        self.assertEqual(message["From"], settings["SMTP_FROM_EMAIL"])
        self.assertTrue(message.get_content().find("https://mechvo.test/reset-password#token=") >= 0)
        self.assertTrue(smtp_server.starttls.called)
        self.assertTrue(smtp_server.login.called)
        self.assertIsNotNone(
            get_password_reset_subject(
                message.get_content().split("#token=", maxsplit=1)[1].split()[0],
                os.environ["SECRET_KEY"],
            )
        )

    def test_password_reset_rejects_expired_token_and_mismatched_passwords(self) -> None:
        email = "reset-expired@example.com"
        account_status, account = self.register(email, "customer")
        self.assertEqual(account_status, 201)
        with self.session_factory() as session:
            user = session.get(UserModel, account["id"])
            expired_token = auth.jwt.encode(
                {
                    "sub": str(user.id),
                    "purpose": "password_reset",
                    "password_version": "not-current",
                    "exp": datetime.now(timezone.utc) - timedelta(minutes=1),
                },
                os.environ["SECRET_KEY"],
                algorithm="HS256",
            )

        expired_status, expired_body = self.client.request(
            "POST",
            "/auth/password-reset/confirm",
            {
                "token": expired_token,
                "password": "New-password-456!",
                "confirm_password": "New-password-456!",
            },
        )
        self.assertEqual(expired_status, 400)
        self.assertIn("invalid or expired", expired_body["detail"])

        mismatch_status, mismatch_body = self.client.request(
            "POST",
            "/auth/password-reset/confirm",
            {
                "token": expired_token,
                "password": "New-password-456!",
                "confirm_password": "Different-password-789!",
            },
        )
        self.assertEqual(mismatch_status, 422)
        self.assertNotIn("hashed_password", str(mismatch_body))

    def test_customer_profile_reads_and_updates_only_the_authenticated_user(self) -> None:
        customer, customer_token = self.create_customer_access(
            "profile-owner@example.com"
        )
        other_customer, other_token = self.create_customer_access(
            "profile-other@example.com"
        )

        unauthenticated_status, _ = self.client.request("GET", "/auth/profile")
        self.assertEqual(unauthenticated_status, 401)
        unauthenticated_update_status, _ = self.client.request(
            "PUT",
            "/auth/profile",
            {
                "full_name": "Updated Customer",
                "email": "profile-owner@example.com",
                "phone": "+1 206 555 0101",
                "company_name": None,
                "delivery_address": "New full delivery address",
            },
        )
        self.assertEqual(unauthenticated_update_status, 401)

        current_status, current_profile = self.client.request(
            "GET",
            "/auth/profile",
            token=customer_token,
        )
        self.assertEqual(current_status, 200, current_profile)
        self.assertEqual(current_profile["full_name"], customer["full_name"])
        self.assertEqual(current_profile["email"], customer["email"])
        self.assertIsNone(current_profile["company_name"])
        self.assertIsNone(current_profile["delivery_address"])
        self.assertNotIn("hashed_password", current_profile)
        self.assertNotIn("role", current_profile)
        self.assertNotIn("is_active", current_profile)

        full_address = (
            "Building 4, North Service Entrance, 842 Industrial Parkway, "
            "Suite 400, Seattle, WA 98101, delivery instructions: " + ("Keep gate " * 120)
        )
        update_status, updated_profile = self.client.request(
            "PUT",
            "/auth/profile",
            {
                "full_name": "  Updated Customer  ",
                "email": "  UPDATED-CUSTOMER@example.com ",
                "phone": "  +1 206 555 0199  ",
                "company_name": "  Example Infrastructure  ",
                "delivery_address": f"  {full_address}  ",
            },
            token=customer_token,
        )
        self.assertEqual(update_status, 200, updated_profile)
        self.assertEqual(updated_profile["full_name"], "Updated Customer")
        self.assertEqual(updated_profile["email"], "updated-customer@example.com")
        self.assertEqual(updated_profile["phone"], "+1 206 555 0199")
        self.assertEqual(updated_profile["company_name"], "Example Infrastructure")
        self.assertEqual(updated_profile["delivery_address"], full_address.strip())

        empty_company_status, empty_company_profile = self.client.request(
            "PUT",
            "/auth/profile",
            {
                "full_name": "Updated Customer",
                "email": "updated-customer@example.com",
                "phone": "+1 206 555 0199",
                "company_name": "   ",
                "delivery_address": full_address,
            },
            token=customer_token,
        )
        self.assertEqual(empty_company_status, 200, empty_company_profile)
        self.assertIsNone(empty_company_profile["company_name"])

        other_profile_status, other_profile = self.client.request(
            "GET",
            "/auth/profile",
            token=other_token,
        )
        self.assertEqual(other_profile_status, 200)
        self.assertEqual(other_profile["full_name"], other_customer["full_name"])
        self.assertEqual(other_profile["email"], other_customer["email"])

    def test_customer_profile_update_rejects_admin_duplicate_email_and_invalid_payloads(self) -> None:
        _, customer_token = self.create_customer_access(
            "profile-validation@example.com"
        )
        other_customer, _ = self.create_customer_access(
            "profile-existing-email@example.com"
        )
        admin_token = self.create_admin()
        valid_payload = {
            "full_name": "Profile Customer",
            "email": "profile-validation@example.com",
            "phone": "+1 206 555 0100",
            "company_name": None,
            "delivery_address": "Full delivery address",
        }

        admin_read_status, _ = self.client.request(
            "GET",
            "/auth/profile",
            token=admin_token,
        )
        self.assertEqual(admin_read_status, 403)
        admin_update_status, _ = self.client.request(
            "PUT",
            "/auth/profile",
            valid_payload,
            token=admin_token,
        )
        self.assertEqual(admin_update_status, 403)

        duplicate_status, duplicate_error = self.client.request(
            "PUT",
            "/auth/profile",
            {**valid_payload, "email": other_customer["email"]},
            token=customer_token,
        )
        self.assertEqual(duplicate_status, 409)
        self.assertIn("already associated", duplicate_error["detail"])

        invalid_email_status, _ = self.client.request(
            "PUT",
            "/auth/profile",
            {**valid_payload, "email": "not-an-email"},
            token=customer_token,
        )
        self.assertEqual(invalid_email_status, 422)

        missing_required_status, _ = self.client.request(
            "PUT",
            "/auth/profile",
            {key: value for key, value in valid_payload.items() if key != "phone"},
            token=customer_token,
        )
        self.assertEqual(missing_required_status, 422)
        blank_required_status, _ = self.client.request(
            "PUT",
            "/auth/profile",
            {**valid_payload, "full_name": "   "},
            token=customer_token,
        )
        self.assertEqual(blank_required_status, 422)

        forbidden_fields = (
            {"role": "admin"},
            {"is_active": False},
            {"hashed_password": "not-a-real-password-hash"},
            {"user_id": other_customer["id"]},
            {"id": other_customer["id"]},
        )
        for forbidden in forbidden_fields:
            with self.subTest(field=next(iter(forbidden))):
                rejected_status, _ = self.client.request(
                    "PUT",
                    "/auth/profile",
                    {**valid_payload, **forbidden},
                    token=customer_token,
                )
                self.assertEqual(rejected_status, 422)

        unchanged_status, unchanged_profile = self.client.request(
            "GET",
            "/auth/profile",
            token=customer_token,
        )
        self.assertEqual(unchanged_status, 200)
        self.assertEqual(unchanged_profile["email"], "profile-validation@example.com")

    def test_public_registration_rejects_privileged_roles(self) -> None:
        for role in ("admin", "operator", "equipment_owner"):
            with self.subTest(role=role):
                status_code, _ = self.register(f"{role}@example.com", role)
                self.assertEqual(status_code, 422)

    def test_initial_admin_is_created_from_supplied_credentials(self) -> None:
        account = UserRegistrationDetails(
            full_name="Initial Admin",
            email="first-admin@example.com",
            phone=None,
            password=secrets.token_urlsafe(18),
        )
        with self.session_factory() as session:
            admin = create_initial_admin(session, account)
            self.assertEqual(admin.role, "admin")
            self.assertNotEqual(
                admin.hashed_password,
                account.password.get_secret_value(),
            )
            with self.assertRaisesRegex(RuntimeError, "already exists"):
                create_initial_admin(session, account)

        status_code, token_response = self.client.request(
            "POST",
            "/auth/login",
            {
                "email": account.email,
                "password": account.password.get_secret_value(),
            },
        )
        self.assertEqual(status_code, 200)
        me_status, current_user = self.client.request(
            "GET",
            "/auth/me",
            token=token_response["access_token"],
        )
        self.assertEqual(me_status, 200)
        self.assertEqual(current_user["role"], "admin")

    def test_only_admin_can_manage_equipment(self) -> None:
        admin_token = self.create_admin()
        customer_status, customer = self.register("customer@example.com", "customer")
        self.assertEqual(customer_status, 201, customer)
        customer_login_status, customer_token = self.login("customer@example.com")
        self.assertEqual(customer_login_status, 200)

        equipment_payload = {
            "owner_id": customer["id"],
            "name": "MECHVO Test Excavator",
            "category": "Excavator",
            "daily_rate": 300,
        }
        denied_status, _ = self.client.request(
            "POST",
            "/equipment",
            equipment_payload,
            token=customer_token["access_token"],
        )
        self.assertEqual(denied_status, 403)
        denied_update_status, _ = self.client.request(
            "PUT",
            "/equipment/1",
            {"availability_status": "unavailable"},
            token=customer_token["access_token"],
        )
        self.assertEqual(denied_update_status, 403)
        denied_delete_status, _ = self.client.request(
            "DELETE",
            "/equipment/1",
            token=customer_token["access_token"],
        )
        self.assertEqual(denied_delete_status, 403)

        created_status, equipment = self.client.request(
            "POST",
            "/equipment",
            equipment_payload,
            token=admin_token,
        )
        self.assertEqual(created_status, 201, equipment)
        self.assertEqual(equipment["owner_id"], customer["id"])
        updated_status, updated_equipment = self.client.request(
            "PUT",
            f"/equipment/{equipment['id']}",
            {"availability_status": "maintenance"},
            token=admin_token,
        )
        self.assertEqual(updated_status, 200, updated_equipment)
        self.assertEqual(updated_equipment["availability_status"], "maintenance")
        deleted_status, _ = self.client.request(
            "DELETE",
            f"/equipment/{equipment['id']}",
            token=admin_token,
        )
        self.assertEqual(deleted_status, 204)

    def test_admin_can_add_quantity_as_separate_physical_equipment_records(self) -> None:
        admin_token = self.create_admin()
        _, customer = self.register("batch-equipment-owner@example.com", "customer")
        equipment_payload = {
            "owner_id": customer["id"],
            "name": "Demolition hammer",
            "category": "Small Equipment & Tools",
            "equipment_size": "Small",
            "daily_rate": "1500.00",
            "availability_status": "available",
        }

        denied_status, _ = self.client.request(
            "POST",
            "/equipment/bulk",
            {"equipment": equipment_payload, "quantity": 2},
        )
        self.assertEqual(denied_status, 401)

        invalid_status, _ = self.client.request(
            "POST",
            "/equipment/bulk",
            {"equipment": equipment_payload, "quantity": 0},
            token=admin_token,
        )
        self.assertEqual(invalid_status, 422)

        created_status, units = self.client.request(
            "POST",
            "/equipment/bulk",
            {"equipment": equipment_payload, "quantity": 3},
            token=admin_token,
        )
        self.assertEqual(created_status, 201, units)
        self.assertEqual(len(units), 3)
        self.assertEqual(len({unit["id"] for unit in units}), 3)
        self.assertTrue(all(unit["name"] == equipment_payload["name"] for unit in units))
        self.assertTrue(all(unit["availability_status"] == "available" for unit in units))

    def test_demolition_hammer_inventory_link_customer_booking_and_unlink_workflow(self) -> None:
        admin_token = self.create_admin()
        customer, customer_token = self.create_customer_access("hammer-stock-customer@example.com")
        _, other_customer_token = self.create_customer_access("hammer-stock-other@example.com")
        with self.session_factory() as session:
            catalogue = EquipmentCatalogueModel(
                name="Demolition hammer",
                category="Small Equipment & Tools",
                equipment_size="Small",
                is_active=True,
            )
            session.add(catalogue)
            session.flush()
            listing = RentalListingModel(
                catalogue_entry_id=catalogue.id,
                daily_rate=Decimal("1500.00"),
                is_active=True,
            )
            session.add(listing)
            session.commit()
            listing_id = listing.id

        add_status, units = self.client.request(
            "POST",
            "/equipment/bulk",
            {
                "equipment": {
                    "owner_id": customer["id"],
                    "name": "Demolition hammer",
                    "category": "Small Equipment & Tools",
                    "equipment_size": "Small",
                    "daily_rate": "99.00",
                    "availability_status": "available",
                },
                "quantity": 2,
            },
            token=admin_token,
        )
        self.assertEqual(add_status, 201, units)

        for unit in units:
            link_status, linked = self.client.request(
                "POST",
                f"/rental-listings/admin/{listing_id}/physical-units",
                {"equipment_id": unit["id"]},
                token=admin_token,
            )
            self.assertEqual(link_status, 200, linked)

        equipment_status, equipment_details = self.client.request(
            "GET", f"/equipment/{units[0]['id']}", token=customer_token
        )
        self.assertEqual(equipment_status, 200, equipment_details)
        self.assertEqual(equipment_details["rental_listing_id"], listing_id)

        listing_status, customer_listings = self.client.request(
            "GET",
            "/rental-listings",
            token=customer_token,
        )
        self.assertEqual(listing_status, 200)
        hammer_listing = customer_listings[0]
        self.assertEqual(hammer_listing["availability_state"], "available")
        self.assertTrue(hammer_listing["can_book"])
        self.assertEqual(hammer_listing["available_stock"], 2)
        self.assertEqual(hammer_listing["daily_rate"], "1500.00")

        start_date = date.today() + timedelta(days=5)
        end_date = start_date + timedelta(days=3)
        request_payload = {
            "start_date": start_date.isoformat(),
            "end_date": end_date.isoformat(),
            "delivery_address": "12 Test Site Road",
            "notes": "Need the grading attachment.",
            "request_key": "hammer-request-one",
        }
        first_status, first_request = self.client.request(
            "POST", f"/rental-listings/{listing_id}/requests", request_payload, token=customer_token
        )
        second_status, second_request = self.client.request(
            "POST", f"/rental-listings/{listing_id}/requests", request_payload, token=customer_token
        )
        self.assertEqual(first_status, 201)
        self.assertEqual(second_status, 201)
        self.assertEqual(first_request["kind"], "rental_request")
        self.assertEqual(second_request["kind"], "rental_request")
        self.assertEqual(first_request["daily_rate"], "1500.00")
        self.assertEqual(second_request["daily_rate"], "1500.00")
        self.assertEqual(first_request["id"], second_request["id"])

        customer_requests_status, customer_requests = self.client.request(
            "GET", "/rental-listings/my-requests", token=customer_token
        )
        self.assertEqual(customer_requests_status, 200)
        self.assertEqual(len(customer_requests), 1)
        self.assertEqual(customer_requests[0]["notes"], "Need the grading attachment.")
        booking_list_status, existing_bookings = self.client.request(
            "GET", "/bookings", token=admin_token
        )
        self.assertEqual(booking_list_status, 200)
        self.assertEqual(existing_bookings, [])

        admin_requests_status, admin_requests = self.client.request(
            "GET", "/rental-listings/admin/requests", token=admin_token
        )
        self.assertEqual(admin_requests_status, 200)
        self.assertEqual(admin_requests[0]["id"], first_request["id"])
        missing_reason_status, missing_reason = self.client.request(
            "PATCH",
            f"/rental-listings/admin/requests/{first_request['id']}",
            {"status": "approved"},
            token=admin_token,
        )
        self.assertEqual(missing_reason_status, 422, missing_reason)
        missing_quotation_status, missing_quotation = self.client.request(
            "PATCH",
            f"/rental-listings/admin/requests/{first_request['id']}",
            {
                "status": "approved",
                "reason": "The request was reviewed.",
            },
            token=admin_token,
        )
        self.assertEqual(missing_quotation_status, 409, missing_quotation)
        preapproval_draft_status, preapproval_draft = self.client.request(
            "POST",
            f"/admin/quotations/rental-request/{first_request['id']}",
            {
                "daily_rate": "1500.00",
                "estimated_delivery_date": (start_date + timedelta(days=1)).isoformat(),
                "transportation_charge": "25.00",
                "notes": "Return the equipment clean.",
            },
            token=admin_token,
        )
        self.assertEqual(preapproval_draft_status, 200, preapproval_draft)
        self.assertEqual(preapproval_draft["status"], "Draft")
        _, preapproval_customer_quote = self.client.request(
            "GET",
            f"/customer/rental-requests/{first_request['id']}/quotation",
            token=customer_token,
        )
        self.assertIsNone(preapproval_customer_quote)
        _, notifications_before_approval = self.client.request(
            "GET", "/notifications", token=customer_token
        )
        self.assertFalse(any(
            item["booking_status"] == "rental_request_quotation_sent"
            for item in notifications_before_approval
        ))
        approval_status, approved_request = self.client.request(
            "PATCH", f"/rental-listings/admin/requests/{first_request['id']}",
            {
                "status": "approved",
                "reason": "The rental dates and requested equipment are available for review.",
            },
            token=admin_token,
        )
        self.assertEqual(approval_status, 200, approved_request)
        self.assertEqual(approved_request["status"], "approved")
        notification_status, customer_notifications = self.client.request(
            "GET", "/notifications", token=customer_token
        )
        self.assertEqual(notification_status, 200)
        self.assertEqual(customer_notifications[0]["booking_status"], "rental_request_approved")

        premature_confirm_status, premature_confirm = self.client.request(
            "POST", f"/rental-listings/requests/{first_request['id']}/confirm",
            token=customer_token,
        )
        self.assertEqual(premature_confirm_status, 409, premature_confirm)
        self.assertIn("quotation has been sent", premature_confirm["detail"])

        document_status, request_document = self.client.request_multipart(
            "POST",
            f"/documents/admin/rental-requests/{first_request['id']}",
            {"document_type": "agreement"},
            "rental-terms.pdf",
            "application/pdf",
            b"%PDF-1.7\nRental request terms\n%%EOF\n",
            admin_token,
        )
        self.assertEqual(document_status, 201, request_document)
        self.assertEqual(request_document["rental_request_id"], first_request["id"])
        self.assertIsNone(request_document["booking_id"])

        quote_draft_status, quote_draft = self.client.request(
            "POST",
            f"/admin/quotations/rental-request/{first_request['id']}",
            {
                "daily_rate": "1500.00",
                "transportation_charge": "25.00",
                "notes": "Return the equipment clean.",
            },
            token=admin_token,
        )
        self.assertEqual(quote_draft_status, 200, quote_draft)
        self.assertEqual(quote_draft["status"], "Draft")
        self.assertEqual(quote_draft["rental_request_id"], first_request["id"])
        self.assertIsNone(quote_draft["booking_id"])
        self.assertIsNone(quote_draft["equipment_id"])
        self.assertEqual(Decimal(str(quote_draft["total_amount"])), Decimal("4525.00"))
        missing_delivery_date_status, missing_delivery_date_error = self.client.request(
            "PATCH",
            f"/admin/quotations/{quote_draft['id']}",
            {"status": "Sent"},
            token=admin_token,
        )
        self.assertEqual(missing_delivery_date_status, 409, missing_delivery_date_error)
        self.assertIn("estimated delivery date", missing_delivery_date_error["detail"])
        too_late_date_status, too_late_date_error = self.client.request(
            "POST",
            f"/admin/quotations/rental-request/{first_request['id']}",
            {
                "daily_rate": "1500.00",
                "estimated_delivery_date": (end_date + timedelta(days=1)).isoformat(),
            },
            token=admin_token,
        )
        self.assertEqual(too_late_date_status, 422, too_late_date_error)
        self.assertIn("later than the rental end date", too_late_date_error["detail"])

        estimated_delivery_date = start_date + timedelta(days=1)
        quote_draft_status, quote_draft = self.client.request(
            "POST",
            f"/admin/quotations/rental-request/{first_request['id']}",
            {
                "daily_rate": "1500.00",
                "estimated_delivery_date": estimated_delivery_date.isoformat(),
                "transportation_charge": "25.00",
                "notes": "Return the equipment clean.",
            },
            token=admin_token,
        )
        self.assertEqual(quote_draft_status, 200, quote_draft)
        self.assertEqual(quote_draft["estimated_delivery_date"], estimated_delivery_date.isoformat())

        draft_is_private_status, draft_is_private = self.client.request(
            "GET",
            f"/customer/rental-requests/{first_request['id']}/quotation",
            token=customer_token,
        )
        self.assertEqual(draft_is_private_status, 200)
        self.assertIsNone(draft_is_private)
        other_request_status, _ = self.client.request(
            "GET",
            f"/customer/rental-requests/{first_request['id']}/quotation",
            token=other_customer_token,
        )
        self.assertEqual(other_request_status, 404)

        send_quote_status, sent_quote = self.client.request(
            "PATCH",
            f"/admin/quotations/{quote_draft['id']}",
            {"status": "Sent"},
            token=admin_token,
        )
        self.assertEqual(send_quote_status, 200, sent_quote)
        self.assertEqual(sent_quote["status"], "Sent")
        self.assertEqual(sent_quote["rental_request_status"], "quotation_sent")
        self.assertEqual(sent_quote["estimated_delivery_date"], estimated_delivery_date.isoformat())
        for decision in ("approved", "rejected"):
            decision_status, decision_error = self.client.request(
                "PATCH",
                f"/rental-listings/admin/requests/{first_request['id']}",
                {
                    "status": decision,
                    "reason": "The quotation has already been sent.",
                },
                token=admin_token,
            )
            self.assertEqual(decision_status, 409, decision_error)
            self.assertIn("Only a pending request", decision_error["detail"])
        current_requests_status, current_requests = self.client.request(
            "GET", "/rental-listings/admin/requests", token=admin_token
        )
        self.assertEqual(current_requests_status, 200, current_requests)
        current_request = next(item for item in current_requests if item["id"] == first_request["id"])
        self.assertEqual(current_request["status"], "quotation_sent")
        global_quotes_status, global_quotes = self.client.request(
            "GET", "/admin/quotations", token=admin_token
        )
        self.assertEqual(global_quotes_status, 200, global_quotes)
        self.assertNotIn(quote_draft["id"], [item["id"] for item in global_quotes])
        before_confirmation_status, before_confirmation_bookings = self.client.request(
            "GET", "/bookings", token=admin_token
        )
        self.assertEqual(before_confirmation_status, 200, before_confirmation_bookings)
        self.assertEqual(before_confirmation_bookings, [])
        customer_quote_status, customer_quote = self.client.request(
            "GET",
            f"/customer/rental-requests/{first_request['id']}/quotation",
            token=customer_token,
        )
        self.assertEqual(customer_quote_status, 200, customer_quote)
        self.assertEqual(customer_quote["status"], "Sent")
        self.assertEqual(customer_quote["rental_request_id"], first_request["id"])
        self.assertEqual(customer_quote["estimated_delivery_date"], estimated_delivery_date.isoformat())
        other_quote_status, _ = self.client.request(
            "GET",
            f"/customer/rental-requests/{first_request['id']}/quotation",
            token=other_customer_token,
        )
        self.assertEqual(other_quote_status, 404)

        notification_status, customer_notifications = self.client.request(
            "GET", "/notifications", token=customer_token
        )
        self.assertEqual(notification_status, 200)
        self.assertIn(
            "rental_request_quotation_sent",
            [item["booking_status"] for item in customer_notifications],
        )
        customer_documents_status, customer_documents = self.client.request(
            "GET", "/documents", token=customer_token
        )
        self.assertEqual(customer_documents_status, 200, customer_documents)
        self.assertEqual([item["id"] for item in customer_documents], [request_document["id"]])
        other_document_status, _ = self.client.request(
            "GET", f"/documents/{request_document['id']}", token=other_customer_token
        )
        self.assertEqual(other_document_status, 404)

        confirm_status, confirmed_booking = self.client.request(
            "POST", f"/rental-listings/requests/{first_request['id']}/confirm",
            token=customer_token,
        )
        self.assertEqual(confirm_status, 200, confirmed_booking)
        self.assertEqual(confirmed_booking["booking_status"], "approved")
        self.assertEqual(confirmed_booking["rental_request_id"], first_request["id"])
        self.assertTrue(confirmed_booking["customer_confirmation_required"])
        self.assertIsNotNone(confirmed_booking["customer_confirmed_at"])
        self.assertEqual(confirmed_booking["equipment_id"], units[0]["id"])
        self.assertEqual(Decimal(str(confirmed_booking["total_amount"])), Decimal("4525.00"))
        self.assertEqual(confirmed_booking["estimated_delivery_date"], estimated_delivery_date.isoformat())
        admin_notification_status, admin_notifications = self.client.request(
            "GET", "/admin/notifications", token=admin_token
        )
        self.assertEqual(admin_notification_status, 200, admin_notifications)
        confirmation_notifications = [
            item for item in admin_notifications
            if item["event_type"] == "rental_request_confirmed"
        ]
        self.assertEqual(len(confirmation_notifications), 1)
        self.assertEqual(confirmation_notifications[0]["booking_id"], confirmed_booking["id"])
        confirmed_quotes_status, confirmed_quotes = self.client.request(
            "GET", "/admin/quotations", token=admin_token
        )
        self.assertEqual(confirmed_quotes_status, 200, confirmed_quotes)
        linked_quote = next(item for item in confirmed_quotes if item["id"] == quote_draft["id"])
        self.assertEqual(linked_quote["booking_id"], confirmed_booking["id"])
        retry_status, retry_booking = self.client.request(
            "POST", f"/rental-listings/requests/{first_request['id']}/confirm",
            token=customer_token,
        )
        self.assertEqual(retry_status, 200, retry_booking)
        self.assertEqual(retry_booking["id"], confirmed_booking["id"])
        _, notifications_after_retry = self.client.request(
            "GET", "/admin/notifications", token=admin_token
        )
        self.assertEqual(
            sum(item["event_type"] == "rental_request_confirmed" for item in notifications_after_retry),
            1,
        )
        with self.session_factory() as session:
            self.assertEqual(session.query(BookingModel).filter_by(rental_request_id=first_request["id"]).count(), 1)
            saved_quote = session.query(QuotationModel).filter_by(rental_request_id=first_request["id"]).one()
            self.assertEqual(saved_quote.booking_id, confirmed_booking["id"])
            self.assertEqual(saved_quote.equipment_id, confirmed_booking["equipment_id"])
            self.assertEqual(saved_quote.status, "Accepted")
            self.assertEqual(saved_quote.estimated_delivery_date, estimated_delivery_date)
            saved_document = session.get(DocumentModel, request_document["id"])
            self.assertEqual(saved_document.booking_id, confirmed_booking["id"])
            self.assertEqual(saved_document.rental_request_id, first_request["id"])
            self.assertEqual(session.get(BookingModel, confirmed_booking["id"]).booking_status, "approved")
            self.assertEqual(session.query(PaymentModel).count(), 0)
            self.assertEqual(session.query(MobilizationModel).count(), 0)

        initial_delivery_schedule_status, initial_delivery_schedule = self.client.request(
            "POST",
            f"/admin/mobilizations/from-booking/{confirmed_booking['id']}",
            {"scheduled_delivery_at": f"{estimated_delivery_date.isoformat()}T12:00:00Z"},
            token=admin_token,
        )
        self.assertEqual(initial_delivery_schedule_status, 201, initial_delivery_schedule)
        self.assertEqual(initial_delivery_schedule["status"], "pending_dispatch")
        changed_delivery_date = estimated_delivery_date + timedelta(days=1)
        updated_schedule_status, updated_schedule = self.client.request(
            "PATCH",
            f"/admin/mobilizations/{initial_delivery_schedule['id']}",
            {"scheduled_delivery_at": f"{changed_delivery_date.isoformat()}T12:00:00Z"},
            token=admin_token,
        )
        self.assertEqual(updated_schedule_status, 200, updated_schedule)
        self.assertEqual(updated_schedule["scheduled_delivery_at"][:10], changed_delivery_date.isoformat())
        _, customer_notifications = self.client.request(
            "GET", "/notifications", token=customer_token
        )
        changed_date_notification = next(
            item for item in customer_notifications
            if item["booking_status"] == "estimated_delivery_changed"
        )
        self.assertEqual(changed_date_notification["booking_id"], confirmed_booking["id"])
        self.assertIn(changed_delivery_date.strftime("%B %d, %Y"), changed_date_notification["message"])
        refreshed_bookings_status, refreshed_bookings = self.client.request(
            "GET", "/bookings", token=customer_token
        )
        self.assertEqual(refreshed_bookings_status, 200, refreshed_bookings)
        refreshed_booking = next(
            item for item in refreshed_bookings if item["id"] == confirmed_booking["id"]
        )
        self.assertEqual(refreshed_booking["estimated_delivery_date"], changed_delivery_date.isoformat())

        customer_documents_status, customer_documents = self.client.request(
            "GET", "/documents", token=customer_token
        )
        self.assertEqual(customer_documents_status, 200, customer_documents)
        self.assertEqual(len(customer_documents), 1)
        self.assertEqual(customer_documents[0]["booking_id"], confirmed_booking["id"])
        for suffix in ("preview", "download"):
            document_file_status, document_file = self.client.request(
                "GET",
                f"/documents/{request_document['id']}/{suffix}",
                token=customer_token,
            )
            self.assertEqual(document_file_status, 200, document_file)
            self.assertEqual(document_file, b"%PDF-1.7\nRental request terms\n%%EOF\n")

        third_status, third_request = self.client.request(
            "POST", f"/rental-listings/{listing_id}/requests",
            {**request_payload, "request_key": "hammer-request-two"}, token=customer_token
        )
        self.assertEqual(third_status, 201)
        self.assertEqual(third_request["kind"], "rental_request")
        self.assertNotEqual(third_request["id"], first_request["id"])
        third_draft_status, third_draft = self.client.request(
            "POST",
            f"/admin/quotations/rental-request/{third_request['id']}",
            {
                "daily_rate": "1500.00",
                "estimated_delivery_date": (start_date + timedelta(days=1)).isoformat(),
            },
            token=admin_token,
        )
        self.assertEqual(third_draft_status, 200, third_draft)

        for unit in units:
            unlink_status, _ = self.client.request(
                "DELETE",
                f"/rental-listings/admin/{listing_id}/physical-units/{unit['id']}",
                token=admin_token,
            )
            self.assertEqual(unlink_status, 204)

        third_approval_status, _ = self.client.request(
            "PATCH", f"/rental-listings/admin/requests/{third_request['id']}",
            {
                "status": "approved",
                "reason": "The requested rental dates are available.",
            },
            token=admin_token,
        )
        self.assertEqual(third_approval_status, 200)
        third_quote_status, third_quote = self.client.request(
            "POST",
            f"/admin/quotations/rental-request/{third_request['id']}",
            {
                "daily_rate": "1500.00",
                "estimated_delivery_date": start_date.isoformat(),
            },
            token=admin_token,
        )
        self.assertEqual(third_quote_status, 200, third_quote)
        third_send_status, third_quote = self.client.request(
            "PATCH",
            f"/admin/quotations/{third_quote['id']}",
            {"status": "Sent"},
            token=admin_token,
        )
        self.assertEqual(third_send_status, 200, third_quote)
        unavailable_status, unavailable = self.client.request(
            "POST", f"/rental-listings/requests/{third_request['id']}/confirm",
            token=customer_token,
        )
        self.assertEqual(unavailable_status, 409, unavailable)
        self.assertIn("No physical unit is available", unavailable["detail"])
        with self.session_factory() as session:
            self.assertEqual(session.query(BookingModel).filter_by(rental_request_id=third_request["id"]).count(), 0)

        fourth_status, fourth_request = self.client.request(
            "POST", f"/rental-listings/{listing_id}/requests",
            {**request_payload, "request_key": "hammer-request-rejected"}, token=customer_token,
        )
        self.assertEqual(fourth_status, 201)
        rejection_status, rejected_request = self.client.request(
            "PATCH", f"/rental-listings/admin/requests/{fourth_request['id']}",
            {
                "status": "rejected",
                "reason": "The requested equipment is unavailable for those dates.",
            },
            token=admin_token,
        )
        self.assertEqual(rejection_status, 200, rejected_request)
        self.assertEqual(rejected_request["status"], "rejected")
        _, customer_notifications = self.client.request(
            "GET", "/notifications", token=customer_token
        )
        self.assertIn("rental_request_approved", [item["booking_status"] for item in customer_notifications])
        self.assertIn("rental_request_rejected", [item["booking_status"] for item in customer_notifications])
        rejected_notification = next(
            item for item in customer_notifications
            if item["booking_status"] == "rental_request_rejected"
        )
        self.assertIn(
            "Rejection reason: The requested equipment is unavailable for those dates.",
            rejected_notification["message"],
        )

        listing_status, customer_listings = self.client.request(
            "GET",
            "/rental-listings",
            token=customer_token,
        )
        self.assertEqual(listing_status, 200)
        hammer_listing = customer_listings[0]
        self.assertEqual(hammer_listing["availability_state"], "request_only")
        self.assertFalse(hammer_listing["can_book"])
        self.assertEqual(hammer_listing["physical_stock"], 0)
        with self.session_factory() as session:
            self.assertEqual(session.query(EquipmentModel).count(), 2)

    def test_admin_rental_listing_patch_requires_admin_and_saves_all_editor_fields(self) -> None:
        admin_token = self.create_admin()
        _, customer_token = self.create_customer_access(
            "rental-listing-save-customer@example.com"
        )
        with self.session_factory() as session:
            catalogue = EquipmentCatalogueModel(
                name="Demolition hammer",
                category="Small Equipment & Tools",
                equipment_size="Small",
                is_active=True,
            )
            session.add(catalogue)
            session.flush()
            listing = RentalListingModel(
                catalogue_entry_id=catalogue.id,
                daily_rate=Decimal("1500.00"),
                is_active=True,
            )
            session.add(listing)
            session.commit()
            listing_id = listing.id

        payload = {
            "daily_rate": 1400,
            "image_url": "https://images.example.test/demolition-hammer.jpg",
            "is_active": False,
        }
        unauthenticated_status, _ = self.client.request(
            "PATCH", f"/rental-listings/admin/{listing_id}", payload
        )
        customer_status, _ = self.client.request(
            "PATCH", f"/rental-listings/admin/{listing_id}", payload, token=customer_token
        )
        invalid_status, invalid = self.client.request(
            "PATCH",
            f"/rental-listings/admin/{listing_id}",
            {**payload, "daily_rate": 0},
            token=admin_token,
        )
        self.assertEqual(unauthenticated_status, 401)
        self.assertEqual(customer_status, 403)
        self.assertEqual(invalid_status, 422, invalid)
        with self.session_factory() as session:
            unchanged = session.get(RentalListingModel, listing_id)
            self.assertEqual(unchanged.daily_rate, Decimal("1500.00"))
            self.assertIsNone(unchanged.image_url)
            self.assertTrue(unchanged.is_active)
        saved_status, saved = self.client.request(
            "PATCH", f"/rental-listings/admin/{listing_id}", payload, token=admin_token
        )
        self.assertEqual(saved_status, 200, saved)
        self.assertEqual(saved["daily_rate"], "1400.00")
        self.assertEqual(saved["image_url"], payload["image_url"])
        self.assertFalse(saved["is_active"])

    def test_equipment_availability_is_derived_from_current_bookings_and_returns(self) -> None:
        customer, customer_token = self.create_customer_access(
            "equipment-availability-customer@example.com"
        )
        admin_token = self.create_admin()
        admin_status, admin = self.client.request("GET", "/auth/me", token=admin_token)
        self.assertEqual(admin_status, 200, admin)

        scenarios = {
            "started_active": (0, "active", "available"),
            "delivered_not_returned": (0, "active", "available"),
            "future_approved": (5, "approved", "available"),
            "pending": (0, "pending", "available"),
            "returned": (0, "completed", "rented"),
            "cancelled": (0, "cancelled", "rented"),
            "rejected": (0, "rejected", "available"),
            "maintenance": (0, "active", "maintenance"),
        }
        equipment_by_case = {}
        booking_by_case = {}
        for label, (start_offset, booking_status, availability_status) in scenarios.items():
            equipment = self.create_test_equipment(
                admin_token,
                customer["id"],
                f"Availability {label}",
            )
            booking, _ = self.create_booking_for_test(
                customer_token,
                equipment["id"],
                start_offset,
            )
            equipment_by_case[label] = equipment
            booking_by_case[label] = booking

        now = datetime.now(timezone.utc)
        with self.session_factory() as session:
            for label, (start_offset, booking_status, availability_status) in scenarios.items():
                equipment = session.get(EquipmentModel, equipment_by_case[label]["id"])
                booking = session.get(BookingModel, booking_by_case[label]["id"])
                equipment.availability_status = availability_status
                booking.booking_status = booking_status
                if label == "delivered_not_returned":
                    session.add(
                        MobilizationModel(
                            booking_id=booking.id,
                            status="collected",
                            destination_address="42 Test Job Site",
                            dispatched_at=now - timedelta(hours=4),
                            delivered_at=now - timedelta(hours=3),
                            collected_at=now - timedelta(hours=2),
                            created_by=admin["id"],
                            updated_by=admin["id"],
                        )
                    )
                elif label == "returned":
                    session.add(
                        MobilizationModel(
                            booking_id=booking.id,
                            status="returned",
                            destination_address="42 Test Job Site",
                            dispatched_at=now - timedelta(hours=4),
                            delivered_at=now - timedelta(hours=3),
                            collected_at=now - timedelta(hours=2),
                            returned_at=now - timedelta(hours=1),
                            created_by=admin["id"],
                            updated_by=admin["id"],
                        )
                    )
            session.commit()

        status_code, equipment_rows = self.client.request(
            "GET", "/equipment", token=admin_token
        )
        self.assertEqual(status_code, 200, equipment_rows)
        status_by_name = {item["name"]: item["availability_status"] for item in equipment_rows}
        expected = {
            "started_active": "rented",
            "delivered_not_returned": "rented",
            "future_approved": "available",
            "pending": "available",
            "returned": "available",
            "cancelled": "available",
            "rejected": "available",
            "maintenance": "maintenance",
        }
        for label, expected_status in expected.items():
            self.assertEqual(
                status_by_name[f"Availability {label}"],
                expected_status,
                label,
            )

        details_status, details = self.client.request(
            "GET",
            f"/equipment/{equipment_by_case['delivered_not_returned']['id']}",
            token=admin_token,
        )
        self.assertEqual(details_status, 200, details)
        self.assertEqual(details["availability_status"], "rented")

    def test_equipment_image_url_is_accepted_and_returned(self) -> None:
        admin_token = self.create_admin()
        customer_status, customer = self.register("image-customer@example.com", "customer")
        self.assertEqual(customer_status, 201, customer)
        equipment_payload = {
            "owner_id": customer["id"],
            "name": "Image Test Excavator",
            "category": "Excavator",
            "daily_rate": 300,
            "image_url": "/equipment/hydraulic-excavator.jpg",
        }

        created_status, equipment = self.client.request(
            "POST",
            "/equipment",
            equipment_payload,
            token=admin_token,
        )
        self.assertEqual(created_status, 201, equipment)
        self.assertEqual(equipment["image_url"], equipment_payload["image_url"])

        read_status, read_equipment = self.client.request(
            "GET",
            f"/equipment/{equipment['id']}",
            token=admin_token,
        )
        self.assertEqual(read_status, 200, read_equipment)
        self.assertEqual(read_equipment["image_url"], equipment_payload["image_url"])

        updated_image_url = "/equipment/updated-excavator.jpg"
        update_status, updated_equipment = self.client.request(
            "PUT",
            f"/equipment/{equipment['id']}",
            {"image_url": updated_image_url},
            token=admin_token,
        )
        self.assertEqual(update_status, 200, updated_equipment)
        self.assertEqual(updated_equipment["image_url"], updated_image_url)

    def test_customer_booking_is_persisted_and_visible_to_admin(self) -> None:
        customer_email = "booking-customer@example.com"
        registration_status, customer = self.register(customer_email, "customer")
        self.assertEqual(registration_status, 201, customer)
        login_status, customer_login = self.login(customer_email)
        self.assertEqual(login_status, 200)
        customer_token = customer_login["access_token"]
        admin_token = self.create_admin()

        equipment_status, equipment = self.client.request(
            "POST",
            "/equipment",
            {
                "owner_id": customer["id"],
                "name": "Booking Test Excavator",
                "category": "Excavator",
                "daily_rate": 125,
            },
            token=admin_token,
        )
        self.assertEqual(equipment_status, 201, equipment)
        start_date = date.today() + timedelta(days=5)
        end_date = start_date + timedelta(days=3)
        booking_payload = {
            "equipment_id": equipment["id"],
            "start_date": start_date.isoformat(),
            "end_date": end_date.isoformat(),
        }

        unauthorized_status, _ = self.client.request(
            "POST", "/bookings", booking_payload
        )
        self.assertEqual(unauthorized_status, 401)
        admin_create_status, _ = self.client.request(
            "POST", "/bookings", booking_payload, token=admin_token
        )
        self.assertEqual(admin_create_status, 403)

        created_status, booking = self.client.request(
            "POST", "/bookings", booking_payload, token=customer_token
        )
        self.assertEqual(created_status, 201, booking)
        self.assertEqual(booking["customer_id"], customer["id"])
        self.assertEqual(booking["equipment_id"], equipment["id"])
        self.assertEqual(booking["total_amount"], "375.00")
        self.assertEqual(booking["booking_status"], "pending")

        duplicate_status, _ = self.client.request(
            "POST", "/bookings", booking_payload, token=customer_token
        )
        self.assertEqual(duplicate_status, 409)

        customer_list_status, customer_bookings = self.client.request(
            "GET", "/bookings", token=customer_token
        )
        self.assertEqual(customer_list_status, 200)
        self.assertEqual(len(customer_bookings), 1)

        admin_list_status, admin_bookings = self.client.request(
            "GET", "/bookings", token=admin_token
        )
        self.assertEqual(admin_list_status, 200)
        self.assertEqual([item["id"] for item in admin_bookings], [booking["id"]])

        customer_update_status, _ = self.client.request(
            "PATCH",
            f"/bookings/{booking['id']}",
            {"booking_status": "approved"},
            token=customer_token,
        )
        self.assertEqual(customer_update_status, 403)

        admin_update_status, updated_booking = self.client.request(
            "PATCH",
            f"/bookings/{booking['id']}",
            {"booking_status": "approved"},
            token=admin_token,
        )
        self.assertEqual(admin_update_status, 200, updated_booking)
        self.assertEqual(updated_booking["booking_status"], "approved")

    def test_customer_booking_list_is_limited_to_the_authenticated_customer(self) -> None:
        admin_token = self.create_admin()
        customer_a, customer_a_token = self.create_customer_access(
            "booking-list-owner@example.com"
        )
        customer_b, customer_b_token = self.create_customer_access(
            "booking-list-other@example.com"
        )
        equipment_a = self.create_test_equipment(
            admin_token, customer_a["id"], "Booking List Owner Excavator"
        )
        equipment_b = self.create_test_equipment(
            admin_token, customer_b["id"], "Booking List Other Excavator"
        )
        booking_a, _ = self.create_booking_for_test(
            customer_a_token, equipment_a["id"], start_offset=8
        )
        booking_b, _ = self.create_booking_for_test(
            customer_b_token, equipment_b["id"], start_offset=8
        )

        customer_status, customer_bookings = self.client.request(
            "GET", "/bookings", token=customer_a_token
        )
        admin_status, admin_bookings = self.client.request(
            "GET", "/bookings", token=admin_token
        )

        self.assertEqual(customer_status, 200, customer_bookings)
        self.assertEqual([item["id"] for item in customer_bookings], [booking_a["id"]])
        self.assertEqual(customer_bookings[0]["customer_id"], customer_a["id"])
        self.assertEqual(admin_status, 200, admin_bookings)
        self.assertEqual(
            {item["id"] for item in admin_bookings},
            {booking_a["id"], booking_b["id"]},
        )

    def test_booking_address_is_optional_normalized_and_customer_scoped(self) -> None:
        admin_token = self.create_admin()
        customer, customer_token = self.create_customer_access(
            "booking-address-owner@example.com"
        )
        other_customer, other_token = self.create_customer_access(
            "booking-address-other@example.com"
        )
        with self.session_factory() as session:
            profile = session.get(UserModel, customer["id"])
            self.assertIsNotNone(profile)
            profile.delivery_address = "Profile address must not be copied"
            session.commit()
        equipment = self.create_test_equipment(
            admin_token,
            customer["id"],
            "Booking Address Excavator",
        )

        addressed_booking, _ = self.create_booking_for_test(
            customer_token,
            equipment["id"],
            start_offset=5,
            delivery_address="  123 Customer Confirmed Road  ",
        )
        self.assertEqual(
            addressed_booking["delivery_address"],
            "123 Customer Confirmed Road",
        )

        legacy_booking, _ = self.create_booking_for_test(
            customer_token,
            equipment["id"],
            start_offset=10,
        )
        self.assertIsNone(legacy_booking["delivery_address"])

        start_date = date.today() + timedelta(days=15)
        blank_create_status, _ = self.client.request(
            "POST",
            "/bookings",
            {
                "equipment_id": equipment["id"],
                "start_date": start_date.isoformat(),
                "end_date": (start_date + timedelta(days=3)).isoformat(),
                "delivery_address": "   ",
            },
            token=customer_token,
        )
        self.assertEqual(blank_create_status, 422)

        update_status, updated_booking = self.client.request(
            "PATCH",
            f"/bookings/{addressed_booking['id']}/delivery-address",
            {"delivery_address": "  456 Updated Job Site  "},
            token=customer_token,
        )
        self.assertEqual(update_status, 200, updated_booking)
        self.assertEqual(updated_booking["delivery_address"], "456 Updated Job Site")
        self.assertEqual(
            updated_booking["booking_status"],
            addressed_booking["booking_status"],
        )

        other_status, _ = self.client.request(
            "PATCH",
            f"/bookings/{addressed_booking['id']}/delivery-address",
            {"delivery_address": "Other customer's address"},
            token=other_token,
        )
        self.assertEqual(other_status, 404)

        blank_status, _ = self.client.request(
            "PATCH",
            f"/bookings/{addressed_booking['id']}/delivery-address",
            {"delivery_address": "   "},
            token=customer_token,
        )
        self.assertEqual(blank_status, 422)

        unexpected_status, _ = self.client.request(
            "PATCH",
            f"/bookings/{addressed_booking['id']}/delivery-address",
            {
                "delivery_address": "A valid address",
                "booking_status": "approved",
            },
            token=customer_token,
        )
        self.assertEqual(unexpected_status, 422)

        admin_status, _ = self.client.request(
            "PATCH",
            f"/bookings/{addressed_booking['id']}/delivery-address",
            {"delivery_address": "Admin cannot use this endpoint"},
            token=admin_token,
        )
        self.assertEqual(admin_status, 403)

        unauthenticated_status, _ = self.client.request(
            "PATCH",
            f"/bookings/{addressed_booking['id']}/delivery-address",
            {"delivery_address": "Unauthenticated update"},
        )
        self.assertEqual(unauthenticated_status, 401)

    def test_booking_response_exposes_only_stored_equipment_specification_fields(self) -> None:
        admin_token = self.create_admin()
        customer, customer_token = self.create_customer_access(
            "booking-equipment-specs@example.com"
        )
        equipment = self.create_test_equipment(
            admin_token,
            customer["id"],
            "Specification Test Carrier",
        )
        update_status, updated_equipment = self.client.request(
            "PUT",
            f"/equipment/{equipment['id']}",
            {"brand": "Acme", "model": "TC-4", "equipment_size": "Medium"},
            token=admin_token,
        )
        self.assertEqual(update_status, 200, updated_equipment)

        booking, _ = self.create_booking_for_test(
            customer_token,
            equipment["id"],
            start_offset=5,
        )
        self.assertEqual(booking["equipment_brand"], "Acme")
        self.assertEqual(booking["equipment_model"], "TC-4")
        self.assertEqual(booking["equipment_size"], "Medium")
        self.assertNotIn("power", booking)
        self.assertNotIn("capacity", booking)
        self.assertNotIn("weight", booking)
        self.assertNotIn("dimensions", booking)
        self.assertNotIn("fuel_type", booking)

    def test_booking_address_cannot_change_after_mobilization_creation(self) -> None:
        admin_token = self.create_admin()
        _, customer_token, _, booking = self.create_approved_mobilization_booking(
            admin_token,
            "mobilized-address-owner@example.com",
        )
        mobilization = self.create_mobilization_for_test(admin_token, booking["id"])
        self.assertEqual(
            mobilization["destination_address"],
            booking["delivery_address"],
        )

        update_status, _ = self.client.request(
            "PATCH",
            f"/bookings/{booking['id']}/delivery-address",
            {"delivery_address": "A later address"},
            token=customer_token,
        )
        self.assertEqual(update_status, 409)

    def test_admin_mobilization_creation_derives_booking_links_and_records_event(self) -> None:
        admin_token = self.create_admin()
        customer, customer_token, equipment, booking = (
            self.create_approved_mobilization_booking(
                admin_token,
                "mobilization-create-owner@example.com",
                delivery_address="  Confirmed Quarry Entrance  ",
            )
        )

        unauthenticated_status, _ = self.client.request(
            "POST",
            f"/admin/mobilizations/from-booking/{booking['id']}",
        )
        self.assertEqual(unauthenticated_status, 401)
        customer_create_status, _ = self.client.request(
            "POST",
            f"/admin/mobilizations/from-booking/{booking['id']}",
            token=customer_token,
        )
        self.assertEqual(customer_create_status, 403)

        forbidden_fields_status, _ = self.client.request(
            "POST",
            f"/admin/mobilizations/from-booking/{booking['id']}",
            {
                "booking_id": booking["id"],
                "customer_id": customer["id"],
                "equipment_id": equipment["id"],
                "status": "returned",
                "destination_address": "Untrusted address",
                "created_by": customer["id"],
                "updated_by": customer["id"],
            },
            token=admin_token,
        )
        self.assertEqual(forbidden_fields_status, 422)

        create_status, mobilization = self.client.request(
            "POST",
            f"/admin/mobilizations/from-booking/{booking['id']}",
            {},
            token=admin_token,
        )
        self.assertEqual(create_status, 201, mobilization)
        self.assertEqual(mobilization["status"], "pending_dispatch")
        self.assertEqual(mobilization["destination_address"], "Confirmed Quarry Entrance")
        self.assertEqual(mobilization["booking_id"], booking["id"])
        self.assertEqual(mobilization["booking"]["id"], booking["id"])
        self.assertEqual(mobilization["booking"]["customer"]["id"], customer["id"])
        self.assertEqual(
            mobilization["booking"]["equipment"]["id"],
            equipment["id"],
        )
        self.assertEqual(mobilization["booking"]["booking_status"], "approved")
        self.assertEqual(
            mobilization["created_by"],
            mobilization["updated_by"],
        )
        self.assertEqual(len(mobilization["status_history"]), 1)
        self.assertIsNone(mobilization["status_history"][0]["previous_status"])
        self.assertEqual(
            mobilization["status_history"][0]["status"],
            "pending_dispatch",
        )
        self.assertEqual(
            mobilization["status_history"][0]["actor_user_id"],
            mobilization["created_by"],
        )
        self.assertEqual(
            mobilization["status_history"][0]["actor_name"],
            "Initial Admin",
        )

        duplicate_status, _ = self.client.request(
            "POST",
            f"/admin/mobilizations/from-booking/{booking['id']}",
            token=admin_token,
        )
        self.assertEqual(duplicate_status, 409)

        with self.session_factory() as session:
            persisted_booking = session.get(BookingModel, booking["id"])
            self.assertIsNotNone(persisted_booking)
            self.assertEqual(persisted_booking.booking_status, "approved")
            self.assertEqual(
                session.query(MobilizationStatusEventModel)
                .filter_by(mobilization_id=mobilization["id"])
                .count(),
                1,
            )
            self.assertIsNotNone(
                session.get(MobilizationModel, mobilization["id"])
            )

    def test_admin_mobilization_creation_requires_approved_booking_and_address(self) -> None:
        admin_token = self.create_admin()
        customer, customer_token = self.create_customer_access(
            "mobilization-prerequisite-owner@example.com"
        )
        equipment = self.create_test_equipment(
            admin_token,
            customer["id"],
            "Mobilization Prerequisite Excavator",
        )
        pending_booking, _ = self.create_booking_for_test(
            customer_token,
            equipment["id"],
            start_offset=5,
            delivery_address="Confirmed Job Site",
        )

        missing_status, _ = self.client.request(
            "POST",
            "/admin/mobilizations/from-booking/999999",
            token=admin_token,
        )
        self.assertEqual(missing_status, 404)
        pending_status, _ = self.client.request(
            "POST",
            f"/admin/mobilizations/from-booking/{pending_booking['id']}",
            token=admin_token,
        )
        self.assertEqual(pending_status, 409)

        addressless_booking, _ = self.create_booking_for_test(
            customer_token,
            equipment["id"],
            start_offset=10,
        )
        approve_status, _ = self.client.request(
            "PATCH",
            f"/bookings/{addressless_booking['id']}",
            {"booking_status": "approved"},
            token=admin_token,
        )
        self.assertEqual(approve_status, 200)

        address_status, address_error = self.client.request(
            "POST",
            f"/admin/mobilizations/from-booking/{addressless_booking['id']}",
            token=admin_token,
        )
        self.assertEqual(address_status, 409, address_error)
        self.assertIn("customer must confirm", address_error["detail"].lower())

        active_addressless_booking, _ = self.create_booking_for_test(
            customer_token,
            equipment["id"],
            start_offset=15,
        )
        for next_status in ("approved", "active"):
            transition_status, _ = self.client.request(
                "PATCH",
                f"/bookings/{active_addressless_booking['id']}",
                {"booking_status": next_status},
                token=admin_token,
            )
            self.assertEqual(transition_status, 200 if next_status == "approved" else 409)
        active_address_status, active_address_error = self.client.request(
            "POST",
            f"/admin/mobilizations/from-booking/{active_addressless_booking['id']}",
            token=admin_token,
        )
        self.assertEqual(active_address_status, 409, active_address_error)
        self.assertIn("customer must confirm", active_address_error["detail"].lower())


        # Simulate a confirmed legacy booking without an address
        # in the isolated integration-test database.
        from datetime import datetime, timezone

        with self.session_factory() as session:
            record = session.get(
                BookingModel, addressless_booking["id"]
            )
            record.customer_confirmed_at = datetime.now(timezone.utc)
            session.commit()

        missing_address_status, missing_address = self.client.request(
            "POST",
            f"/admin/mobilizations/from-booking/{addressless_booking['id']}",
            token=admin_token,
        )

        self.assertEqual(
            missing_address_status, 422, missing_address
        )
        self.assertIn(
            "address", missing_address["detail"].lower()
        )

    def test_admin_can_create_one_pending_mobilization_for_approved_booking(self) -> None:
        admin_token = self.create_admin()
        _, customer_token, _, booking = self.create_approved_mobilization_booking(
            admin_token,
            "mobilization-active-recovery@example.com",
            delivery_address="kozhikode,kerala",
        )
        active_status, active_booking = self.client.request(
            "PATCH",
            f"/bookings/{booking['id']}",
            {"booking_status": "active"},
            token=admin_token,
        )
        self.assertEqual(active_status, 409, active_booking)

        create_status, mobilization = self.client.request(
            "POST",
            f"/admin/mobilizations/from-booking/{booking['id']}",
            {"scheduled_delivery_at": "2027-01-01T06:30:00Z"},
            token=admin_token,
        )
        self.assertEqual(create_status, 201, mobilization)
        self.assertEqual(mobilization["status"], "pending_dispatch")
        self.assertEqual(mobilization["destination_address"], "kozhikode,kerala")
        self.assertTrue(mobilization["scheduled_delivery_at"].startswith("2027-01-01T06:30:00"))
        self.assertEqual(mobilization["booking"]["booking_status"], "approved")
        self.assertIsNone(mobilization["dispatched_at"])
        self.assertIsNone(mobilization["delivered_at"])

        customer_mobilizations_status, customer_mobilizations = self.client.request(
            "GET",
            "/customer/mobilizations",
            token=customer_token,
        )
        self.assertEqual(customer_mobilizations_status, 200, customer_mobilizations)
        customer_mobilization = next(
            item for item in customer_mobilizations if item["id"] == mobilization["id"]
        )
        self.assertTrue(customer_mobilization["scheduled_delivery_at"].startswith("2027-01-01T06:30:00"))

        duplicate_status, duplicate_error = self.client.request(
            "POST",
            f"/admin/mobilizations/from-booking/{booking['id']}",
            token=admin_token,
        )
        self.assertEqual(duplicate_status, 409, duplicate_error)

        with self.session_factory() as session:
            persisted_booking = session.get(BookingModel, booking["id"])
            self.assertEqual(persisted_booking.booking_status, "approved")
            self.assertEqual(
                session.query(MobilizationModel)
                .filter_by(booking_id=booking["id"])
                .count(),
                1,
            )

    def test_admin_mobilization_list_detail_filters_and_authorization(self) -> None:
        admin_token = self.create_admin()
        _, customer_token, _, first_booking = self.create_approved_mobilization_booking(
            admin_token,
            "mobilization-list-first@example.com",
            start_offset=5,
        )
        _, _, _, second_booking = self.create_approved_mobilization_booking(
            admin_token,
            "mobilization-list-second@example.com",
            start_offset=10,
        )
        first_mobilization = self.create_mobilization_for_test(
            admin_token,
            first_booking["id"],
        )
        second_mobilization = self.create_mobilization_for_test(
            admin_token,
            second_booking["id"],
        )

        list_status, mobilizations = self.client.request(
            "GET",
            "/admin/mobilizations",
            token=admin_token,
        )
        self.assertEqual(list_status, 200, mobilizations)
        self.assertEqual(len(mobilizations), 2)

        filter_status, filtered = self.client.request(
            "GET",
            f"/admin/mobilizations?status=pending_dispatch&booking_id={first_booking['id']}",
            token=admin_token,
        )
        self.assertEqual(filter_status, 200, filtered)
        self.assertEqual([item["id"] for item in filtered], [first_mobilization["id"]])

        detail_status, detail = self.client.request(
            "GET",
            f"/admin/mobilizations/{second_mobilization['id']}",
            token=admin_token,
        )
        self.assertEqual(detail_status, 200, detail)
        self.assertEqual(detail["booking"]["id"], second_booking["id"])
        self.assertEqual(detail["status_history"][0]["status"], "pending_dispatch")
        self.assertNotIn("storage_filename", detail)
        self.assertNotIn("hashed_password", detail["booking"]["customer"])

        customer_list_status, _ = self.client.request(
            "GET",
            "/admin/mobilizations",
            token=customer_token,
        )
        self.assertEqual(customer_list_status, 403)
        unauthenticated_status, _ = self.client.request(
            "GET",
            f"/admin/mobilizations/{first_mobilization['id']}",
        )
        self.assertEqual(unauthenticated_status, 401)
        missing_detail_status, _ = self.client.request(
            "GET",
            "/admin/mobilizations/999999",
            token=admin_token,
        )
        self.assertEqual(missing_detail_status, 404)

    def test_admin_mobilization_planning_updates_validate_fields_and_schedules(self) -> None:
        admin_token = self.create_admin()
        _, customer_token, _, booking = self.create_approved_mobilization_booking(
            admin_token,
            "mobilization-plan-owner@example.com",
        )
        mobilization = self.create_mobilization_for_test(admin_token, booking["id"])
        dispatch_at = datetime.now(timezone.utc) + timedelta(days=1)
        delivery_at = dispatch_at + timedelta(hours=2)
        collection_at = delivery_at + timedelta(days=3)
        plan = {
            "delivery_contact_name": "  Site Manager  ",
            "delivery_contact_phone": "+1 206 555 0123",
            "transport_method": "Flatbed",
            "carrier_name": "MECHVO Haulage",
            "vehicle_registration": "ABC-123",
            "delivery_instructions": "  Use north gate  ",
            "driver_name": "Assigned Driver",
            "operator_name": "Assigned Operator",
            "scheduled_dispatch_at": dispatch_at.isoformat(),
            "scheduled_delivery_at": delivery_at.isoformat(),
            "scheduled_collection_at": collection_at.isoformat(),
        }
        update_status, updated = self.client.request(
            "PATCH",
            f"/admin/mobilizations/{mobilization['id']}",
            plan,
            token=admin_token,
        )
        self.assertEqual(update_status, 200, updated)
        self.assertEqual(updated["delivery_contact_name"], "Site Manager")
        self.assertEqual(updated["delivery_instructions"], "Use north gate")
        self.assertEqual(updated["updated_by"], mobilization["created_by"])
        self.assertEqual(len(updated["status_history"]), 1)

        invalid_schedule_status, _ = self.client.request(
            "PATCH",
            f"/admin/mobilizations/{mobilization['id']}",
            {"scheduled_dispatch_at": (delivery_at + timedelta(hours=1)).isoformat()},
            token=admin_token,
        )
        self.assertEqual(invalid_schedule_status, 422)

        invalid_collection_status, _ = self.client.request(
            "PATCH",
            f"/admin/mobilizations/{mobilization['id']}",
            {"scheduled_collection_at": (dispatch_at - timedelta(days=1)).isoformat()},
            token=admin_token,
        )
        self.assertEqual(invalid_collection_status, 422)

        blank_status, _ = self.client.request(
            "PATCH",
            f"/admin/mobilizations/{mobilization['id']}",
            {"driver_name": "   "},
            token=admin_token,
        )
        self.assertEqual(blank_status, 422)

        naive_timestamp_status, _ = self.client.request(
            "PATCH",
            f"/admin/mobilizations/{mobilization['id']}",
            {"scheduled_dispatch_at": "2030-01-01T10:00:00"},
            token=admin_token,
        )
        self.assertEqual(naive_timestamp_status, 422)

        protected_fields_status, _ = self.client.request(
            "PATCH",
            f"/admin/mobilizations/{mobilization['id']}",
            {
                "status": "returned",
                "destination_address": "Tampered address",
                "booking_id": 999,
                "customer_id": 999,
                "equipment_id": 999,
                "created_by": 999,
                "updated_by": 999,
                "dispatched_at": datetime.now(timezone.utc).isoformat(),
            },
            token=admin_token,
        )
        self.assertEqual(protected_fields_status, 422)

        customer_update_status, _ = self.client.request(
            "PATCH",
            f"/admin/mobilizations/{mobilization['id']}",
            {"driver_name": "Customer attempt"},
            token=customer_token,
        )
        self.assertEqual(customer_update_status, 403)
        missing_update_status, _ = self.client.request(
            "PATCH",
            "/admin/mobilizations/999999",
            {"driver_name": "Missing record"},
            token=admin_token,
        )
        self.assertEqual(missing_update_status, 404)

    def test_admin_can_create_and_read_all_inspection_types_without_side_effects(self) -> None:
        admin_token = self.create_admin()
        _, _, _, booking = self.create_approved_mobilization_booking(
            admin_token,
            "mobilization-inspection-owner@example.com",
        )
        mobilization = self.create_mobilization_for_test(admin_token, booking["id"])
        inspector_id = mobilization["created_by"]
        original_total = Decimal(booking["total_amount"])

        dispatch_status, dispatch = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization['id']}/inspections/dispatch",
            self.complete_inspection_payload("dispatch", {
                "result": "pass",
                "observations": "  Pre-dispatch condition checked  ",
                "checklist_items": [
                    {
                        "item_code": "pre-start",
                        "label": "Pre-start condition",
                        "result": "pass",
                    },
                    {
                        "item_code": "seal-check",
                        "label": "Seal check",
                        "result": "not_applicable",
                    },
                ],
            }),
            token=admin_token,
            headers={"Idempotency-Key": secrets.token_urlsafe(24)},
        )
        self.assertEqual(dispatch_status, 201, dispatch)
        self.assertEqual(dispatch["inspection_type"], "dispatch")
        self.assertEqual(dispatch["result"], "pass")
        self.assertEqual(dispatch["observations"], "Pre-dispatch condition checked")
        self.assertEqual(dispatch["proposed_damage_charge"], "0.00")
        self.assertEqual(dispatch["proposed_other_charge"], "0.00")
        self.assertEqual(dispatch["inspected_by"]["id"], inspector_id)
        self.assertNotIn("hashed_password", dispatch["inspected_by"])
        self.assertIsNotNone(dispatch["inspected_at"])
        items_by_code = {
            item["item_code"]: item for item in dispatch["checklist_items"]
        }
        self.assertEqual(items_by_code["pre-start"]["checked_by"], inspector_id)
        self.assertEqual(items_by_code["pre-start"]["checker"]["id"], inspector_id)
        self.assertIsNotNone(items_by_code["pre-start"]["checked_at"])
        self.assertIsNotNone(items_by_code["seal-check"]["checked_by"])
        self.assertIsNotNone(items_by_code["seal-check"]["checked_at"])
        self.assertIsNotNone(items_by_code["seal-check"]["checker"])

        delivery_status, delivery = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization['id']}/inspections/delivery",
            self.complete_inspection_payload("delivery", {
                "result": "issues_found",
                "observations": "Minor issue recorded for later review.",
                "checklist_items": [
                    {
                        "item_code": "arrival-condition",
                        "label": "Arrival condition",
                        "result": "fail",
                        "notes": "A damaged guard was observed.",
                    }
                ],
            }),
            token=admin_token,
            headers={"Idempotency-Key": secrets.token_urlsafe(24)},
        )
        self.assertEqual(delivery_status, 201, delivery)
        self.assertEqual(delivery["inspection_type"], "delivery")
        self.assertEqual(delivery["checklist_items"][0]["result"], "fail")
        self.assertEqual(
            delivery["checklist_items"][0]["notes"],
            "A damaged guard was observed.",
        )
        self.assertEqual(delivery["proposed_damage_charge"], "0.00")

        return_status, return_inspection = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization['id']}/inspections/return",
            self.complete_inspection_payload("return", {
                "result": "issues_found",
                "observations": "Return damage recorded.",
                "proposed_damage_charge": "120.50",
                "proposed_other_charge": "25.00",
                "checklist_items": [
                    {
                        "item_code": "return-condition",
                        "label": "Return condition",
                        "result": "fail",
                        "notes": "Hydraulic hose damage.",
                    }
                ],
            }),
            token=admin_token,
            headers={"Idempotency-Key": secrets.token_urlsafe(24)},
        )
        self.assertEqual(return_status, 201, return_inspection)
        self.assertEqual(return_inspection["inspection_type"], "return")
        self.assertEqual(return_inspection["proposed_damage_charge"], "120.50")
        self.assertEqual(return_inspection["proposed_other_charge"], "25.00")

        list_status, inspections = self.client.request(
            "GET",
            f"/admin/mobilizations/{mobilization['id']}/inspections",
            token=admin_token,
        )
        self.assertEqual(list_status, 200, inspections)
        self.assertEqual(
            [inspection["inspection_type"] for inspection in inspections],
            ["dispatch", "delivery", "return"],
        )
        detail_status, detail = self.client.request(
            "GET",
            f"/admin/mobilizations/{mobilization['id']}/inspections/"
            f"{return_inspection['id']}",
            token=admin_token,
        )
        self.assertEqual(detail_status, 200, detail)
        self.assertEqual(detail["id"], return_inspection["id"])
        self.assertNotIn("storage_filename", detail)
        self.assertNotIn("hashed_password", detail["inspected_by"])

        with self.session_factory() as session:
            persisted_booking = session.get(BookingModel, booking["id"])
            persisted_mobilization = session.get(
                MobilizationModel,
                mobilization["id"],
            )
            self.assertIsNotNone(persisted_booking)
            self.assertIsNotNone(persisted_mobilization)
            self.assertEqual(persisted_booking.booking_status, "approved")
            self.assertEqual(persisted_booking.total_amount, original_total)
            self.assertEqual(persisted_mobilization.status, "pending_dispatch")
            self.assertEqual(
                session.query(MobilizationStatusEventModel)
                .filter_by(mobilization_id=mobilization["id"])
                .count(),
                1,
            )
            self.assertEqual(
                session.query(PaymentModel)
                .filter_by(booking_id=booking["id"])
                .count(),
                0,
            )
            self.assertEqual(
                session.query(DocumentModel)
                .filter_by(
                    booking_id=booking["id"],
                    document_type="invoice",
                )
                .count(),
                0,
            )
            self.assertEqual(
                session.query(MobilizationInspectionModel)
                .filter_by(mobilization_id=mobilization["id"])
                .count(),
                3,
            )

    def test_inspection_idempotency_replays_by_type_and_allows_new_keys(self) -> None:
        admin_token = self.create_admin()
        _, _, _, booking = self.create_approved_mobilization_booking(
            admin_token,
            "mobilization-inspection-idempotency@example.com",
        )
        mobilization = self.create_mobilization_for_test(admin_token, booking["id"])
        key = "inspection-save-retry-1"
        payloads = {
            "dispatch": {
                "result": "pass",
                "observations": "Condition checked.",
                "checklist_items": [
                    {
                        "item_code": "condition",
                        "label": "Condition",
                        "result": "pass",
                    },
                ],
            },
            "delivery": {
                "result": "pass",
                "observations": "Handover checked.",
                "checklist_items": [],
            },
            "return": {
                "result": "pass",
                "observations": "Return checked.",
                "proposed_damage_charge": "0.00",
                "proposed_other_charge": "0.00",
                "checklist_items": [],
            },
        }

        created = {}
        for inspection_type, payload in payloads.items():
            create_status, inspection = self.create_mobilization_inspection(
                admin_token,
                mobilization["id"],
                inspection_type,
                payload,
                idempotency_key=key,
            )
            self.assertEqual(create_status, 201, inspection)
            created[inspection_type] = inspection

            retry_status, retried = self.create_mobilization_inspection(
                admin_token,
                mobilization["id"],
                inspection_type,
                payload,
                idempotency_key=key,
            )
            self.assertEqual(retry_status, 200, retried)
            self.assertEqual(retried["id"], inspection["id"])

        conflict_status, conflict = self.create_mobilization_inspection(
            admin_token,
            mobilization["id"],
            "dispatch",
            {**payloads["dispatch"], "observations": "Changed payload."},
            idempotency_key=key,
        )
        self.assertEqual(conflict_status, 409, conflict)

        new_key_status, new_inspection = self.create_mobilization_inspection(
            admin_token,
            mobilization["id"],
            "dispatch",
            payloads["dispatch"],
            idempotency_key="inspection-save-new-2",
        )
        self.assertEqual(new_key_status, 201, new_inspection)
        self.assertNotEqual(new_inspection["id"], created["dispatch"]["id"])

        with self.session_factory() as session:
            inspections = (
                session.query(MobilizationInspectionModel)
                .filter_by(mobilization_id=mobilization["id"])
                .all()
            )
            self.assertEqual(len(inspections), 4)
            self.assertEqual(
                {inspection.inspection_type for inspection in inspections},
                {"dispatch", "delivery", "return"},
            )

        missing_key_status, _ = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization['id']}/inspections/dispatch",
            payloads["dispatch"],
            token=admin_token,
        )
        self.assertEqual(missing_key_status, 422)

    def test_inspection_requests_reject_spoofing_invalid_data_and_extra_fields(self) -> None:
        admin_token = self.create_admin()
        _, _, _, booking = self.create_approved_mobilization_booking(
            admin_token,
            "mobilization-inspection-validation@example.com",
        )
        mobilization = self.create_mobilization_for_test(admin_token, booking["id"])
        base_path = f"/admin/mobilizations/{mobilization['id']}/inspections"
        pass_payload = {"result": "pass"}

        invalid_requests = [
            (
                f"{base_path}/dispatch",
                {"result": "pending"},
            ),
            (
                f"{base_path}/dispatch",
                {"result": "pass", "inspection_type": "return"},
            ),
            (
                f"{base_path}/dispatch",
                {"result": "pass", "inspected_by": 123},
            ),
            (
                f"{base_path}/dispatch",
                {
                    "result": "pass",
                    "proposed_damage_charge": "0.00",
                },
            ),
            (
                f"{base_path}/delivery",
                {
                    "result": "pass",
                    "proposed_other_charge": "1.00",
                },
            ),
            (
                f"{base_path}/return",
                {
                    "result": "pass",
                    "proposed_damage_charge": "-0.01",
                },
            ),
            (
                f"{base_path}/return",
                {
                    "result": "pass",
                    "proposed_other_charge": "-0.01",
                },
            ),
            (
                f"{base_path}/return",
                {"result": "invalid-result"},
            ),
            (
                f"{base_path}/dispatch",
                {
                    "result": "pass",
                    "checklist_items": [
                        {
                            "item_code": "duplicate",
                            "label": "First item",
                            "result": "pass",
                        },
                        {
                            "item_code": " DUPLICATE ",
                            "label": "Second item",
                            "result": "pass",
                        },
                    ],
                },
            ),
            (
                f"{base_path}/dispatch",
                {
                    "result": "pass",
                    "checklist_items": [
                        {"item_code": "  ", "label": "Valid label", "result": "pass"}
                    ],
                },
            ),
            (
                f"{base_path}/dispatch",
                {
                    "result": "pass",
                    "checklist_items": [
                        {"item_code": "valid-code", "label": "  ", "result": "pass"}
                    ],
                },
            ),
            (
                f"{base_path}/dispatch",
                {
                    "result": "pass",
                    "checklist_items": [
                        {
                            "item_code": "valid-code",
                            "label": "Valid label",
                            "result": "fail",
                        }
                    ],
                },
            ),
            (
                f"{base_path}/dispatch",
                {
                    "result": "pass",
                    "unexpected": True,
                },
            ),
            (
                f"{base_path}/dispatch",
                {
                    "result": "pass",
                    "checklist_items": [
                        {
                            "item_code": "valid-code",
                            "label": "Valid label",
                            "result": "pass",
                            "checked_by": 123,
                        }
                    ],
                },
            ),
        ]
        for path, payload in invalid_requests:
            with self.subTest(path=path, payload=payload):
                response_status, _ = self.client.request(
                    "POST",
                    path,
                    payload,
                    token=admin_token,
                    headers={"Idempotency-Key": secrets.token_urlsafe(24)},
                )
                self.assertEqual(response_status, 422)

        complete = self.complete_inspection_payload(
            "dispatch", {"result": "pass"}
        )

        for invalid in [
            {"result": "pass", "checklist_items": []},
            {
                **complete,
                "checklist_items": complete["checklist_items"][:-1],
            },
            {
                **complete,
                "checklist_items": [
                    {**item, "result": "pending"}
                    for item in complete["checklist_items"]
                ],
            },
        ]:
            response_status, response = self.client.request(
                "POST",
                f"{base_path}/dispatch",
                invalid,
                token=admin_token,
                headers={"Idempotency-Key": secrets.token_urlsafe(24)},
            )
            self.assertEqual(response_status, 422, response)

        invalid_type_status, _ = self.client.request(
            "POST",
            f"{base_path}/inspection-type-not-supported",
            pass_payload,
            token=admin_token,
        )
        self.assertEqual(invalid_type_status, 405)

        with self.session_factory() as session:
            self.assertEqual(
                session.query(MobilizationInspectionModel)
                .filter_by(mobilization_id=mobilization["id"])
                .count(),
                0,
            )

    def test_inspection_routes_enforce_admin_access_and_require_mobilization(self) -> None:
        admin_token = self.create_admin()
        _, customer_token, _, booking = self.create_approved_mobilization_booking(
            admin_token,
            "mobilization-inspection-access@example.com",
        )
        mobilization = self.create_mobilization_for_test(admin_token, booking["id"])
        create_status, inspection = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization['id']}/inspections/dispatch",
            self.complete_inspection_payload(
                "dispatch", {"result": "pass"}
            ),
            token=admin_token,
            headers={"Idempotency-Key": secrets.token_urlsafe(24)},
        )
        self.assertEqual(create_status, 201, inspection)
        detail_path = (
            f"/admin/mobilizations/{mobilization['id']}/inspections/"
            f"{inspection['id']}"
        )
        list_path = f"/admin/mobilizations/{mobilization['id']}/inspections"

        for method, path, body in (
            ("POST", f"{list_path}/delivery", {"result": "pass"}),
            ("GET", list_path, None),
            ("GET", detail_path, None),
        ):
            customer_status, _ = self.client.request(
                method,
                path,
                body,
                token=customer_token,
                headers=(
                    {"Idempotency-Key": secrets.token_urlsafe(24)}
                    if method == "POST"
                    else None
                ),
            )
            self.assertEqual(customer_status, 403)
            unauthenticated_status, _ = self.client.request(
                method,
                path,
                body,
                headers=(
                    {"Idempotency-Key": secrets.token_urlsafe(24)}
                    if method == "POST"
                    else None
                ),
            )
            self.assertEqual(unauthenticated_status, 401)

        missing_post_status, _ = self.client.request(
            "POST",
            "/admin/mobilizations/999999/inspections/dispatch",
            {"result": "pass"},
            token=admin_token,
            headers={"Idempotency-Key": secrets.token_urlsafe(24)},
        )
        self.assertEqual(missing_post_status, 404)
        missing_list_status, _ = self.client.request(
            "GET",
            "/admin/mobilizations/999999/inspections",
            token=admin_token,
        )
        self.assertEqual(missing_list_status, 404)
        missing_detail_status, _ = self.client.request(
            "GET",
            "/admin/mobilizations/999999/inspections/1",
            token=admin_token,
        )
        self.assertEqual(missing_detail_status, 404)
        wrong_parent_status, _ = self.client.request(
            "GET",
            f"/admin/mobilizations/{mobilization['id']}/inspections/999999",
            token=admin_token,
        )
        self.assertEqual(wrong_parent_status, 404)

    def test_inspection_and_checklist_creation_roll_back_together_on_failure(self) -> None:
        admin_token = self.create_admin()
        _, _, _, booking = self.create_approved_mobilization_booking(
            admin_token,
            "mobilization-inspection-rollback@example.com",
        )
        mobilization = self.create_mobilization_for_test(admin_token, booking["id"])

        def fail_checklist_insert(mapper: Any, connection: Any, target: Any) -> None:
            raise IntegrityError(
                "injected checklist insert failure",
                {},
                RuntimeError("injected failure"),
            )

        event.listen(
            MobilizationChecklistItemModel,
            "before_insert",
            fail_checklist_insert,
        )
        try:
            response_status, _ = self.client.request(
                "POST",
                f"/admin/mobilizations/{mobilization['id']}/inspections/dispatch",
                self.complete_inspection_payload("dispatch", {
                    "result": "pass",
                    "checklist_items": [
                        {
                            "item_code": "will-fail",
                            "label": "Injected failure",
                            "result": "pass",
                        }
                    ],
                }),
                token=admin_token,
                headers={"Idempotency-Key": secrets.token_urlsafe(24)},
            )
        finally:
            event.remove(
                MobilizationChecklistItemModel,
                "before_insert",
                fail_checklist_insert,
            )
        self.assertEqual(response_status, 409)

        with self.session_factory() as session:
            self.assertEqual(
                session.query(MobilizationInspectionModel)
                .filter_by(mobilization_id=mobilization["id"])
                .count(),
                0,
            )
            self.assertEqual(
                session.query(MobilizationChecklistItemModel).count(),
                0,
            )
            persisted_mobilization = session.get(
                MobilizationModel,
                mobilization["id"],
            )
            persisted_booking = session.get(BookingModel, booking["id"])
            self.assertEqual(persisted_mobilization.status, "pending_dispatch")
            self.assertEqual(persisted_booking.booking_status, "approved")

    def test_mobilization_status_workflow_requires_inspections_and_updates_booking(self) -> None:
        admin_token = self.create_admin()
        customer, customer_token, equipment, booking = (
            self.create_approved_mobilization_booking(
                admin_token,
                "mobilization-workflow@example.com",
            )
        )
        mobilization = self.create_mobilization_for_test(
            admin_token,
            booking["id"],
        )
        with self.session_factory() as session:
            self.assertIsNone(
                session.get(
                    MobilizationModel,
                    mobilization["id"],
                ).delivery_inspection_id
            )
        mobilization_id = mobilization["id"]

        self.assertEqual(
            self.client.request(
                "PATCH",
                f"/bookings/{booking['id']}",
                {"booking_status": "active"},
                token=admin_token,
            )[0],
            409,
        )
        self.assertEqual(
            self.client.request(
                "POST",
                f"/admin/mobilizations/{mobilization_id}/dispatch",
            )[0],
            401,
        )
        self.assertEqual(
            self.client.request(
                "POST",
                f"/admin/mobilizations/{mobilization_id}/dispatch",
                token=customer_token,
            )[0],
            403,
        )

        status_code, response = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization_id}/dispatch",
            {"dispatched_at": "2000-01-01T00:00:00Z"},
            token=admin_token,
        )
        self.assertEqual(status_code, 422, response)
        status_code, inspection = self.create_mobilization_inspection(
            admin_token,
            mobilization_id,
            "dispatch",
            {
                "result": "pass",
                "checklist_items": [
                    {
                        "item_code": "pre-start",
                        "label": "Pre-start condition",
                        "result": "pass",
                    },
                    {
                        "item_code": "safety-guard",
                        "label": "Safety guard",
                        "result": "not_applicable",
                    },
                ],
            },
        )
        self.assertEqual(status_code, 201, inspection)
        status_code, dispatched = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization_id}/dispatch",
            {"note": "Dispatch inspection completed."},
            token=admin_token,
        )
        self.assertEqual(status_code, 200, dispatched)
        self.assertEqual(dispatched["status"], "dispatched")
        self.assertIsNotNone(dispatched["dispatched_at"])
        self.assertEqual(
            dispatched["status_history"][-1]["actor_user_id"],
            mobilization["created_by"],
        )

        status_code, _ = self.create_mobilization_inspection(
            admin_token,
            mobilization_id,
            "delivery",
            {"result": "pass"},
        )
        self.assertEqual(status_code, 201)
        status_code, response = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization_id}/deliver",
            {"delivered_at": "2000-01-01T00:00:00Z"},
            token=admin_token,
        )
        self.assertEqual(status_code, 422, response)
        status_code, delivered = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization_id}/deliver",
            token=admin_token,
        )
        self.assertEqual(status_code, 200, delivered)
        self.assertEqual(delivered["status"], "delivered")
        self.assertIsNotNone(delivered["delivered_at"])
        self.assertEqual(delivered["booking"]["booking_status"], "active")

        self.assertEqual(
            self.client.request(
                "PATCH",
                f"/bookings/{booking['id']}",
                {"booking_status": "completed"},
                token=admin_token,
            )[0],
            409,
        )
        self.assertEqual(
            self.client.request(
                "POST",
                f"/bookings/{booking['id']}/cancel",
                token=customer_token,
            )[0],
            409,
        )
        past_schedule = (datetime.now(timezone.utc) - timedelta(days=1)).isoformat()
        self.assertEqual(
            self.client.request(
                "POST",
                f"/admin/mobilizations/{mobilization_id}/schedule-return",
                {"scheduled_collection_at": past_schedule},
                token=admin_token,
            )[0],
            422,
        )
        schedule = (datetime.now(timezone.utc) + timedelta(days=2)).isoformat()
        status_code, scheduled = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization_id}/schedule-return",
            {"scheduled_collection_at": schedule},
            token=admin_token,
        )
        self.assertEqual(status_code, 200, scheduled)
        self.assertEqual(scheduled["status"], "return_scheduled")

        status_code, response = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization_id}/collect",
            {"collected_at": "2000-01-01T00:00:00Z"},
            token=admin_token,
        )
        self.assertEqual(status_code, 422, response)
        status_code, collected = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization_id}/collect",
            token=admin_token,
        )
        self.assertEqual(status_code, 200, collected)
        self.assertEqual(collected["status"], "collected")
        self.assertIsNotNone(collected["collected_at"])
        self.assertEqual(collected["booking"]["booking_status"], "active")
        self.assertEqual(
            self.client.request(
                "POST",
                f"/admin/mobilizations/{mobilization_id}/complete-return",
                token=admin_token,
            )[0],
            409,
        )

        status_code, return_inspection = self.create_mobilization_inspection(
            admin_token,
            mobilization_id,
            "return",
            {
                "result": "issues_found",
                "observations": "One attachment was damaged on return.",
                "proposed_damage_charge": "100.00",
            },
        )
        self.assertEqual(status_code, 201, return_inspection)
        status_code, returned = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization_id}/complete-return",
            {"note": "Return inspection recorded; charge remains a proposal."},
            token=admin_token,
        )
        self.assertEqual(status_code, 409, returned)
        status_code, passing_inspection = self.create_mobilization_inspection(
            admin_token,
            mobilization_id,
            "return",
            {"result": "pass"},
        )
        self.assertEqual(status_code, 201, passing_inspection)
        status_code, returned = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization_id}/complete-return",
            {"note": "Passing return inspection recorded."},
            token=admin_token,
        )
        self.assertEqual(status_code, 200, returned)
        self.assertEqual(returned["status"], "returned")
        self.assertIsNotNone(returned["returned_at"])
        self.assertEqual(returned["booking"]["booking_status"], "completed")
        self.assertEqual(
            [item["status"] for item in returned["status_history"]],
            [
                "pending_dispatch",
                "dispatched",
                "delivered",
                "return_scheduled",
                "collected",
                "returned",
            ],
        )
        self.assertEqual(
            self.client.request(
                "POST",
                f"/admin/mobilizations/{mobilization_id}/dispatch",
                token=admin_token,
            )[0],
            409,
        )
        with self.session_factory() as session:
            self.assertEqual(session.query(PaymentModel).count(), 0)
            persisted_booking = session.get(BookingModel, booking["id"])
            self.assertEqual(
                persisted_booking.total_amount,
                Decimal(booking["total_amount"]),
            )
            self.assertEqual(persisted_booking.booking_status, "completed")
            self.assertEqual(
                session.query(MobilizationModel)
                .filter_by(id=mobilization_id)
                .one()
                .updated_by,
                mobilization["created_by"],
            )

    def test_customer_mobilization_tracking_is_owner_scoped_and_sanitized(self) -> None:
        admin_token = self.create_admin()
        _, customer_token, _, booking = self.create_approved_mobilization_booking(
            admin_token,
            "customer-mobilization-tracking@example.com",
            delivery_address="Customer Job Site, Lot 12",
        )
        mobilization = self.create_mobilization_for_test(
            admin_token,
            booking["id"],
        )
        _, other_customer_token, _, other_booking = (
            self.create_approved_mobilization_booking(
                admin_token,
                "other-customer-mobilization-tracking@example.com",
                delivery_address="Another Customer Site",
            )
        )
        other_mobilization = self.create_mobilization_for_test(
            admin_token,
            other_booking["id"],
        )

        now = datetime.now(timezone.utc)
        planned_dispatch = now + timedelta(days=7)
        planned_delivery = now + timedelta(days=8)
        planned_collection = now + timedelta(days=12)
        plan_status, plan = self.client.request(
            "PATCH",
            f"/admin/mobilizations/{mobilization['id']}",
            {
                "scheduled_dispatch_at": planned_dispatch.isoformat(),
                "scheduled_delivery_at": planned_delivery.isoformat(),
                "scheduled_collection_at": planned_collection.isoformat(),
                "delivery_contact_phone": "+1 206 555 0199",
                "driver_name": "Private Driver Name",
                "operator_name": "Private Operator Name",
                "delivery_instructions": "Admin-only gate code.",
            },
            token=admin_token,
        )
        self.assertEqual(plan_status, 200, plan)

        self.assertEqual(
            self.client.request(
                "GET",
                "/customer/mobilizations",
            )[0],
            401,
        )
        self.assertEqual(
            self.client.request(
                "GET",
                "/customer/mobilizations",
                token=admin_token,
            )[0],
            403,
        )
        list_status, listed = self.client.request(
            "GET",
            (
                "/customer/mobilizations?status=pending_dispatch"
                f"&customer_id={other_booking['customer_id']}"
            ),
            token=customer_token,
        )
        self.assertEqual(list_status, 200, listed)
        self.assertEqual([item["id"] for item in listed], [mobilization["id"]])
        self.assertEqual(
            self.client.request(
                "GET",
                f"/customer/mobilizations/{mobilization['id']}",
            )[0],
            401,
        )
        self.assertEqual(
            self.client.request(
                "GET",
                f"/customer/mobilizations/{mobilization['id']}",
                token=admin_token,
            )[0],
            403,
        )
        detail_status, tracking = self.client.request(
            "GET",
            f"/customer/mobilizations/{mobilization['id']}",
            token=customer_token,
        )
        self.assertEqual(detail_status, 200, tracking)
        self.assertEqual(tracking["booking"]["booking_number"], f"BK-{booking['id']}")
        self.assertEqual(tracking["booking"]["equipment_name"], booking["equipment_name"])
        self.assertEqual(tracking["booking"]["start_date"], booking["start_date"])
        self.assertEqual(tracking["booking"]["end_date"], booking["end_date"])
        self.assertEqual(tracking["destination_address"], "Customer Job Site, Lot 12")
        self.assertEqual(
            tracking["scheduled_dispatch_at"],
            planned_dispatch.replace(tzinfo=None).isoformat(),
        )
        self.assertEqual(
            tracking["scheduled_delivery_at"],
            planned_delivery.replace(tzinfo=None).isoformat(),
        )
        self.assertEqual(
            tracking["scheduled_collection_at"],
            planned_collection.replace(tzinfo=None).isoformat(),
        )
        self.assertIsNone(tracking["dispatched_at"])
        self.assertIsNone(tracking["delivered_at"])
        self.assertIsNone(tracking["collected_at"])
        self.assertIsNone(tracking["returned_at"])
        self.assertIsNone(tracking["delivery_inspection"])
        self.assertIsNone(tracking["return_inspection"])
        self.assertNotIn("driver_name", tracking)
        self.assertNotIn("operator_name", tracking)
        self.assertNotIn("delivery_contact_phone", tracking)
        self.assertNotIn("delivery_instructions", tracking)
        self.assertNotIn("status_history", tracking)
        self.assertNotIn("created_by", tracking)
        self.assertNotIn("updated_by", tracking)
        self.assertNotIn(
            "Private Driver Name",
            json.dumps(tracking),
        )
        self.assertNotIn(
            "Admin-only gate code.",
            json.dumps(tracking),
        )
        self.assertEqual(
            self.client.request(
                "GET",
                f"/customer/mobilizations/{other_mobilization['id']}",
                token=customer_token,
            )[0],
            404,
        )

        delivery_inspection = self.deliver_mobilization_for_test(
            admin_token,
            mobilization["id"],
            {
                "result": "issues_found",
                "observations": "Private Admin delivery observation.",
            },
        )
        later_inspection_status, later_inspection = (
            self.create_mobilization_inspection(
                admin_token,
                mobilization["id"],
                "delivery",
                {"result": "pass"},
            )
        )
        self.assertEqual(later_inspection_status, 201, later_inspection)
        with self.session_factory() as session:
            persisted_mobilization = session.get(
                MobilizationModel,
                mobilization["id"],
            )
            post_delivery_inspection = session.get(
                MobilizationInspectionModel,
                later_inspection["id"],
            )
            post_delivery_inspection.inspected_at = (
                persisted_mobilization.delivered_at + timedelta(microseconds=1)
            )
            session.commit()

        detail_status, tracking = self.client.request(
            "GET",
            f"/customer/mobilizations/{mobilization['id']}",
            token=customer_token,
        )
        self.assertEqual(detail_status, 200, tracking)
        self.assertEqual(tracking["status"], "delivered")
        self.assertIsNotNone(tracking["dispatched_at"])
        self.assertIsNotNone(tracking["delivered_at"])
        self.assertEqual(
            tracking["delivery_inspection"]["result"],
            "issues_found",
        )
        self.assertEqual(
            datetime.fromisoformat(
                tracking["delivery_inspection"]["inspected_at"].replace(
                    "Z",
                    "+00:00",
                )
            ).replace(tzinfo=None),
            datetime.fromisoformat(
                delivery_inspection["inspected_at"].replace(
                    "Z",
                    "+00:00",
                )
            ).replace(tzinfo=None),
        )
        self.assertNotIn("observations", tracking["delivery_inspection"])
        self.assertNotIn("proposed_damage_charge", tracking["delivery_inspection"])
        self.assertNotIn(
            "Private Admin delivery observation.",
            json.dumps(tracking),
        )
        status_filter, returned_status_results = self.client.request(
            "GET",
            "/customer/mobilizations?status=delivered",
            token=customer_token,
        )
        self.assertEqual(status_filter, 200, returned_status_results)
        self.assertEqual(
            [item["id"] for item in returned_status_results],
            [mobilization["id"]],
        )

        collection_status, scheduled = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization['id']}/schedule-return",
            {
                "scheduled_collection_at": (
                    datetime.now(timezone.utc) + timedelta(days=14)
                ).isoformat()
            },
            token=admin_token,
        )
        self.assertEqual(collection_status, 200, scheduled)
        collection_status, collected = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization['id']}/collect",
            token=admin_token,
        )
        self.assertEqual(collection_status, 200, collected)
        return_inspection_status, _ = self.create_mobilization_inspection(
            admin_token,
            mobilization["id"],
            "return",
            {
                "result": "issues_found",
                "observations": "Private Admin return observation.",
                "proposed_damage_charge": "850.00",
            },
        )
        self.assertEqual(return_inspection_status, 201)
        return_status, return_error = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization['id']}/complete-return",
            token=admin_token,
        )
        self.assertEqual(return_status, 409, return_error)
        detail_status, tracking = self.client.request(
            "GET",
            f"/customer/mobilizations/{mobilization['id']}",
            token=customer_token,
        )
        self.assertEqual(detail_status, 200, tracking)
        self.assertEqual(tracking["status"], "collected")
        self.assertIsNotNone(tracking["collected_at"])
        self.assertIsNone(tracking["returned_at"])
        self.assertEqual(tracking["return_inspection"]["result"], "issues_found")
        self.assertNotIn("observations", tracking["return_inspection"])
        self.assertNotIn(
            "proposed_damage_charge",
            tracking["return_inspection"],
        )
        self.assertNotIn(
            "Private Admin return observation.",
            json.dumps(tracking),
        )
        collected_status_filter, collected_results = self.client.request(
            "GET",
            "/customer/mobilizations?status=collected",
            token=customer_token,
        )
        self.assertEqual(collected_status_filter, 200, collected_results)
        self.assertEqual(
            [item["id"] for item in collected_results],
            [mobilization["id"]],
        )
        self.assertEqual(
            self.client.request(
                "GET",
                "/customer/mobilizations",
                token=other_customer_token,
            )[0],
            200,
        )

    def test_customer_delivery_acknowledgment_validation_ownership_and_duplicates(self) -> None:
        admin_token = self.create_admin()
        _, owner_token, _, owner_booking = self.create_approved_mobilization_booking(
            admin_token,
            "delivery-ack-owner@example.com",
        )
        owner_mobilization = self.create_mobilization_for_test(
            admin_token,
            owner_booking["id"],
        )
        owner_delivery_inspection = self.deliver_mobilization_for_test(
            admin_token,
            owner_mobilization["id"],
        )

        _, other_token, _, other_booking = self.create_approved_mobilization_booking(
            admin_token,
            "delivery-ack-other@example.com",
            start_offset=20,
        )
        other_mobilization = self.create_mobilization_for_test(
            admin_token,
            other_booking["id"],
        )
        pending_ack_path = (
            f"/customer/mobilizations/{other_mobilization['id']}"
            "/delivery-acknowledgment"
        )
        self.assertEqual(
            self.client.request(
                "POST",
                pending_ack_path,
                {"outcome": "received"},
                token=other_token,
            )[0],
            409,
        )
        self.assertEqual(
            self.client.request(
                "POST",
                f"/customer/mobilizations/{other_mobilization['id']}/delivery-acknowledgment",
                {"outcome": "received"},
                token=owner_token,
            )[0],
            404,
        )
        self.assertEqual(
            self.client.request(
                "POST",
                f"/customer/mobilizations/{owner_mobilization['id']}/delivery-acknowledgment",
                {"outcome": "received"},
            )[0],
            401,
        )
        self.assertEqual(
            self.client.request(
                "POST",
                f"/customer/mobilizations/{owner_mobilization['id']}/delivery-acknowledgment",
                {"outcome": "received"},
                token=admin_token,
            )[0],
            403,
        )

        for invalid_payload in (
            {"outcome": "signed"},
            {"outcome": "received_with_issues"},
            {"outcome": "received_with_issues", "comment": "   "},
            {"outcome": "received", "comment": "x" * 2001},
            {
                "outcome": "received",
                "inspection_id": owner_delivery_inspection["id"],
                "mobilization_id": owner_mobilization["id"],
                "acknowledged_by": 1,
                "acknowledged_at": datetime.now(timezone.utc).isoformat(),
                "customer_id": owner_booking["customer_id"],
            },
        ):
            self.assertEqual(
                self.client.request(
                    "POST",
                    (
                        f"/customer/mobilizations/{owner_mobilization['id']}"
                        "/delivery-acknowledgment"
                    ),
                    invalid_payload,
                    token=owner_token,
                )[0],
                422,
            )

        late_inspection_status, late_inspection = (
            self.create_mobilization_inspection(
                admin_token,
                owner_mobilization["id"],
                "delivery",
                {"result": "pass"},
            )
        )
        self.assertEqual(late_inspection_status, 201, late_inspection)
        with self.session_factory() as session:
            persisted_mobilization = session.get(
                MobilizationModel,
                owner_mobilization["id"],
            )
            persisted_inspection = session.get(
                MobilizationInspectionModel,
                late_inspection["id"],
            )
            persisted_inspection.inspected_at = (
                persisted_mobilization.delivered_at + timedelta(microseconds=1)
            )
            session.commit()

        owner_ack_path = (
            f"/customer/mobilizations/{owner_mobilization['id']}"
            "/delivery-acknowledgment"
        )
        ack_status, acknowledgment = self.client.request(
            "POST",
            owner_ack_path,
            {"outcome": "received", "comment": "   "},
            token=owner_token,
        )
        self.assertEqual(ack_status, 201, acknowledgment)
        self.assertEqual(acknowledgment["inspection_id"], owner_delivery_inspection["id"])
        self.assertEqual(acknowledgment["mobilization_id"], owner_mobilization["id"])
        self.assertEqual(acknowledgment["outcome"], "received")
        self.assertIsNone(acknowledgment["comment"])
        self.assertIsNotNone(acknowledgment["acknowledged_at"])

        duplicate_status, duplicate = self.client.request(
            "POST",
            owner_ack_path,
            {
                "outcome": "received_with_issues",
                "comment": "Do not replace the first acknowledgment.",
            },
            token=owner_token,
        )
        self.assertEqual(duplicate_status, 409, duplicate)
        with self.session_factory() as session:
            owner_acknowledgments = (
                session.query(MobilizationAcknowledgmentModel)
                .filter_by(mobilization_id=owner_mobilization["id"])
                .all()
            )
            self.assertEqual(len(owner_acknowledgments), 1)
            self.assertEqual(
                owner_acknowledgments[0].inspection_id,
                owner_delivery_inspection["id"],
            )
            self.assertEqual(owner_acknowledgments[0].outcome, "received")
            self.assertIsNone(owner_acknowledgments[0].comment)

        self.assertEqual(
            self.client.request(
                "POST",
                pending_ack_path,
                {"outcome": "received_with_issues"},
                token=other_token,
            )[0],
            422,
        )
        other_delivery_inspection = self.deliver_mobilization_for_test(
            admin_token,
            other_mobilization["id"],
        )
        other_ack_status, other_acknowledgment = self.client.request(
            "POST",
            pending_ack_path,
            {
                "outcome": "received_with_issues",
                "comment": "  Hydraulic line leak observed.  ",
            },
            token=other_token,
        )
        self.assertEqual(other_ack_status, 201, other_acknowledgment)
        self.assertEqual(
            other_acknowledgment["inspection_id"],
            other_delivery_inspection["id"],
        )
        self.assertEqual(
            other_acknowledgment["comment"],
            "Hydraulic line leak observed.",
        )

        _, missing_inspection_token, _, missing_inspection_booking = (
            self.create_approved_mobilization_booking(
                admin_token,
                "delivery-ack-missing-inspection@example.com",
                start_offset=35,
            )
        )
        missing_inspection_mobilization = self.create_mobilization_for_test(
            admin_token,
            missing_inspection_booking["id"],
        )
        with self.session_factory() as session:
            persisted_mobilization = session.get(
                MobilizationModel,
                missing_inspection_mobilization["id"],
            )
            persisted_mobilization.status = "delivered"
            persisted_mobilization.dispatched_at = datetime.now(timezone.utc) - timedelta(
                hours=2
            )
            persisted_mobilization.delivered_at = datetime.now(timezone.utc) - timedelta(
                hours=1
            )
            session.commit()
        missing_inspection_status, missing_inspection_response = self.client.request(
            "POST",
            (
                f"/customer/mobilizations/"
                f"{missing_inspection_mobilization['id']}/delivery-acknowledgment"
            ),
            {"outcome": "received"},
            token=missing_inspection_token,
        )
        self.assertEqual(missing_inspection_status, 409, missing_inspection_response)
        with self.session_factory() as session:
            self.assertEqual(
                session.query(MobilizationAcknowledgmentModel)
                .filter_by(mobilization_id=missing_inspection_mobilization["id"])
                .count(),
                0,
            )
            persisted_mobilization = session.get(
                MobilizationModel,
                missing_inspection_mobilization["id"],
            )
            persisted_mobilization.delivery_inspection_id = (
                other_delivery_inspection["id"]
            )
            session.commit()
        cross_mobilization_status, cross_mobilization_response = (
            self.client.request(
                "POST",
                (
                    f"/customer/mobilizations/"
                    f"{missing_inspection_mobilization['id']}"
                    "/delivery-acknowledgment"
                ),
                {"outcome": "received"},
                token=missing_inspection_token,
            )
        )
        self.assertEqual(
            cross_mobilization_status,
            409,
            cross_mobilization_response,
        )

        return_inspection_status, return_inspection = (
            self.create_mobilization_inspection(
                admin_token,
                missing_inspection_mobilization["id"],
                "return",
                {"result": "pass"},
            )
        )
        self.assertEqual(return_inspection_status, 201, return_inspection)
        with self.session_factory() as session:
            persisted_mobilization = session.get(
                MobilizationModel,
                missing_inspection_mobilization["id"],
            )
            persisted_mobilization.delivery_inspection_id = (
                return_inspection["id"]
            )
            session.commit()
        wrong_type_status, wrong_type_response = self.client.request(
            "POST",
            (
                f"/customer/mobilizations/"
                f"{missing_inspection_mobilization['id']}"
                "/delivery-acknowledgment"
            ),
            {"outcome": "received"},
            token=missing_inspection_token,
        )
        self.assertEqual(wrong_type_status, 409, wrong_type_response)

        with self.session_factory() as session:
            self.assertEqual(session.query(PaymentModel).count(), 0)
            self.assertEqual(
                session.get(BookingModel, owner_booking["id"]).booking_status,
                "active",
            )
            self.assertEqual(
                session.get(MobilizationModel, owner_mobilization["id"]).status,
                "delivered",
            )
            self.assertEqual(
                session.get(BookingModel, other_booking["id"]).booking_status,
                "active",
            )
            self.assertEqual(
                session.get(
                    MobilizationModel,
                    other_mobilization["id"],
                ).status,
                "delivered",
            )

    def test_dispatch_checklist_delivery_confirmation_and_missing_records(self) -> None:
        admin_token = self.create_admin()
        _, _, _, booking = self.create_approved_mobilization_booking(
            admin_token,
            "mobilization-inspection-gates@example.com",
        )
        mobilization = self.create_mobilization_for_test(
            admin_token,
            booking["id"],
        )
        mobilization_id = mobilization["id"]
        dispatch_path = f"/admin/mobilizations/{mobilization_id}/dispatch"

        self.assertEqual(
            self.client.request("POST", dispatch_path, token=admin_token)[0],
            409,
        )
        status_code, _ = self.create_mobilization_inspection(
            admin_token,
            mobilization_id,
            "delivery",
            {"result": "pass"},
        )
        self.assertEqual(status_code, 201)
        status_code, _ = self.create_mobilization_inspection(
            admin_token,
            mobilization_id,
            "dispatch",
            {"result": "issues_found", "observations": "Hydraulic leak."},
        )
        self.assertEqual(status_code, 201)
        self.assertEqual(
            self.client.request("POST", dispatch_path, token=admin_token)[0],
            409,
        )
        status_code, _ = self.create_mobilization_inspection(
            admin_token,
            mobilization_id,
            "dispatch",
            {
                "result": "pass",
                "checklist_items": [
                    {
                        "item_code": "pending-check",
                        "label": "Pending check",
                        "result": "pending",
                    }
                ],
            },
        )
        self.assertEqual(status_code, 422)
        self.assertEqual(
            self.client.request("POST", dispatch_path, token=admin_token)[0],
            409,
        )
        status_code, _ = self.create_mobilization_inspection(
            admin_token,
            mobilization_id,
            "dispatch",
            {
                "result": "pass",
                "checklist_items": [
                    {
                        "item_code": "resolved-check",
                        "label": "Resolved check",
                        "result": "pass",
                    }
                ],
            },
        )
        self.assertEqual(status_code, 201)
        self.assertEqual(
            self.client.request("POST", dispatch_path, token=admin_token)[0],
            200,
        )

        delivery_path = f"/admin/mobilizations/{mobilization_id}/deliver"
        self.assertEqual(
            self.client.request(
                "POST",
                delivery_path,
                token=admin_token,
            )[0],
            409,
        )
        status_code, _ = self.create_mobilization_inspection(
            admin_token,
            mobilization_id,
            "delivery",
            {"result": "issues_found"},
        )
        self.assertEqual(status_code, 422)
        self.assertEqual(
            self.client.request(
                "POST",
                delivery_path,
                {"confirm_delivery_with_issues": True},
                token=admin_token,
            )[0],
            409,
        )
        status_code, _ = self.create_mobilization_inspection(
            admin_token,
            mobilization_id,
            "delivery",
            {
                "result": "issues_found",
                "observations": "Customer confirmed the equipment was received.",
            },
        )
        self.assertEqual(status_code, 201)
        self.assertEqual(
            self.client.request(
                "POST",
                delivery_path,
                {"confirm_delivery_with_issues": False},
                token=admin_token,
            )[0],
            409,
        )
        status_code, delivered = self.client.request(
            "POST",
            delivery_path,
            {"confirm_delivery_with_issues": True},
            token=admin_token,
        )
        self.assertEqual(status_code, 200, delivered)
        self.assertEqual(delivered["status"], "delivered")

    def test_delivery_and_return_inspections_must_be_strictly_after_milestones(self) -> None:
        admin_token = self.create_admin()
        _, _, _, booking = self.create_approved_mobilization_booking(
            admin_token,
            "mobilization-strict-inspection-times@example.com",
        )
        mobilization = self.create_mobilization_for_test(
            admin_token,
            booking["id"],
        )
        mobilization_id = mobilization["id"]
        status_code, _ = self.create_mobilization_inspection(
            admin_token,
            mobilization_id,
            "dispatch",
            {"result": "pass"},
        )
        self.assertEqual(status_code, 201)
        status_code, dispatched = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization_id}/dispatch",
            token=admin_token,
        )
        self.assertEqual(status_code, 200, dispatched)

        status_code, delivery_inspection = self.create_mobilization_inspection(
            admin_token,
            mobilization_id,
            "delivery",
            {"result": "pass"},
        )
        self.assertEqual(status_code, 201, delivery_inspection)
        with self.session_factory() as session:
            persisted_mobilization = session.get(
                MobilizationModel,
                mobilization_id,
            )
            dispatch_at = persisted_mobilization.dispatched_at
            persisted_inspection = session.get(
                MobilizationInspectionModel,
                delivery_inspection["id"],
            )
            persisted_inspection.inspected_at = dispatch_at
            session.commit()

        delivery_path = f"/admin/mobilizations/{mobilization_id}/deliver"
        self.assertEqual(
            self.client.request("POST", delivery_path, token=admin_token)[0],
            409,
        )
        with self.session_factory() as session:
            persisted_inspection = session.get(
                MobilizationInspectionModel,
                delivery_inspection["id"],
            )
            persisted_inspection.inspected_at = dispatch_at + timedelta(
                microseconds=1
            )
            session.commit()
        status_code, delivered = self.client.request(
            "POST",
            delivery_path,
            token=admin_token,
        )
        self.assertEqual(status_code, 200, delivered)

        status_code, scheduled = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization_id}/schedule-return",
            {
                "scheduled_collection_at": (
                    datetime.now(timezone.utc) + timedelta(days=2)
                ).isoformat()
            },
            token=admin_token,
        )
        self.assertEqual(status_code, 200, scheduled)
        status_code, collected = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization_id}/collect",
            token=admin_token,
        )
        self.assertEqual(status_code, 200, collected)

        status_code, return_inspection = self.create_mobilization_inspection(
            admin_token,
            mobilization_id,
            "return",
            {"result": "pass"},
        )
        self.assertEqual(status_code, 201, return_inspection)
        with self.session_factory() as session:
            persisted_mobilization = session.get(
                MobilizationModel,
                mobilization_id,
            )
            collection_at = persisted_mobilization.collected_at
            persisted_inspection = session.get(
                MobilizationInspectionModel,
                return_inspection["id"],
            )
            persisted_inspection.inspected_at = collection_at
            session.commit()

        return_path = f"/admin/mobilizations/{mobilization_id}/complete-return"
        self.assertEqual(
            self.client.request("POST", return_path, token=admin_token)[0],
            409,
        )
        with self.session_factory() as session:
            persisted_inspection = session.get(
                MobilizationInspectionModel,
                return_inspection["id"],
            )
            persisted_inspection.inspected_at = collection_at + timedelta(
                microseconds=1
            )
            session.commit()
        status_code, returned = self.client.request(
            "POST",
            return_path,
            token=admin_token,
        )
        self.assertEqual(status_code, 200, returned)

    def test_delivery_inspection_reference_is_exact_with_same_timestamp_inspections(
        self,
    ) -> None:
        admin_token = self.create_admin()
        _, customer_token, _, booking = self.create_approved_mobilization_booking(
            admin_token,
            "mobilization-exact-delivery-inspection@example.com",
        )
        mobilization = self.create_mobilization_for_test(
            admin_token,
            booking["id"],
        )
        mobilization_id = mobilization["id"]

        dispatch_status, dispatch_inspection = self.create_mobilization_inspection(
            admin_token,
            mobilization_id,
            "dispatch",
            {"result": "pass"},
        )
        self.assertEqual(dispatch_status, 201, dispatch_inspection)
        dispatch_status, dispatch = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization_id}/dispatch",
            token=admin_token,
        )
        self.assertEqual(dispatch_status, 200, dispatch)

        first_status, first_inspection = self.create_mobilization_inspection(
            admin_token,
            mobilization_id,
            "delivery",
            {"result": "issues_found", "observations": "First observation."},
        )
        self.assertEqual(first_status, 201, first_inspection)
        second_status, second_inspection = self.create_mobilization_inspection(
            admin_token,
            mobilization_id,
            "delivery",
            {"result": "pass"},
        )
        self.assertEqual(second_status, 201, second_inspection)

        with self.session_factory() as session:
            persisted_mobilization = session.get(
                MobilizationModel,
                mobilization_id,
            )
            shared_inspected_at = persisted_mobilization.dispatched_at + timedelta(
                microseconds=1
            )
            session.get(
                MobilizationInspectionModel,
                first_inspection["id"],
            ).inspected_at = shared_inspected_at
            session.get(
                MobilizationInspectionModel,
                second_inspection["id"],
            ).inspected_at = shared_inspected_at
            session.commit()

        delivery_status, delivered = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization_id}/deliver",
            token=admin_token,
        )
        self.assertEqual(delivery_status, 200, delivered)
        with self.session_factory() as session:
            persisted_mobilization = session.get(
                MobilizationModel,
                mobilization_id,
            )
            self.assertEqual(
                persisted_mobilization.delivery_inspection_id,
                second_inspection["id"],
            )

        acknowledgment_status, acknowledgment = self.client.request(
            "POST",
            (
                f"/customer/mobilizations/{mobilization_id}"
                "/delivery-acknowledgment"
            ),
            {"outcome": "received"},
            token=customer_token,
        )
        self.assertEqual(acknowledgment_status, 201, acknowledgment)
        self.assertEqual(
            acknowledgment["inspection_id"],
            second_inspection["id"],
        )
        self.assertNotEqual(
            acknowledgment["inspection_id"],
            first_inspection["id"],
        )

    def test_delivery_verification_rolls_back_inspection_reference_on_failure(
        self,
    ) -> None:
        admin_token = self.create_admin()
        _, _, _, booking = self.create_approved_mobilization_booking(
            admin_token,
            "mobilization-delivery-reference-rollback@example.com",
        )
        mobilization = self.create_mobilization_for_test(
            admin_token,
            booking["id"],
        )
        mobilization_id = mobilization["id"]
        dispatch_status, dispatch_inspection = self.create_mobilization_inspection(
            admin_token,
            mobilization_id,
            "dispatch",
            {"result": "pass"},
        )
        self.assertEqual(dispatch_status, 201, dispatch_inspection)
        dispatch_status, dispatch = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization_id}/dispatch",
            token=admin_token,
        )
        self.assertEqual(dispatch_status, 200, dispatch)
        delivery_status, delivery_inspection = self.create_mobilization_inspection(
            admin_token,
            mobilization_id,
            "delivery",
            {"result": "pass"},
        )
        self.assertEqual(delivery_status, 201, delivery_inspection)

        with patch(
            "app.mobilizations.apply_booking_status_change",
            side_effect=SQLAlchemyError("forced transaction failure"),
        ):
            transition_status, transition_response = self.client.request(
                "POST",
                f"/admin/mobilizations/{mobilization_id}/deliver",
                token=admin_token,
            )
        self.assertEqual(transition_status, 503, transition_response)

        with self.session_factory() as session:
            persisted_mobilization = session.get(
                MobilizationModel,
                mobilization_id,
            )
            persisted_booking = session.get(BookingModel, booking["id"])
            self.assertEqual(persisted_mobilization.status, "dispatched")
            self.assertIsNone(persisted_mobilization.delivery_inspection_id)
            self.assertIsNone(persisted_mobilization.delivered_at)
            self.assertEqual(persisted_booking.booking_status, "approved")
            events = (
                session.query(MobilizationStatusEventModel)
                .filter_by(mobilization_id=mobilization_id)
                .order_by(MobilizationStatusEventModel.id)
                .all()
            )
            self.assertEqual(
                [item.status for item in events],
                ["pending_dispatch", "dispatched"],
            )

    def test_booking_status_and_cancellation_safeguards_for_mobilizations(self) -> None:
        admin_token = self.create_admin()
        _, customer_token, _, booking = self.create_approved_mobilization_booking(
            admin_token,
            "mobilization-cancellation-before-dispatch@example.com",
        )
        mobilization = self.create_mobilization_for_test(
            admin_token,
            booking["id"],
        )
        self.assertEqual(
            self.client.request(
                "POST",
                f"/bookings/{booking['id']}/cancel",
                token=customer_token,
            )[0],
            200,
        )
        status_code, cancelled = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization['id']}/cancel",
            {"note": "Cancelled before dispatch."},
            token=admin_token,
        )
        self.assertEqual(status_code, 200, cancelled)
        self.assertEqual(cancelled["status"], "cancelled")
        self.assertEqual(cancelled["booking"]["booking_status"], "cancelled")

        _, customer_token, _, booking = self.create_approved_mobilization_booking(
            admin_token,
            "mobilization-cancellation-after-dispatch@example.com",
            start_offset=20,
        )
        mobilization = self.create_mobilization_for_test(
            admin_token,
            booking["id"],
        )
        status_code, _ = self.create_mobilization_inspection(
            admin_token,
            mobilization["id"],
            "dispatch",
            {"result": "pass"},
        )
        self.assertEqual(status_code, 201)
        self.assertEqual(
            self.client.request(
                "POST",
                f"/admin/mobilizations/{mobilization['id']}/dispatch",
                token=admin_token,
            )[0],
            200,
        )
        self.assertEqual(
            self.client.request(
                "POST",
                f"/bookings/{booking['id']}/cancel",
                token=customer_token,
            )[0],
            200,
        )
        status_code, rejected = self.client.request(
            "PATCH",
            f"/bookings/{booking['id']}",
            {"booking_status": "cancelled"},
            token=admin_token,
        )
        self.assertEqual(status_code, 409, rejected)
        self.assertEqual(
            self.client.request(
                "POST",
                f"/admin/mobilizations/{mobilization['id']}/cancel",
                token=admin_token,
            )[0],
            409,
        )
        status_code, _ = self.create_mobilization_inspection(
            admin_token,
            mobilization["id"],
            "delivery",
            {"result": "pass"},
        )
        self.assertEqual(status_code, 201)
        status_code, delivered = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization['id']}/deliver",
            token=admin_token,
        )
        self.assertEqual(status_code, 200, delivered)
        self.assertEqual(delivered["booking"]["booking_status"], "cancellation_requested")
        status_code, _ = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization['id']}/schedule-return",
            {
                "scheduled_collection_at": (
                    datetime.now(timezone.utc) + timedelta(days=2)
                ).isoformat()
            },
            token=admin_token,
        )
        self.assertEqual(status_code, 200)
        self.assertEqual(
            self.client.request(
                "POST",
                f"/admin/mobilizations/{mobilization['id']}/collect",
                token=admin_token,
            )[0],
            200,
        )
        status_code, _ = self.create_mobilization_inspection(
            admin_token,
            mobilization["id"],
            "return",
            {"result": "pass"},
        )
        self.assertEqual(status_code, 201)
        status_code, returned = self.client.request(
            "POST",
            f"/admin/mobilizations/{mobilization['id']}/complete-return",
            token=admin_token,
        )
        self.assertEqual(status_code, 200, returned)
        self.assertEqual(returned["booking"]["booking_status"], "cancellation_requested")
        self.assertEqual(
            self.client.request(
                "PATCH",
                f"/bookings/{booking['id']}",
                {"booking_status": "approved"},
                token=admin_token,
            )[0],
            409,
        )
        status_code, cancelled_booking = self.client.request(
            "PATCH",
            f"/bookings/{booking['id']}",
            {"booking_status": "cancelled"},
            token=admin_token,
        )
        self.assertEqual(status_code, 200, cancelled_booking)
        self.assertEqual(cancelled_booking["booking_status"], "cancelled")
        with self.session_factory() as session:
            self.assertEqual(
                session.get(MobilizationModel, mobilization["id"]).status,
                "returned",
            )

    def test_cancellation_rejection_is_blocked_after_return_workflow_starts(self) -> None:
        admin_token = self.create_admin()
        for mobilization_status in (
            "dispatched",
            "return_scheduled",
            "collected",
            "returned",
        ):
            with self.subTest(mobilization_status=mobilization_status):
                _, customer_token, _, booking = (
                    self.create_approved_mobilization_booking(
                        admin_token,
                        f"cancel-rejection-{mobilization_status}@example.com",
                    )
                )
                mobilization = self.create_mobilization_for_test(
                    admin_token,
                    booking["id"],
                )
                mobilization_id = mobilization["id"]
                status_code, _ = self.create_mobilization_inspection(
                    admin_token,
                    mobilization_id,
                    "dispatch",
                    {"result": "pass"},
                )
                self.assertEqual(status_code, 201)
                status_code, _ = self.client.request(
                    "POST",
                    f"/admin/mobilizations/{mobilization_id}/dispatch",
                    token=admin_token,
                )
                self.assertEqual(status_code, 200)

                status_code, _ = self.client.request(
                    "POST",
                    f"/bookings/{booking['id']}/cancel",
                    token=customer_token,
                )
                self.assertEqual(status_code, 200)
                if mobilization_status != "dispatched":
                    status_code, _ = self.create_mobilization_inspection(
                        admin_token,
                        mobilization_id,
                        "delivery",
                        {"result": "pass"},
                    )
                    self.assertEqual(status_code, 201)
                    status_code, _ = self.client.request(
                        "POST",
                        f"/admin/mobilizations/{mobilization_id}/deliver",
                        token=admin_token,
                    )
                    self.assertEqual(status_code, 200)
                    status_code, _ = self.client.request(
                        "POST",
                        f"/admin/mobilizations/{mobilization_id}/schedule-return",
                        {
                            "scheduled_collection_at": (
                                datetime.now(timezone.utc) + timedelta(days=2)
                            ).isoformat()
                        },
                        token=admin_token,
                    )
                    self.assertEqual(status_code, 200)

                    if mobilization_status in {"collected", "returned"}:
                        status_code, _ = self.client.request(
                            "POST",
                            f"/admin/mobilizations/{mobilization_id}/collect",
                            token=admin_token,
                        )
                        self.assertEqual(status_code, 200)
                    if mobilization_status == "returned":
                        status_code, _ = self.create_mobilization_inspection(
                            admin_token,
                            mobilization_id,
                            "return",
                            {"result": "pass"},
                        )
                        self.assertEqual(status_code, 201)
                        status_code, returned = self.client.request(
                            "POST",
                            f"/admin/mobilizations/{mobilization_id}/complete-return",
                            token=admin_token,
                        )
                        self.assertEqual(status_code, 200, returned)
                        self.assertEqual(
                            returned["booking"]["booking_status"],
                            "cancellation_requested",
                        )

                with self.session_factory() as session:
                    before_booking_status = session.get(
                        BookingModel,
                        booking["id"],
                    ).booking_status
                    before_mobilization = session.get(
                        MobilizationModel,
                        mobilization_id,
                    )
                    before_mobilization_state = (
                        before_mobilization.status,
                        before_mobilization.dispatched_at,
                        before_mobilization.delivered_at,
                        before_mobilization.scheduled_collection_at,
                        before_mobilization.collected_at,
                        before_mobilization.returned_at,
                        before_mobilization.updated_at,
                        session.query(MobilizationStatusEventModel)
                        .filter_by(mobilization_id=mobilization_id)
                        .count(),
                    )

                response_status, response = self.client.request(
                    "PATCH",
                    f"/bookings/{booking['id']}",
                    {"booking_status": "approved"},
                    token=admin_token,
                )
                if mobilization_status == "dispatched":
                    self.assertEqual(response_status, 200, response)
                    self.assertEqual(response["booking_status"], "approved")
                    with self.session_factory() as session:
                        self.assertEqual(
                            session.get(
                                MobilizationModel,
                                mobilization_id,
                            ).status,
                            "dispatched",
                        )
                    continue

                self.assertEqual(response_status, 409, response)
                self.assertEqual(
                    response["detail"],
                    "This cancellation request can no longer be declined "
                    "because the return workflow has started or finished.",
                )
                with self.session_factory() as session:
                    after_booking_status = session.get(
                        BookingModel,
                        booking["id"],
                    ).booking_status
                    after_mobilization = session.get(
                        MobilizationModel,
                        mobilization_id,
                    )
                    after_mobilization_state = (
                        after_mobilization.status,
                        after_mobilization.dispatched_at,
                        after_mobilization.delivered_at,
                        after_mobilization.scheduled_collection_at,
                        after_mobilization.collected_at,
                        after_mobilization.returned_at,
                        after_mobilization.updated_at,
                        session.query(MobilizationStatusEventModel)
                        .filter_by(mobilization_id=mobilization_id)
                        .count(),
                    )
                self.assertEqual(before_booking_status, "cancellation_requested")
                self.assertEqual(after_booking_status, before_booking_status)
                self.assertEqual(after_mobilization_state, before_mobilization_state)

    def test_mobilization_transition_rolls_back_status_event_and_booking_change(self) -> None:
        admin_token = self.create_admin()
        _, _, _, booking = self.create_approved_mobilization_booking(
            admin_token,
            "mobilization-transition-rollback@example.com",
        )
        mobilization = self.create_mobilization_for_test(
            admin_token,
            booking["id"],
        )
        status_code, _ = self.create_mobilization_inspection(
            admin_token,
            mobilization["id"],
            "dispatch",
            {"result": "pass"},
        )
        self.assertEqual(status_code, 201)
        self.assertEqual(
            self.client.request(
                "POST",
                f"/admin/mobilizations/{mobilization['id']}/dispatch",
                token=admin_token,
            )[0],
            200,
        )
        status_code, _ = self.create_mobilization_inspection(
            admin_token,
            mobilization["id"],
            "delivery",
            {"result": "pass"},
        )
        self.assertEqual(status_code, 201)

        def fail_status_event_insert(mapper, connection, target) -> None:
            raise IntegrityError(
                "Injected status event failure",
                {},
                Exception("Injected failure"),
            )

        event.listen(
            MobilizationStatusEventModel,
            "before_insert",
            fail_status_event_insert,
        )
        try:
            status_code, response = self.client.request(
                "POST",
                f"/admin/mobilizations/{mobilization['id']}/deliver",
                token=admin_token,
            )
        finally:
            event.remove(
                MobilizationStatusEventModel,
                "before_insert",
                fail_status_event_insert,
            )
        self.assertEqual(status_code, 409, response)
        with self.session_factory() as session:
            persisted_mobilization = session.get(
                MobilizationModel,
                mobilization["id"],
            )
            persisted_booking = session.get(BookingModel, booking["id"])
            self.assertEqual(persisted_mobilization.status, "dispatched")
            self.assertIsNone(persisted_mobilization.delivered_at)
            self.assertEqual(persisted_booking.booking_status, "approved")
            self.assertEqual(
                session.query(MobilizationStatusEventModel)
                .filter_by(mobilization_id=mobilization["id"])
                .count(),
                2,
            )

    def test_admin_contract_routes_require_admin_and_return_empty_results(self) -> None:
        _, customer_token = self.create_customer_access("contract-customer@example.com")
        admin_token = self.create_admin()

        self.assertEqual(
            self.client.request("GET", "/admin/contracts")[0],
            401,
        )
        self.assertEqual(
            self.client.request(
                "GET",
                "/admin/contracts",
                token=customer_token,
            )[0],
            403,
        )
        self.assertEqual(
            self.client.request(
                "GET",
                "/admin/contracts/1",
                token=customer_token,
            )[0],
            403,
        )
        self.assertEqual(
            self.client.request(
                "POST",
                "/admin/contracts/from-booking/1",
                token=customer_token,
            )[0],
            403,
        )

        list_status, contracts = self.client.request(
            "GET",
            "/admin/contracts",
            token=admin_token,
        )
        self.assertEqual(list_status, 200)
        self.assertEqual(contracts, [])
        self.assertEqual(
            self.client.request(
                "GET",
                "/admin/contracts?status=approved",
                token=admin_token,
            )[0],
            422,
        )
        missing_status, _ = self.client.request(
            "GET",
            "/admin/contracts/1",
            token=admin_token,
        )
        self.assertEqual(missing_status, 404)

    def test_admin_can_create_one_contract_from_approved_booking(self) -> None:
        customer, customer_token = self.create_customer_access(
            "approved-contract-customer@example.com"
        )
        admin_token = self.create_admin()
        equipment = self.create_test_equipment(
            admin_token,
            customer["id"],
            "Approved Contract Excavator",
        )
        booking, _ = self.create_booking_for_test(
            customer_token,
            equipment["id"],
            start_offset=5,
        )
        approval_status, approved_booking = self.client.request(
            "PATCH",
            f"/bookings/{booking['id']}",
            {"booking_status": "approved"},
            token=admin_token,
        )
        self.assertEqual(approval_status, 200, approved_booking)

        create_status, contract = self.client.request(
            "POST",
            f"/admin/contracts/from-booking/{booking['id']}",
            token=admin_token,
        )
        self.assertEqual(create_status, 201, contract)
        self.assertRegex(contract["contract_number"], r"^MECHVO-CT-\d{4}-\d{6}$")
        self.assertEqual(contract["status"], "Draft")
        self.assertEqual(contract["booking_id"], booking["id"])
        self.assertEqual(contract["booking"]["booking_status"], "approved")
        self.assertEqual(contract["booking"]["customer"]["id"], customer["id"])
        self.assertEqual(contract["booking"]["customer"]["email"], customer["email"])
        self.assertEqual(contract["booking"]["equipment"]["id"], equipment["id"])
        self.assertEqual(contract["booking"]["start_date"], booking["start_date"])
        self.assertEqual(contract["booking"]["end_date"], booking["end_date"])
        self.assertEqual(contract["booking"]["total_amount"], booking["total_amount"])
        self.assertIn("created_at", contract)
        self.assertIn("updated_at", contract)
        self.assertIn("days_until_expiry", contract)
        self.assertIn("expiry_reminder", contract)
        self.assertNotIn("hashed_password", str(contract))

        duplicate_status, _ = self.client.request(
            "POST",
            f"/admin/contracts/from-booking/{booking['id']}",
            token=admin_token,
        )
        self.assertEqual(duplicate_status, 409)
        with self.session_factory() as session:
            session.add(
                ContractModel(
                    contract_number="MECHVO-CT-9999-999999",
                    booking_id=booking["id"],
                    status="Draft",
                )
            )
            with self.assertRaises(IntegrityError):
                session.commit()
            session.rollback()

        read_status, loaded_contract = self.client.request(
            "GET",
            f"/admin/contracts/{contract['id']}",
            token=admin_token,
        )
        self.assertEqual(read_status, 200)
        self.assertEqual(loaded_contract, contract)

        all_status, all_contracts = self.client.request(
            "GET",
            "/admin/contracts",
            token=admin_token,
        )
        self.assertEqual(all_status, 200)
        self.assertEqual(len(all_contracts), 1)

        draft_status, draft_contracts = self.client.request(
            "GET",
            "/admin/contracts?status=Draft",
            token=admin_token,
        )
        self.assertEqual(draft_status, 200)
        self.assertEqual([item["id"] for item in draft_contracts], [contract["id"]])

        with self.session_factory() as session:
            stored_contract = session.get(ContractModel, contract["id"])
            self.assertIsNotNone(stored_contract)
            stored_contract.status = "Active"
            session.commit()

        active_status, active_contracts = self.client.request(
            "GET",
            "/admin/contracts?status=Active",
            token=admin_token,
        )
        self.assertEqual(active_status, 200)
        self.assertEqual(len(active_contracts), 1)
        self.assertTrue(active_contracts[0]["expiry_reminder"])

    def test_contract_creation_rejects_non_approved_and_missing_bookings(self) -> None:
        customer, customer_token = self.create_customer_access(
            "pending-contract-customer@example.com"
        )
        admin_token = self.create_admin()
        equipment = self.create_test_equipment(
            admin_token,
            customer["id"],
            "Pending Contract Excavator",
        )
        booking, _ = self.create_booking_for_test(
            customer_token,
            equipment["id"],
            start_offset=10,
        )

        pending_status, _ = self.client.request(
            "POST",
            f"/admin/contracts/from-booking/{booking['id']}",
            token=admin_token,
        )
        self.assertEqual(pending_status, 409)

        missing_status, _ = self.client.request(
            "POST",
            "/admin/contracts/from-booking/999999",
            token=admin_token,
        )
        self.assertEqual(missing_status, 404)

    def test_contract_status_endpoint_requires_admin_and_existing_contract(self) -> None:
        _, customer_token = self.create_customer_access(
            "contract-status-customer@example.com"
        )
        admin_token = self.create_admin()
        contract, _ = self.create_contract_for_test(
            "contract-status-owner@example.com",
            admin_token,
        )
        payload = {"status": "Active"}

        unauthenticated_status, _ = self.client.request(
            "PATCH",
            f"/admin/contracts/{contract['id']}",
            payload,
        )
        self.assertEqual(unauthenticated_status, 401)
        customer_status, _ = self.client.request(
            "PATCH",
            f"/admin/contracts/{contract['id']}",
            payload,
            token=customer_token,
        )
        self.assertEqual(customer_status, 403)

        missing_status, _ = self.client.request(
            "PATCH",
            "/admin/contracts/999999",
            payload,
            token=admin_token,
        )
        self.assertEqual(missing_status, 404)

    def test_contract_status_endpoint_allows_only_valid_transitions(self) -> None:
        admin_token = self.create_admin()

        draft_to_active, active_booking = self.create_contract_for_test(
            "contract-draft-active@example.com",
            admin_token,
        )
        active_status, active_contract = self.client.request(
            "PATCH",
            f"/admin/contracts/{draft_to_active['id']}",
            {"status": "Active"},
            token=admin_token,
        )
        self.assertEqual(active_status, 200, active_contract)
        self.assertEqual(active_contract["status"], "Active")
        self.assertNotEqual(
            active_contract["updated_at"],
            draft_to_active["updated_at"],
        )
        self.set_booking_dates_for_test(
            active_booking["id"],
            date.today() - timedelta(days=1),
        )
        expired_status, expired_contract = self.client.request(
            "PATCH",
            f"/admin/contracts/{draft_to_active['id']}",
            {"status": "Expired"},
            token=admin_token,
        )
        self.assertEqual(expired_status, 200, expired_contract)
        self.assertEqual(expired_contract["status"], "Expired")

        draft_to_cancelled, _ = self.create_contract_for_test(
            "contract-draft-cancelled@example.com",
            admin_token,
        )
        cancelled_status, cancelled_contract = self.client.request(
            "PATCH",
            f"/admin/contracts/{draft_to_cancelled['id']}",
            {"status": "Cancelled"},
            token=admin_token,
        )
        self.assertEqual(cancelled_status, 200, cancelled_contract)
        self.assertEqual(cancelled_contract["status"], "Cancelled")

    def test_contract_cannot_be_marked_expired_before_rental_end_date_passes(self) -> None:
        admin_token = self.create_admin()
        contract, booking = self.create_contract_for_test(
            "contract-premature-expiry@example.com",
            admin_token,
        )
        activate_status, active_contract = self.client.request(
            "PATCH",
            f"/admin/contracts/{contract['id']}",
            {"status": "Active"},
            token=admin_token,
        )
        self.assertEqual(activate_status, 200, active_contract)

        early_expiry_status, early_expiry = self.client.request(
            "PATCH",
            f"/admin/contracts/{contract['id']}",
            {"status": "Expired"},
            token=admin_token,
        )
        self.assertEqual(early_expiry_status, 400, early_expiry)
        self.assertIn("rental end date has passed", early_expiry["detail"])
        status_status, unchanged_contract = self.client.request(
            "GET",
            f"/admin/contracts/{contract['id']}",
            token=admin_token,
        )
        self.assertEqual(status_status, 200, unchanged_contract)
        self.assertEqual(unchanged_contract["status"], "Active")
        self.assertGreater(active_contract["days_until_expiry"], 0)

        self.set_booking_dates_for_test(
            booking["id"],
            date.today() - timedelta(days=1),
        )
        expiry_status, expired_contract = self.client.request(
            "PATCH",
            f"/admin/contracts/{contract['id']}",
            {"status": "Expired"},
            token=admin_token,
        )
        self.assertEqual(expiry_status, 200, expired_contract)
        self.assertEqual(expired_contract["status"], "Expired")
        self.assertLess(expired_contract["days_until_expiry"], 0)

        active_to_cancelled, _ = self.create_contract_for_test(
            "contract-active-cancelled@example.com",
            admin_token,
        )
        self.set_contract_status_for_test(active_to_cancelled["id"], "Active")
        cancelled_status, cancelled_contract = self.client.request(
            "PATCH",
            f"/admin/contracts/{active_to_cancelled['id']}",
            {"status": "Cancelled"},
            token=admin_token,
        )
        self.assertEqual(cancelled_status, 200, cancelled_contract)
        self.assertEqual(cancelled_contract["status"], "Cancelled")

    def test_contract_status_endpoint_rejects_invalid_and_terminal_transitions(self) -> None:
        admin_token = self.create_admin()
        contract, _ = self.create_contract_for_test(
            "contract-invalid-transition@example.com",
            admin_token,
        )

        for invalid_status in ("Draft", "Expired"):
            response_status, _ = self.client.request(
                "PATCH",
                f"/admin/contracts/{contract['id']}",
                {"status": invalid_status},
                token=admin_token,
            )
            self.assertEqual(response_status, 400)

        active_status, _ = self.client.request(
            "PATCH",
            f"/admin/contracts/{contract['id']}",
            {"status": "Active"},
            token=admin_token,
        )
        self.assertEqual(active_status, 200)
        active_to_draft_status, _ = self.client.request(
            "PATCH",
            f"/admin/contracts/{contract['id']}",
            {"status": "Draft"},
            token=admin_token,
        )
        self.assertEqual(active_to_draft_status, 400)

        for terminal_status in ("Expired", "Cancelled"):
            terminal_contract, _ = self.create_contract_for_test(
                f"contract-terminal-{terminal_status.lower()}@example.com",
                admin_token,
            )
            self.set_contract_status_for_test(
                terminal_contract["id"],
                terminal_status,
            )
            for requested_status in ("Draft", "Active", "Expired", "Cancelled"):
                response_status, _ = self.client.request(
                    "PATCH",
                    f"/admin/contracts/{terminal_contract['id']}",
                    {"status": requested_status},
                    token=admin_token,
                )
                self.assertEqual(
                    response_status,
                    400,
                    f"{terminal_status} should be terminal, not {requested_status}",
                )

    def test_contract_status_update_rejects_invalid_status_and_immutable_fields(self) -> None:
        admin_token = self.create_admin()
        contract, _ = self.create_contract_for_test(
            "contract-invalid-payload@example.com",
            admin_token,
        )

        invalid_status, _ = self.client.request(
            "PATCH",
            f"/admin/contracts/{contract['id']}",
            {"status": "Pending"},
            token=admin_token,
        )
        self.assertEqual(invalid_status, 422)

        immutable_field_status, _ = self.client.request(
            "PATCH",
            f"/admin/contracts/{contract['id']}",
            {"status": "Active", "booking_id": 999999},
            token=admin_token,
        )
        self.assertEqual(immutable_field_status, 422)

    def test_admin_quotation_routes_enforce_admin_authorization(self) -> None:
        customer, customer_token = self.create_customer_access(
            "quotation-auth-customer@example.com"
        )
        admin_token = self.create_admin()
        equipment = self.create_test_equipment(
            admin_token, customer["id"], "Quotation Authorization Excavator"
        )
        quotation = self.create_quotation_for_test(
            customer["id"], equipment["id"], admin_token
        )
        payload = {"status": "Sent"}

        for method, path, body in (
            ("GET", "/admin/quotations", None),
            ("GET", f"/admin/quotations/{quotation['id']}", None),
            ("GET", "/admin/quotations/booking/1", None),
            ("POST", "/admin/quotations/booking/1", {}),
            ("GET", "/admin/quotations/rental-request/1", None),
            ("POST", "/admin/quotations/rental-request/1", {"daily_rate": "100.00"}),
            ("POST", "/admin/quotations", self.create_quotation_payload(customer["id"], equipment["id"])),
            ("PATCH", f"/admin/quotations/{quotation['id']}", payload),
        ):
            response_status, _ = self.client.request(method, path, body)
            self.assertEqual(response_status, 401, f"{method} {path}")

        for method, path, body in (
            ("GET", "/admin/quotations", None),
            ("GET", f"/admin/quotations/{quotation['id']}", None),
            ("GET", "/admin/quotations/booking/1", None),
            ("POST", "/admin/quotations/booking/1", {}),
            ("GET", "/admin/quotations/rental-request/1", None),
            ("POST", "/admin/quotations/rental-request/1", {"daily_rate": "100.00"}),
            ("POST", "/admin/quotations", self.create_quotation_payload(customer["id"], equipment["id"])),
            ("PATCH", f"/admin/quotations/{quotation['id']}", payload),
        ):
            response_status, _ = self.client.request(
                method,
                path,
                body,
                token=customer_token,
            )
            self.assertEqual(response_status, 403, f"{method} {path}")

        for method, path, body in (
            ("GET", "/customer/bookings/1/quotation", None),
            ("POST", "/customer/bookings/1/quotation/response", {"status": "Accepted"}),
            ("GET", "/customer/rental-requests/1/quotation", None),
        ):
            response_status, _ = self.client.request(method, path, body, token=admin_token)
            self.assertEqual(response_status, 403, f"{method} {path}")

    def test_approved_booking_requires_customer_confirmation_before_payment(self) -> None:
        customer, customer_token = self.create_customer_access(
            "customer-confirmation-payment@example.com"
        )
        admin_token = self.create_admin()
        equipment = self.create_test_equipment(
            admin_token, customer["id"], "Confirmation Payment Grader"
        )
        booking, _ = self.create_booking_for_test(
            customer_token, equipment["id"], start_offset=12
        )
        premature_active_status, _ = self.client.request(
            "PATCH",
            f"/bookings/{booking['id']}",
            {"booking_status": "active"},
            token=admin_token,
        )
        self.assertEqual(premature_active_status, 409)

        approved_status, approved = self.client.request(
            "PATCH", f"/bookings/{booking['id']}",
            {"booking_status": "approved"}, token=admin_token,
        )
        self.assertEqual(approved_status, 200, approved)
        self.assertEqual(approved["booking_status"], "approved")
        self.assertTrue(approved["customer_confirmation_required"])
        self.assertIsNone(approved["customer_confirmed_at"])

        payment_payload = {
            "booking_id": booking["id"],
            "payment_method": "Bank Transfer",
            "idempotency_key": "confirmation-payment-once",
        }
        payment_status, payment_error = self.client.request(
            "POST", "/payments/requests", payment_payload, token=customer_token,
        )
        self.assertEqual(payment_status, 409)
        self.assertIn("Confirm this approved booking", payment_error["detail"])

        confirm_status, confirmed = self.client.request(
            "POST", f"/bookings/{booking['id']}/confirm", token=customer_token,
        )
        self.assertEqual(confirm_status, 200, confirmed)
        self.assertIsNotNone(confirmed["customer_confirmed_at"])
        retry_status, retry = self.client.request(
            "POST", f"/bookings/{booking['id']}/confirm", token=customer_token,
        )
        self.assertEqual(retry_status, 200, retry)
        self.assertEqual(retry["id"], confirmed["id"])

        payment_status, payment = self.client.request(
            "POST", "/payments/requests", payment_payload, token=customer_token,
        )
        self.assertEqual(payment_status, 201, payment)
        self.assertEqual(payment["payment_status"], "pending")

    def test_booking_quotation_draft_saves_and_reuses_for_past_booking_dates(self) -> None:
        customer, customer_token = self.create_customer_access(
            "past-booking-quotation@example.com"
        )
        admin_token = self.create_admin()
        equipment = self.create_test_equipment(
            admin_token, customer["id"], "Past Booking Quotation Grader",
            daily_rate=Decimal("2800.00"),
        )
        booking, _ = self.create_booking_for_test(
            customer_token, equipment["id"], start_offset=10
        )
        past_start = date.today() - timedelta(days=6)
        past_end = date.today() - timedelta(days=1)
        with self.session_factory() as session:
            saved_booking = session.get(BookingModel, booking["id"])
            saved_booking.start_date = past_start
            saved_booking.end_date = past_end
            session.commit()

        payload = {"transportation_charge": "100.00", "notes": "Booking terms"}
        first_status, first = self.client.request(
            "POST", f"/admin/quotations/booking/{booking['id']}",
            payload, token=admin_token,
        )
        self.assertEqual(first_status, 200, first)
        self.assertEqual(first["booking_id"], booking["id"])
        self.assertEqual(first["rental_days"], 5)
        self.assertEqual(Decimal(str(first["rental_subtotal"])), Decimal("14000.00"))

        second_status, second = self.client.request(
            "POST", f"/admin/quotations/booking/{booking['id']}",
            {**payload, "other_charges": "25.00"}, token=admin_token,
        )
        self.assertEqual(second_status, 200, second)
        self.assertEqual(second["id"], first["id"])
        with self.session_factory() as session:
            self.assertEqual(
                session.query(QuotationModel).filter_by(booking_id=booking["id"]).count(),
                1,
            )

    def test_booking_quotation_admin_customer_acceptance_flow(self) -> None:
        customer, customer_token = self.create_customer_access(
            "booking-quotation-flow-customer@example.com"
        )
        other_customer, other_customer_token = self.create_customer_access(
            "booking-quotation-flow-other@example.com"
        )
        admin_token = self.create_admin()
        equipment = self.create_test_equipment(
            admin_token, customer["id"], "Booking Quotation Flow Excavator",
            daily_rate=Decimal("125.00"),
        )
        booking, _ = self.create_booking_for_test(
            customer_token, equipment["id"], start_offset=10
        )
        draft_payload = {
            "transportation_charge": "50.00",
            "mobilization_charge": "25.00",
            "other_charges": "10.00",
            "discount": "5.00",
            "notes": "Return equipment in clean condition.",
        }
        draft_status, draft = self.client.request(
            "POST", f"/admin/quotations/booking/{booking['id']}",
            draft_payload, token=admin_token,
        )
        self.assertEqual(draft_status, 200, draft)
        self.assertEqual(draft["status"], "Draft")
        self.assertEqual(draft["booking_id"], booking["id"])

        saved_status, saved = self.client.request(
            "POST", f"/admin/quotations/booking/{booking['id']}",
            {**draft_payload, "other_charges": "15.00"}, token=admin_token,
        )
        self.assertEqual(saved_status, 200, saved)
        self.assertEqual(saved["id"], draft["id"], "saving edits must reuse the linked quotation")
        sent_status, sent = self.client.request(
            "PATCH", f"/admin/quotations/{draft['id']}",
            {"status": "Sent"}, token=admin_token,
        )
        self.assertEqual(sent_status, 200, sent)

        visible_status, visible = self.client.request(
            "GET", f"/customer/bookings/{booking['id']}/quotation",
            token=customer_token,
        )
        self.assertEqual(visible_status, 200, visible)
        self.assertEqual(visible["status"], "Sent")
        self.assertNotIn("customer", visible)
        other_status, _ = self.client.request(
            "GET", f"/customer/bookings/{booking['id']}/quotation",
            token=other_customer_token,
        )
        self.assertEqual(other_status, 200)
        self.assertIsNone(_)
        other_response_status, _ = self.client.request(
            "POST",
            f"/customer/bookings/{booking['id']}/quotation/response",
            {"status": "Accepted"},
            token=other_customer_token,
        )
        self.assertEqual(other_response_status, 404)

        response_status, accepted = self.client.request(
            "POST", f"/customer/bookings/{booking['id']}/quotation/response",
            {"status": "Accepted"}, token=customer_token,
        )
        self.assertEqual(response_status, 200, accepted)
        self.assertEqual(accepted["status"], "Accepted")
        expected_total = Decimal(str(booking["total_amount"])) + Decimal("85.00")
        self.assertEqual(Decimal(str(accepted["total_amount"])), expected_total)
        with self.session_factory() as session:
            saved_booking = session.get(BookingModel, booking["id"])
            self.assertEqual(saved_booking.booking_status, "pending")
            self.assertEqual(Decimal(str(saved_booking.total_amount)), expected_total)
            self.assertEqual(session.query(QuotationModel).filter_by(booking_id=booking["id"]).count(), 1)
            self.assertEqual(
                session.query(AdminNotificationModel).filter_by(
                    booking_id=booking["id"], event_type="quotation_accepted"
                ).count(),
                1,
            )
            self.assertEqual(session.query(PaymentModel).filter_by(booking_id=booking["id"]).count(), 0)
        admin_quote_status, admin_quote = self.client.request(
            "GET",
            f"/admin/quotations/booking/{booking['id']}",
            token=admin_token,
        )
        self.assertEqual(admin_quote_status, 200, admin_quote)
        self.assertEqual(admin_quote["status"], "Accepted")
        self.assertEqual(admin_quote["booking_id"], booking["id"])

        second_equipment = self.create_test_equipment(
            admin_token, customer["id"], "Rejected Quotation Flow Loader"
        )
        second_booking, _ = self.create_booking_for_test(
            customer_token, second_equipment["id"], start_offset=25
        )
        second_draft_status, second_draft = self.client.request(
            "POST", f"/admin/quotations/booking/{second_booking['id']}",
            {}, token=admin_token,
        )
        self.assertEqual(second_draft_status, 200, second_draft)
        sent_status, _ = self.client.request(
            "PATCH", f"/admin/quotations/{second_draft['id']}",
            {"status": "Sent"}, token=admin_token,
        )
        self.assertEqual(sent_status, 200)
        rejected_status, rejected = self.client.request(
            "POST", f"/customer/bookings/{second_booking['id']}/quotation/response",
            {"status": "Rejected"}, token=customer_token,
        )
        self.assertEqual(rejected_status, 200, rejected)
        self.assertEqual(rejected["status"], "Rejected")
        with self.session_factory() as session:
            self.assertEqual(
                session.query(AdminNotificationModel).filter_by(
                    booking_id=second_booking["id"], event_type="quotation_rejected"
                ).count(),
                1,
            )

    def test_completed_booking_rejects_admin_mutations_but_keeps_history_readable(self) -> None:
        customer, customer_token = self.create_customer_access(
            "completed-booking-readonly@example.com"
        )
        admin_token = self.create_admin()
        equipment = self.create_test_equipment(
            admin_token, customer["id"], "Completed Booking Read-only Excavator"
        )
        booking, _ = self.create_booking_for_test(
            customer_token,
            equipment["id"],
            start_offset=10,
            delivery_address="21 Read-only Test Site",
        )
        document_status, document = self.upload_document(
            "/documents/admin", admin_token, booking["id"], document_type="agreement"
        )
        self.assertEqual(document_status, 201, document)
        quotation_status, quotation = self.client.request(
            "POST", f"/admin/quotations/booking/{booking['id']}",
            {"notes": "Completed booking test terms."}, token=admin_token,
        )
        self.assertEqual(quotation_status, 200, quotation)
        sent_status, _ = self.client.request(
            "PATCH", f"/admin/quotations/{quotation['id']}",
            {"status": "Sent"}, token=admin_token,
        )
        self.assertEqual(sent_status, 200)
        approval_status, _ = self.client.request(
            "PATCH", f"/bookings/{booking['id']}",
            {"booking_status": "approved"}, token=admin_token,
        )
        self.assertEqual(approval_status, 200)

        confirmation_status, confirmation = self.client.request(
            "POST",
            f"/bookings/{booking['id']}/confirm",
            token=customer_token,
        )
        self.assertEqual(confirmation_status, 200, confirmation)

        mobilization_status, mobilization = self.client.request(
            "POST", f"/admin/mobilizations/from-booking/{booking['id']}",
            {"scheduled_delivery_at": (datetime.now(timezone.utc) + timedelta(days=2)).isoformat()},
            token=admin_token,
        )
        self.assertEqual(mobilization_status, 201, mobilization)
        with self.session_factory() as session:
            saved_booking = session.get(BookingModel, booking["id"])
            saved_booking.booking_status = "completed"
            session.commit()

        for path, body in (
            (f"/bookings/{booking['id']}", {"booking_status": "active"}),
            (f"/bookings/{booking['id']}", {"booking_status": "completed"}),
            (f"/admin/quotations/{quotation['id']}", {"notes": "Changed terms"}),
            (f"/admin/mobilizations/{mobilization['id']}", {"driver_name": "Changed driver"}),
        ):
            update_status, _ = self.client.request(
                "PATCH", path, body, token=admin_token
            )
            self.assertEqual(update_status, 409, path)

        for method, path, body in (
            ("POST", f"/admin/mobilizations/{mobilization['id']}/dispatch", {}),
            ("POST", f"/admin/mobilizations/{mobilization['id']}/inspections/dispatch", self.complete_inspection_payload("dispatch", {"result": "pass"})),
            ("POST", f"/admin/mobilizations/from-booking/{booking['id']}", {}),
            ("POST", f"/admin/quotations/booking/{booking['id']}", {"notes": "New terms"}),
            ("POST", "/documents/admin", None),
        ):
            if path == "/documents/admin":
                blocked_upload_status, _ = self.client.request_multipart(
                    method,
                    path,
                    {"booking_id": str(booking["id"]), "document_type": "agreement"},
                    "blocked.pdf",
                    "application/pdf",
                    b"%PDF-1.7\nRead-only test\n%%EOF\n",
                    admin_token,
                )
            else:
                blocked_upload_status, _ = self.client.request(
                    method,
                    path,
                    body,
                    token=admin_token,
                    headers=(
                        {"Idempotency-Key": secrets.token_urlsafe(24)}
                        if "/inspections/" in path
                        else None
                    ),
                )
            self.assertEqual(blocked_upload_status, 409, path)

        blocked_address_status, _ = self.client.request(
            "PATCH", f"/bookings/{booking['id']}/delivery-address",
            {"delivery_address": "Changed completed address"}, token=customer_token,
        )
        self.assertEqual(blocked_address_status, 409)
        blocked_response_status, _ = self.client.request(
            "POST", f"/customer/bookings/{booking['id']}/quotation/response",
            {"status": "Accepted"}, token=customer_token,
        )
        self.assertEqual(blocked_response_status, 409)

        documents_status, documents = self.client.request(
            "GET", f"/documents/admin/bookings/{booking['id']}", token=admin_token
        )
        self.assertEqual(documents_status, 200)
        self.assertEqual([item["id"] for item in documents], [document["id"]])
        for suffix in ("preview", "download"):
            file_status, contents = self.client.request(
                "GET", f"/documents/admin/{document['id']}/{suffix}", token=admin_token
            )
            self.assertEqual(file_status, 200)
            self.assertEqual(contents, b"%PDF-1.7\nFictional test document\n%%EOF\n")
        quotation_read_status, saved_quotation = self.client.request(
            "GET", f"/admin/quotations/{quotation['id']}", token=admin_token
        )
        self.assertEqual(quotation_read_status, 200)
        self.assertEqual(saved_quotation["status"], "Sent")
        mobilization_read_status, saved_mobilization = self.client.request(
            "GET", f"/admin/mobilizations/{mobilization['id']}", token=admin_token
        )
        self.assertEqual(mobilization_read_status, 200)
        self.assertEqual(saved_mobilization["booking"]["booking_status"], "completed")

    def test_quotation_creation_validates_customer_equipment_and_availability(self) -> None:
        customer, _ = self.create_customer_access(
            "quotation-validation-customer@example.com"
        )
        admin_token = self.create_admin()
        equipment = self.create_test_equipment(
            admin_token, customer["id"], "Quotation Validation Excavator"
        )
        payload = self.create_quotation_payload(customer["id"], equipment["id"])

        missing_customer_status, _ = self.client.request(
            "POST",
            "/admin/quotations",
            {**payload, "customer_id": 999999},
            token=admin_token,
        )
        self.assertEqual(missing_customer_status, 404)

        with self.session_factory() as session:
            admin_id = session.query(UserModel).filter_by(role="admin").one().id
        non_customer_status, _ = self.client.request(
            "POST",
            "/admin/quotations",
            {**payload, "customer_id": admin_id},
            token=admin_token,
        )
        self.assertEqual(non_customer_status, 422)

        missing_equipment_status, _ = self.client.request(
            "POST",
            "/admin/quotations",
            {**payload, "equipment_id": 999999},
            token=admin_token,
        )
        self.assertEqual(missing_equipment_status, 404)

        unavailable_status, unavailable_equipment = self.client.request(
            "PUT",
            f"/equipment/{equipment['id']}",
            {"availability_status": "rented"},
            token=admin_token,
        )
        self.assertEqual(unavailable_status, 200, unavailable_equipment)
        quotation_status, _ = self.client.request(
            "POST",
            "/admin/quotations",
            payload,
            token=admin_token,
        )
        self.assertEqual(quotation_status, 409)

    def test_quotation_calculates_exclusive_rental_days_and_decimal_totals(self) -> None:
        customer, _ = self.create_customer_access(
            "quotation-calculation-customer@example.com"
        )
        admin_token = self.create_admin()
        equipment = self.create_test_equipment(
            admin_token,
            customer["id"],
            "Quotation Calculation Excavator",
            daily_rate=Decimal("125.25"),
        )
        quotation = self.create_quotation_for_test(
            customer["id"],
            equipment["id"],
            admin_token,
            transportation_charge="0.10",
            mobilization_charge="0.20",
            other_charges="0.30",
            discount="0.15",
        )

        self.assertEqual(quotation["rental_days"], 3)
        self.assertEqual(Decimal(str(quotation["daily_rate"])), Decimal("125.25"))
        self.assertEqual(
            Decimal(str(quotation["rental_subtotal"])),
            Decimal("375.75"),
        )
        self.assertEqual(
            Decimal(str(quotation["total_amount"])),
            Decimal("376.20"),
        )
        self.assertEqual(quotation["status"], "Draft")
        self.assertNotIn("hashed_password", quotation["customer"])

        edited_status, edited = self.client.request(
            "PATCH",
            f"/admin/quotations/{quotation['id']}",
            {
                "rental_end_date": (
                    date.fromisoformat(quotation["rental_end_date"])
                    + timedelta(days=1)
                ).isoformat(),
                "other_charges": "0.35",
            },
            token=admin_token,
        )
        self.assertEqual(edited_status, 200, edited)
        self.assertEqual(edited["rental_days"], 4)
        self.assertEqual(
            Decimal(str(edited["rental_subtotal"])),
            Decimal("501.00"),
        )
        self.assertEqual(
            Decimal(str(edited["total_amount"])),
            Decimal("501.50"),
        )

        changed_equipment_status, changed_equipment = self.client.request(
            "PUT",
            f"/equipment/{equipment['id']}",
            {"daily_rate": "999.99"},
            token=admin_token,
        )
        self.assertEqual(changed_equipment_status, 200, changed_equipment)
        read_status, read_quotation = self.client.request(
            "GET",
            f"/admin/quotations/{quotation['id']}",
            token=admin_token,
        )
        self.assertEqual(read_status, 200, read_quotation)
        self.assertEqual(
            Decimal(str(read_quotation["daily_rate"])),
            Decimal("125.25"),
        )
        self.assertEqual(
            Decimal(str(read_quotation["total_amount"])),
            Decimal("501.50"),
        )

    def test_quotation_rejects_invalid_dates_negative_charges_and_excessive_discount(self) -> None:
        customer, _ = self.create_customer_access(
            "quotation-amount-validation-customer@example.com"
        )
        admin_token = self.create_admin()
        equipment = self.create_test_equipment(
            admin_token, customer["id"], "Quotation Amount Validation Excavator"
        )
        payload = self.create_quotation_payload(customer["id"], equipment["id"])

        invalid_date_status, _ = self.client.request(
            "POST",
            "/admin/quotations",
            {**payload, "rental_end_date": payload["rental_start_date"]},
            token=admin_token,
        )
        self.assertEqual(invalid_date_status, 422)

        past_start_date = date.today() - timedelta(days=1)
        past_date_status, _ = self.client.request(
            "POST",
            "/admin/quotations",
            {
                **payload,
                "rental_start_date": past_start_date.isoformat(),
                "rental_end_date": (past_start_date + timedelta(days=3)).isoformat(),
            },
            token=admin_token,
        )
        self.assertEqual(past_date_status, 422)

        for field in (
            "transportation_charge",
            "mobilization_charge",
            "other_charges",
            "discount",
        ):
            negative_status, _ = self.client.request(
                "POST",
                "/admin/quotations",
                {**payload, field: "-0.01"},
                token=admin_token,
            )
            self.assertEqual(negative_status, 422, field)

        excessive_discount_status, excessive_discount = self.client.request(
            "POST",
            "/admin/quotations",
            {**payload, "discount": "376.00"},
            token=admin_token,
        )
        self.assertEqual(excessive_discount_status, 422, excessive_discount)

    def test_quotation_database_checks_duration_and_subtotal(self) -> None:
        customer, _ = self.create_customer_access(
            "quotation-database-check-customer@example.com"
        )
        admin_token = self.create_admin()
        equipment = self.create_test_equipment(
            admin_token, customer["id"], "Quotation Database Check Excavator"
        )
        quotation = self.create_quotation_for_test(
            customer["id"], equipment["id"], admin_token
        )
        daily_rate = Decimal(str(quotation["daily_rate"]))
        rental_days = quotation["rental_days"]
        rental_subtotal = Decimal(str(quotation["rental_subtotal"]))
        total_amount = Decimal(str(quotation["total_amount"]))
        start_date = date.fromisoformat(quotation["rental_start_date"])
        end_date = date.fromisoformat(quotation["rental_end_date"])

        def make_direct_quotation(
            suffix: str,
            days: int,
            subtotal: Decimal,
            total: Decimal,
        ) -> QuotationModel:
            return QuotationModel(
                quotation_number=f"TEST-{suffix}-{quotation['id']}",
                customer_id=quotation["customer_id"],
                equipment_id=quotation["equipment_id"],
                rental_start_date=start_date,
                rental_end_date=end_date,
                daily_rate=daily_rate,
                rental_days=days,
                rental_subtotal=subtotal,
                transportation_charge=Decimal(
                    str(quotation["transportation_charge"])
                ),
                mobilization_charge=Decimal(
                    str(quotation["mobilization_charge"])
                ),
                other_charges=Decimal(str(quotation["other_charges"])),
                discount=Decimal(str(quotation["discount"])),
                total_amount=total,
                status="Draft",
            )

        invalid_duration_days = rental_days + 1
        invalid_duration_subtotal = daily_rate * invalid_duration_days
        invalid_duration = make_direct_quotation(
            "DURATION",
            invalid_duration_days,
            invalid_duration_subtotal,
            invalid_duration_subtotal,
        )
        with self.session_factory() as session:
            session.add(invalid_duration)
            with self.assertRaises(IntegrityError):
                session.commit()
            session.rollback()

        invalid_subtotal = make_direct_quotation(
            "SUBTOTAL",
            rental_days,
            rental_subtotal + Decimal("0.01"),
            total_amount + Decimal("0.01"),
        )
        with self.session_factory() as session:
            session.add(invalid_subtotal)
            with self.assertRaises(IntegrityError):
                session.commit()
            session.rollback()

    def test_quotation_numbers_are_unique_in_api_and_database(self) -> None:
        customer, _ = self.create_customer_access(
            "quotation-unique-customer@example.com"
        )
        admin_token = self.create_admin()
        equipment = self.create_test_equipment(
            admin_token, customer["id"], "Quotation Unique Number Excavator"
        )
        first = self.create_quotation_for_test(
            customer["id"], equipment["id"], admin_token
        )
        second = self.create_quotation_for_test(
            customer["id"], equipment["id"], admin_token
        )
        self.assertNotEqual(first["quotation_number"], second["quotation_number"])

        with self.session_factory() as session:
            duplicate = QuotationModel(
                quotation_number=first["quotation_number"],
                customer_id=first["customer_id"],
                equipment_id=first["equipment_id"],
                rental_start_date=date.fromisoformat(first["rental_start_date"]),
                rental_end_date=date.fromisoformat(first["rental_end_date"]),
                daily_rate=Decimal(str(first["daily_rate"])),
                rental_days=first["rental_days"],
                rental_subtotal=Decimal(str(first["rental_subtotal"])),
                transportation_charge=Decimal(str(first["transportation_charge"])),
                mobilization_charge=Decimal(str(first["mobilization_charge"])),
                other_charges=Decimal(str(first["other_charges"])),
                discount=Decimal(str(first["discount"])),
                total_amount=Decimal(str(first["total_amount"])),
                status="Draft",
            )
            session.add(duplicate)
            with self.assertRaises(IntegrityError):
                session.commit()
            session.rollback()

    def test_quotation_status_transitions_and_draft_edits_are_controlled(self) -> None:
        customer, _ = self.create_customer_access(
            "quotation-transition-customer@example.com"
        )
        admin_token = self.create_admin()
        equipment = self.create_test_equipment(
            admin_token, customer["id"], "Quotation Transition Excavator"
        )
        quotation = self.create_quotation_for_test(
            customer["id"], equipment["id"], admin_token
        )

        direct_accept_status, _ = self.client.request(
            "PATCH",
            f"/admin/quotations/{quotation['id']}",
            {"status": "Accepted"},
            token=admin_token,
        )
        self.assertEqual(direct_accept_status, 400)

        sent_status, sent = self.client.request(
            "PATCH",
            f"/admin/quotations/{quotation['id']}",
            {"status": "Sent"},
            token=admin_token,
        )
        self.assertEqual(sent_status, 200, sent)
        self.assertEqual(sent["status"], "Sent")

        edit_sent_status, _ = self.client.request(
            "PATCH",
            f"/admin/quotations/{quotation['id']}",
            {"other_charges": "1.00"},
            token=admin_token,
        )
        self.assertEqual(edit_sent_status, 400)

        accepted_status, accepted = self.client.request(
            "PATCH",
            f"/admin/quotations/{quotation['id']}",
            {"status": "Accepted"},
            token=admin_token,
        )
        self.assertEqual(accepted_status, 200, accepted)
        self.assertEqual(accepted["status"], "Accepted")

        terminal_status, _ = self.client.request(
            "PATCH",
            f"/admin/quotations/{quotation['id']}",
            {"status": "Rejected"},
            token=admin_token,
        )
        self.assertEqual(terminal_status, 400)

        rejected_quotation = self.create_quotation_for_test(
            customer["id"], equipment["id"], admin_token
        )
        self.client.request(
            "PATCH",
            f"/admin/quotations/{rejected_quotation['id']}",
            {"status": "Sent"},
            token=admin_token,
        )
        rejected_status, rejected = self.client.request(
            "PATCH",
            f"/admin/quotations/{rejected_quotation['id']}",
            {"status": "Rejected"},
            token=admin_token,
        )
        self.assertEqual(rejected_status, 200, rejected)
        self.assertEqual(rejected["status"], "Rejected")

    def test_quotation_list_filters_missing_records_and_rejects_unexpected_fields(self) -> None:
        customer, _ = self.create_customer_access(
            "quotation-list-customer@example.com"
        )
        admin_token = self.create_admin()
        equipment = self.create_test_equipment(
            admin_token, customer["id"], "Quotation List Excavator"
        )
        quotation = self.create_quotation_for_test(
            customer["id"], equipment["id"], admin_token
        )

        list_status, drafts = self.client.request(
            "GET",
            "/admin/quotations?status=Draft",
            token=admin_token,
        )
        self.assertEqual(list_status, 200, drafts)
        self.assertEqual([item["id"] for item in drafts], [quotation["id"]])
        self.assertEqual(
            self.client.request(
                "GET",
                "/admin/quotations?status=Unknown",
                token=admin_token,
            )[0],
            422,
        )

        for path in ("/admin/quotations/999999", "/admin/quotations/0"):
            missing_status, _ = self.client.request(
                "GET",
                path,
                token=admin_token,
            )
            self.assertIn(missing_status, (404, 422))
        missing_update_status, _ = self.client.request(
            "PATCH",
            "/admin/quotations/999999",
            {"status": "Sent"},
            token=admin_token,
        )
        self.assertEqual(missing_update_status, 404)

        payload = self.create_quotation_payload(customer["id"], equipment["id"])
        for extra in (
            {"quotation_number": "CLIENT-QUOTE"},
            {"daily_rate": "1.00"},
            {"rental_days": 1},
            {"rental_subtotal": "1.00"},
            {"total_amount": "1.00"},
            {"status": "Sent"},
        ):
            unexpected_status, _ = self.client.request(
                "POST",
                "/admin/quotations",
                {**payload, **extra},
                token=admin_token,
            )
            self.assertEqual(unexpected_status, 422, extra)

        for extra in (
            {"quotation_number": "CLIENT-QUOTE"},
            {"daily_rate": "1.00"},
            {"rental_days": 1},
            {"rental_subtotal": "1.00"},
            {"total_amount": "1.00"},
            {"id": 25},
        ):
            unexpected_status, _ = self.client.request(
                "PATCH",
                f"/admin/quotations/{quotation['id']}",
                extra,
                token=admin_token,
            )
            self.assertEqual(unexpected_status, 422, extra)

    def test_admin_dashboard_aggregates_equipment_bookings_and_payment_statuses(self) -> None:
        customer, customer_token = self.create_customer_access(
            "dashboard-customer@example.com"
        )
        admin_token = self.create_admin()
        excavator = self.create_test_equipment(
            admin_token, customer["id"], "Dashboard Excavator"
        )
        loader_status, loader = self.client.request(
            "POST",
            "/equipment",
            {
                "owner_id": customer["id"],
                "name": "Dashboard Loader",
                "category": "Loader",
                "daily_rate": 250,
            },
            token=admin_token,
        )
        self.assertEqual(loader_status, 201, loader)
        first_booking, _ = self.create_booking_for_test(
            customer_token, excavator["id"], 2
        )
        second_booking, _ = self.create_booking_for_test(
            customer_token, loader["id"], 10
        )
        admin_status, admin = self.client.request("GET", "/auth/me", token=admin_token)
        self.assertEqual(admin_status, 200, admin)

        now = datetime.now(timezone.utc)
        with self.session_factory() as session:
            session.get(EquipmentModel, loader["id"]).availability_status = "rented"
            active_booking = session.get(BookingModel, second_booking["id"])
            active_booking.booking_status = "active"
            active_booking.start_date = date.today() - timedelta(days=1)
            active_booking.end_date = date.today() + timedelta(days=2)
            session.add_all(
                [
                    PaymentModel(
                        booking_id=first_booking["id"],
                        amount=Decimal("120.00"),
                        payment_method="Bank Transfer",
                        payment_status="paid",
                        paid_at=now,
                    ),
                    PaymentModel(
                        booking_id=first_booking["id"],
                        amount=Decimal("50.00"),
                        payment_method="Cash",
                        payment_status="pending",
                    ),
                    PaymentModel(
                        booking_id=first_booking["id"],
                        amount=Decimal("20.00"),
                        payment_method="Check",
                        payment_status="failed",
                    ),
                    PaymentModel(
                        booking_id=first_booking["id"],
                        amount=Decimal("30.00"),
                        payment_method="Other",
                        payment_status="refunded",
                        paid_at=now,
                    ),
                    PaymentModel(
                        booking_id=second_booking["id"],
                        amount=Decimal("900.00"),
                        payment_method="Bank Transfer",
                        payment_status="paid",
                        paid_at=now - timedelta(days=40),
                    ),
                    AdminNotificationModel(
                        admin_id=admin["id"],
                        booking_id=first_booking["id"],
                        event_type="cancellation_requested",
                        title="Cancellation requested",
                        message="A real booking cancellation needs review.",
                    ),
                ]
            )
            session.commit()

        status_code, dashboard = self.client.request(
            "GET", "/admin/dashboard?period=this_month", token=admin_token
        )
        self.assertEqual(status_code, 200, dashboard)
        self.assertEqual(dashboard["equipment_counts"]["available"], 1)
        self.assertEqual(dashboard["equipment_counts"]["rented"], 1)
        equipment_status, equipment_records = self.client.request(
            "GET", "/equipment", token=admin_token
        )
        self.assertEqual(equipment_status, 200, equipment_records)
        effective_equipment_counts = {
            "available": 0,
            "rented": 0,
            "maintenance": 0,
            "unavailable": 0,
        }
        for equipment_record in equipment_records:
            current_status = equipment_record["availability_status"]
            effective_equipment_counts[current_status] = (
                effective_equipment_counts.get(current_status, 0) + 1
            )
        self.assertEqual(dashboard["equipment_counts"], effective_equipment_counts)
        self.assertEqual(dashboard["customer_count"], 1)
        self.assertEqual(dashboard["booking_counts"]["pending"], 1)
        self.assertEqual(dashboard["booking_counts"]["active"], 1)
        self.assertEqual(dashboard["payment_statuses"]["paid"]["count"], 2)
        self.assertEqual(dashboard["payment_statuses"]["paid"]["amount"], "1020.00")
        self.assertEqual(dashboard["payment_statuses"]["pending"]["amount"], "50.00")
        self.assertEqual(dashboard["payment_statuses"]["failed"]["amount"], "20.00")
        self.assertEqual(dashboard["payment_statuses"]["refunded"]["amount"], "30.00")
        self.assertEqual(dashboard["collected_total"], "120.00")
        self.assertEqual(
            dashboard["equipment_revenue"],
            [{"category": "Excavator", "amount": "120.00"}],
        )
        self.assertEqual(len(dashboard["revenue_buckets"]), 6)
        self.assertEqual(
            sum(Decimal(item["amount"]) for item in dashboard["revenue_buckets"]),
            Decimal("120.00"),
        )
        self.assertEqual(dashboard["recent_bookings"][0]["id"], second_booking["id"])
        self.assertEqual(dashboard["recent_rental_requests"], [])
        self.assertNotIn("customer_email", dashboard["recent_bookings"][0])
        self.assertNotIn("hashed_password", dashboard)
        self.assertEqual(
            dashboard["admin_notifications"][0]["title"],
            "Cancellation requested",
        )

        today_status, today_dashboard = self.client.request(
            "GET", "/admin/dashboard?period=today", token=admin_token
        )
        self.assertEqual(today_status, 200, today_dashboard)
        self.assertEqual(today_dashboard["collected_total"], "120.00")
        self.assertEqual(len(today_dashboard["revenue_buckets"]), 6)

        week_status, week_dashboard = self.client.request(
            "GET", "/admin/dashboard?period=this_week", token=admin_token
        )
        self.assertEqual(week_status, 200, week_dashboard)
        self.assertEqual(week_dashboard["collected_total"], "120.00")
        self.assertEqual(len(week_dashboard["revenue_buckets"]), 7)

    def test_admin_dashboard_requires_admin_and_returns_empty_aggregates(self) -> None:
        _, customer_token = self.create_customer_access(
            "dashboard-customer@example.com"
        )
        unauthenticated_status, _ = self.client.request("GET", "/admin/dashboard")
        self.assertEqual(unauthenticated_status, 401)
        customer_status, _ = self.client.request(
            "GET", "/admin/dashboard", token=customer_token
        )
        self.assertEqual(customer_status, 403)

        admin_token = self.create_admin()
        status_code, dashboard = self.client.request(
            "GET", "/admin/dashboard", token=admin_token
        )
        self.assertEqual(status_code, 200, dashboard)
        self.assertEqual(dashboard["equipment_counts"]["available"], 0)
        self.assertEqual(dashboard["customer_count"], 1)
        self.assertTrue(
            all(count == 0 for count in dashboard["booking_counts"].values())
        )
        self.assertEqual(dashboard["recent_bookings"], [])
        self.assertEqual(dashboard["recent_rental_requests"], [])
        self.assertEqual(dashboard["collected_total"], "0.00")
        self.assertTrue(
            all(bucket["amount"] == "0.00" for bucket in dashboard["revenue_buckets"])
        )

    def test_admin_dashboard_returns_recent_rental_requests_with_booking_data(self) -> None:
        customer, customer_token = self.create_customer_access(
            "dashboard-request-customer@example.com"
        )
        admin_token = self.create_admin()
        equipment = self.create_test_equipment(
            admin_token, customer["id"], "Dashboard Request Booking Equipment"
        )
        booking, _ = self.create_booking_for_test(
            customer_token, equipment["id"], 2
        )
        now = datetime.now(timezone.utc)

        with self.session_factory() as session:
            session.get(BookingModel, booking["id"]).created_at = now - timedelta(
                days=1
            )
            catalogue_entry = EquipmentCatalogueModel(
                name="Dashboard Request Catalogue Equipment",
                category="Earthmoving",
                equipment_size="Large",
            )
            session.add(catalogue_entry)
            session.flush()
            rental_listing = RentalListingModel(
                catalogue_entry_id=catalogue_entry.id,
                daily_rate=Decimal("250.00"),
            )
            session.add(rental_listing)
            session.flush()
            older_request = RentalRequestModel(
                customer_id=customer["id"],
                rental_listing_id=rental_listing.id,
                start_date=date.today() + timedelta(days=4),
                end_date=date.today() + timedelta(days=7),
                status="in_review",
                created_at=now - timedelta(days=2),
            )
            newer_request = RentalRequestModel(
                customer_id=customer["id"],
                rental_listing_id=rental_listing.id,
                start_date=date.today() + timedelta(days=5),
                end_date=date.today() + timedelta(days=8),
                status="pending",
                created_at=now,
            )
            session.add_all([older_request, newer_request])
            session.commit()
            older_request_id = older_request.id
            newer_request_id = newer_request.id

        status_code, dashboard = self.client.request(
            "GET", "/admin/dashboard", token=admin_token
        )
        self.assertEqual(status_code, 200, dashboard)
        self.assertEqual(dashboard["recent_bookings"][0]["id"], booking["id"])
        self.assertEqual(
            [request["id"] for request in dashboard["recent_rental_requests"]],
            [newer_request_id, older_request_id],
        )
        self.assertEqual(
            dashboard["recent_rental_requests"][0]["customer_name"],
            customer["full_name"],
        )
        self.assertEqual(
            dashboard["recent_rental_requests"][0]["equipment_name"],
            "Dashboard Request Catalogue Equipment",
        )
        self.assertEqual(
            dashboard["recent_rental_requests"][0]["status"], "pending"
        )
        self.assertNotIn(
            "customer_email", dashboard["recent_rental_requests"][0]
        )

    def test_admin_dashboard_booking_value_and_rental_request_relationships(self) -> None:
        customer, customer_token = self.create_customer_access(
            "dashboard-booking-value@example.com"
        )
        admin_token = self.create_admin()
        equipment = self.create_test_equipment(
            admin_token,
            customer["id"],
            "Dashboard Confirmed Booking Equipment",
        )
        confirmed_booking, _ = self.create_booking_for_test(
            customer_token, equipment["id"], 5
        )
        unconfirmed_booking, _ = self.create_booking_for_test(
            customer_token, equipment["id"], 10
        )
        pending_booking, _ = self.create_booking_for_test(
            customer_token, equipment["id"], 15
        )
        legacy_booking, _ = self.create_booking_for_test(
            customer_token, equipment["id"], 20
        )
        now = datetime.now(timezone.utc)

        with self.session_factory() as session:
            catalogue_entry = EquipmentCatalogueModel(
                name="Dashboard Request Catalogue Equipment",
                category="Earthmoving",
                equipment_size="Large",
            )
            session.add(catalogue_entry)
            session.flush()
            rental_listing = RentalListingModel(
                catalogue_entry_id=catalogue_entry.id,
                daily_rate=Decimal("125.00"),
            )
            session.add(rental_listing)
            session.flush()
            linked_request = RentalRequestModel(
                customer_id=customer["id"],
                rental_listing_id=rental_listing.id,
                start_date=date.fromisoformat(confirmed_booking["start_date"]),
                end_date=date.fromisoformat(confirmed_booking["end_date"]),
                status="confirmed",
                created_at=now - timedelta(minutes=1),
            )
            open_request = RentalRequestModel(
                customer_id=customer["id"],
                rental_listing_id=rental_listing.id,
                start_date=date.today() + timedelta(days=30),
                end_date=date.today() + timedelta(days=33),
                status="quotation_sent",
                created_at=now,
            )
            session.add_all([linked_request, open_request])
            session.flush()

            confirmed_model = session.get(BookingModel, confirmed_booking["id"])
            confirmed_model.booking_status = "approved"
            confirmed_model.customer_confirmed_at = now
            confirmed_model.rental_listing_id = rental_listing.id
            confirmed_model.rental_request_id = linked_request.id
            session.get(
                BookingModel, unconfirmed_booking["id"]
            ).booking_status = "approved"
            legacy_model = session.get(BookingModel, legacy_booking["id"])
            legacy_model.booking_status = "completed"
            legacy_model.customer_confirmation_required = False

            rental_days = (
                confirmed_model.end_date - confirmed_model.start_date
            ).days
            rental_subtotal = Decimal("125.00") * rental_days
            session.add(
                QuotationModel(
                    quotation_number=f"DASHBOARD-{confirmed_booking['id']}",
                    customer_id=customer["id"],
                    equipment_id=equipment["id"],
                    booking_id=confirmed_booking["id"],
                    rental_start_date=confirmed_model.start_date,
                    rental_end_date=confirmed_model.end_date,
                    daily_rate=Decimal("125.00"),
                    rental_days=rental_days,
                    rental_subtotal=rental_subtotal,
                    transportation_charge=Decimal("25.00"),
                    mobilization_charge=Decimal("0.00"),
                    other_charges=Decimal("0.00"),
                    discount=Decimal("0.00"),
                    total_amount=rental_subtotal + Decimal("25.00"),
                    status="Accepted",
                )
            )
            session.add_all(
                [
                    PaymentModel(
                        booking_id=confirmed_booking["id"],
                        amount=Decimal("10.00"),
                        payment_method="Cash",
                        payment_status="paid",
                        paid_at=now,
                    ),
                    PaymentModel(
                        booking_id=confirmed_booking["id"],
                        amount=Decimal("15.00"),
                        payment_method="Bank Transfer",
                        payment_status="paid",
                        paid_at=now,
                    ),
                ]
            )
            session.commit()

            expected_booking_value = (
                rental_subtotal
                + Decimal("25.00")
                + session.get(BookingModel, legacy_booking["id"]).total_amount
            )

        status_code, dashboard = self.client.request(
            "GET", "/admin/dashboard", token=admin_token
        )
        self.assertEqual(status_code, 200, dashboard)
        self.assertEqual(
            Decimal(dashboard["booking_value_total"]),
            expected_booking_value,
        )
        self.assertEqual(dashboard["completed_transaction_count"], 1)
        self.assertEqual(dashboard["payment_statuses"]["paid"]["count"], 2)
        self.assertEqual(dashboard["payment_statuses"]["paid"]["amount"], "25.00")
        dashboard_booking = next(
            item
            for item in dashboard["recent_bookings"]
            if item["id"] == confirmed_booking["id"]
        )
        self.assertEqual(
            dashboard_booking["rental_request_id"],
            linked_request.id,
        )
        self.assertEqual(
            [item["id"] for item in dashboard["recent_rental_requests"]],
            [open_request.id],
        )

    def test_admin_maintenance_routes_are_admin_only_and_database_backed(self) -> None:
        customer, _ = self.create_customer_access("maintenance-customer@example.com")
        admin_token = self.create_admin()
        equipment = self.create_test_equipment(
            admin_token, customer["id"], "Maintenance API Excavator"
        )

        self.assertEqual(self.client.request("GET", "/admin/maintenance")[0], 401)
        customer_status, _ = self.client.request(
            "GET", "/admin/maintenance", token=self.login(
                "maintenance-customer@example.com"
            )[1]["access_token"]
        )
        self.assertEqual(customer_status, 403)

        empty_status, empty_records = self.client.request(
            "GET", "/admin/maintenance", token=admin_token
        )
        self.assertEqual((empty_status, empty_records), (200, []))

        create_status, created = self.client.request(
            "POST",
            "/admin/maintenance",
            {
                "equipment_id": equipment["id"],
                "maintenance_type": "Preventive",
                "description": "Hydraulic service",
                "maintenance_date": date.today().isoformat(),
                "next_service_date": (date.today() + timedelta(days=90)).isoformat(),
                "operating_hours": "812.5",
                "cost": "420.00",
                "service_personnel": "Service Team A",
            },
            token=admin_token,
        )
        self.assertEqual(create_status, 201, created)
        self.assertEqual(created["equipment_name"], "Maintenance API Excavator")
        self.assertEqual(created["operating_hours"], "812.5")
        self.assertEqual(created["service_personnel"], "Service Team A")
        self.assertEqual(created["maintenance_status"], "scheduled")
        self.assertNotIn("owner", created)
        self.assertNotIn("email", str(created))

        list_status, listed = self.client.request(
            "GET",
            f"/admin/maintenance?equipment_id={equipment['id']}&status=scheduled",
            token=admin_token,
        )
        self.assertEqual(list_status, 200)
        self.assertEqual([item["id"] for item in listed], [created["id"]])
        detail_status, detail = self.client.request(
            "GET", f"/admin/maintenance/{created['id']}", token=admin_token
        )
        self.assertEqual(detail_status, 200)
        self.assertEqual(detail["id"], created["id"])

        with self.session_factory() as session:
            persisted = session.get(MaintenanceModel, created["id"])
            self.assertEqual(persisted.equipment_id, equipment["id"])
            self.assertEqual(persisted.operating_hours, Decimal("812.5"))

    def test_admin_maintenance_updates_and_validates_status_transitions(self) -> None:
        customer, _ = self.create_customer_access("maintenance-status@example.com")
        admin_token = self.create_admin()
        equipment = self.create_test_equipment(
            admin_token, customer["id"], "Maintenance Status Excavator"
        )
        create_status, record = self.client.request(
            "POST",
            "/admin/maintenance",
            {
                "equipment_id": equipment["id"],
                "maintenance_type": "Corrective",
                "description": "Replace worn seal",
                "maintenance_date": date.today().isoformat(),
                "cost": "75.00",
            },
            token=admin_token,
        )
        self.assertEqual(create_status, 201, record)
        self.assertIsNone(record["operating_hours"])
        self.assertIsNone(record["service_personnel"])

        update_status, updated = self.client.request(
            "PUT",
            f"/admin/maintenance/{record['id']}",
            {
                "description": "Replace seal and inspect fitting",
                "operating_hours": "950.0",
                "cost": "125.50",
            },
            token=admin_token,
        )
        self.assertEqual(update_status, 200, updated)
        self.assertEqual(updated["description"], "Replace seal and inspect fitting")
        self.assertEqual(updated["cost"], "125.50")

        in_progress_status, in_progress = self.client.request(
            "PATCH",
            f"/admin/maintenance/{record['id']}/status",
            {"status": "in_progress"},
            token=admin_token,
        )
        self.assertEqual(in_progress_status, 200, in_progress)
        self.assertEqual(in_progress["maintenance_status"], "in_progress")
        completed_status, completed = self.client.request(
            "PATCH",
            f"/admin/maintenance/{record['id']}/status",
            {"status": "completed"},
            token=admin_token,
        )
        self.assertEqual(completed_status, 200, completed)
        self.assertEqual(completed["maintenance_status"], "completed")

        invalid_transition, _ = self.client.request(
            "PATCH",
            f"/admin/maintenance/{record['id']}/status",
            {"status": "in_progress"},
            token=admin_token,
        )
        self.assertEqual(invalid_transition, 400)
        invalid_status, _ = self.client.request(
            "PATCH",
            f"/admin/maintenance/{record['id']}/status",
            {"status": "cancelled"},
            token=admin_token,
        )
        self.assertEqual(invalid_status, 422)

    def test_admin_breakdown_reports_are_database_backed_and_status_guarded(self) -> None:
        customer, _ = self.create_customer_access("breakdown-report@example.com")
        admin_token = self.create_admin()
        equipment = self.create_test_equipment(
            admin_token, customer["id"], "Breakdown Report Excavator"
        )

        self.assertEqual(
            self.client.request("GET", "/admin/maintenance/breakdown-reports")[0],
            401,
        )
        create_status, report = self.client.request(
            "POST",
            "/admin/maintenance/breakdown-reports",
            {
                "equipment_id": equipment["id"],
                "incident_description": "Hydraulic hose leak detected.",
                "reported_at": date.today().isoformat(),
            },
            token=admin_token,
        )
        self.assertEqual(create_status, 201, report)
        self.assertEqual(report["status"], "reported")
        self.assertIsNone(report["assigned_service_personnel"])

        premature_status, _ = self.client.request(
            "PATCH",
            f"/admin/maintenance/breakdown-reports/{report['id']}",
            {"status": "in_progress"},
            token=admin_token,
        )
        self.assertEqual(premature_status, 400)
        assigned_status, assigned = self.client.request(
            "PATCH",
            f"/admin/maintenance/breakdown-reports/{report['id']}",
            {
                "status": "assigned",
                "assigned_service_personnel": "Field Service Team",
            },
            token=admin_token,
        )
        self.assertEqual(assigned_status, 200, assigned)
        self.assertEqual(assigned["status"], "assigned")
        self.assertEqual(
            assigned["assigned_service_personnel"], "Field Service Team"
        )

        list_status, reports = self.client.request(
            "GET",
            f"/admin/maintenance/breakdown-reports?equipment_id={equipment['id']}&status=assigned",
            token=admin_token,
        )
        self.assertEqual(list_status, 200)
        self.assertEqual([item["id"] for item in reports], [report["id"]])

        clear_assigned_status, clear_assigned_body = self.client.request(
            "PATCH",
            f"/admin/maintenance/breakdown-reports/{report['id']}",
            {"assigned_service_personnel": None},
            token=admin_token,
        )
        self.assertEqual(clear_assigned_status, 422, clear_assigned_body)
        self.assertIn("cannot be cleared", clear_assigned_body["detail"])

        blank_assigned_status, blank_assigned_body = self.client.request(
            "PATCH",
            f"/admin/maintenance/breakdown-reports/{report['id']}",
            {"assigned_service_personnel": "   "},
            token=admin_token,
        )
        self.assertEqual(blank_assigned_status, 422, blank_assigned_body)

        clear_while_starting_status, clear_while_starting_body = self.client.request(
            "PATCH",
            f"/admin/maintenance/breakdown-reports/{report['id']}",
            {"status": "in_progress", "assigned_service_personnel": None},
            token=admin_token,
        )
        self.assertEqual(clear_while_starting_status, 422, clear_while_starting_body)

        in_progress_status, in_progress = self.client.request(
            "PATCH",
            f"/admin/maintenance/breakdown-reports/{report['id']}",
            {"status": "in_progress"},
            token=admin_token,
        )
        self.assertEqual(in_progress_status, 200, in_progress)
        self.assertEqual(in_progress["status"], "in_progress")

        clear_in_progress_status, clear_in_progress_body = self.client.request(
            "PATCH",
            f"/admin/maintenance/breakdown-reports/{report['id']}",
            {"assigned_service_personnel": None},
            token=admin_token,
        )
        self.assertEqual(clear_in_progress_status, 422, clear_in_progress_body)
        self.assertIn("cannot be cleared", clear_in_progress_body["detail"])

        with self.session_factory() as session:
            persisted = session.get(BreakdownReportModel, report["id"])
            self.assertEqual(persisted.equipment_id, equipment["id"])
            self.assertEqual(persisted.status, "in_progress")
            self.assertEqual(persisted.assigned_service_personnel, "Field Service Team")

    def test_maintenance_schema_migration_matches_nullable_history_and_breakdown_model(self) -> None:
        self.assertTrue(MaintenanceModel.__table__.c.operating_hours.nullable)
        self.assertTrue(MaintenanceModel.__table__.c.next_service_date.nullable)
        self.assertTrue(MaintenanceModel.__table__.c.service_personnel.nullable)
        self.assertEqual(
            next(iter(BreakdownReportModel.__table__.c.equipment_id.foreign_keys)).target_fullname,
            "equipment.id",
        )
        migration_path = (
            Path(__file__).resolve().parents[1]
            / "migrations"
            / "011_add_admin_maintenance_management.sql"
        )
        migration = migration_path.read_text(encoding="utf-8")
        self.assertIn("ADD COLUMN IF NOT EXISTS operating_hours", migration)
        self.assertIn("ADD COLUMN IF NOT EXISTS service_personnel", migration)
        self.assertIn("CREATE TABLE IF NOT EXISTS equipment_breakdown_reports", migration)

    def test_admin_dashboard_uses_scheduled_maintenance_due_window(self) -> None:
        customer, _ = self.create_customer_access("maintenance-dashboard@example.com")
        admin_token = self.create_admin()
        equipment = self.create_test_equipment(
            admin_token, customer["id"], "Maintenance Dashboard Excavator"
        )
        reference_time = datetime(2026, 12, 8, 12, tzinfo=timezone.utc)

        class FixedDashboardDateTime(datetime):
            @classmethod
            def now(cls, tz=None):
                if tz is None:
                    return reference_time.replace(tzinfo=None)
                return reference_time.astimezone(tz)

        today = reference_time.date()
        with self.session_factory() as session:
            session.add_all(
                [
                    MaintenanceModel(
                        equipment_id=equipment["id"],
                        maintenance_type="Preventive",
                        description="Overdue service",
                        maintenance_date=today - timedelta(days=1),
                        cost=Decimal("100.00"),
                        maintenance_status="scheduled",
                    ),
                    MaintenanceModel(
                        equipment_id=equipment["id"],
                        maintenance_type="Preventive",
                        description="Upcoming service",
                        maintenance_date=today + timedelta(days=7),
                        cost=Decimal("100.00"),
                        maintenance_status="Scheduled",
                    ),
                    MaintenanceModel(
                        equipment_id=equipment["id"],
                        maintenance_type="Preventive",
                        description="Completed service",
                        maintenance_date=today,
                        cost=Decimal("100.00"),
                        maintenance_status="completed",
                    ),
                    MaintenanceModel(
                        equipment_id=equipment["id"],
                        maintenance_type="Preventive",
                        description="Outside due window",
                        maintenance_date=today + timedelta(days=8),
                        cost=Decimal("100.00"),
                        maintenance_status="scheduled",
                    ),
                ]
            )
            session.commit()

        with patch("app.admin_dashboard.datetime", FixedDashboardDateTime):
            status_code, dashboard = self.client.request(
                "GET", "/admin/dashboard", token=admin_token
            )
        self.assertEqual(status_code, 200, dashboard)
        self.assertEqual(
            [alert["description"] for alert in dashboard["maintenance_alerts"]],
            ["Overdue service", "Upcoming service"],
        )
        self.assertEqual(
            [alert["urgency"] for alert in dashboard["maintenance_alerts"]],
            ["overdue", "due_soon"],
        )

    def test_admin_customer_directory_lists_only_safe_customer_fields(self) -> None:
        first_customer, _ = self.create_customer_access(
            "directory-first@example.com"
        )
        second_customer, _ = self.create_customer_access(
            "directory-second@example.com"
        )
        admin_token = self.create_admin()
        with self.session_factory() as session:
            first = session.get(UserModel, first_customer["id"])
            first.company_name = "North Works"
            first.delivery_address = "Private delivery address"
            second = session.get(UserModel, second_customer["id"])
            second.is_active = False
            session.commit()

        status_code, customers = self.client.request(
            "GET", "/admin/customers", token=admin_token
        )
        self.assertEqual(status_code, 200, customers)
        self.assertEqual([item["id"] for item in customers], [
            second_customer["id"],
            first_customer["id"],
        ])
        self.assertEqual(customers[0]["is_active"], False)
        self.assertEqual(customers[1]["company_name"], "North Works")
        self.assertEqual(
            set(customers[0]),
            {
                "id",
                "full_name",
                "email",
                "phone",
                "company_name",
                "created_at",
                "is_active",
            },
        )
        admin_status, admin = self.client.request(
            "GET", "/auth/me", token=admin_token
        )
        self.assertEqual(admin_status, 200, admin)
        self.assertTrue(all(item["id"] != admin["id"] for item in customers))
        self.assertTrue(all("delivery_address" not in item for item in customers))
        self.assertTrue(all("hashed_password" not in item for item in customers))
        self.assertTrue(all("role" not in item for item in customers))

    def test_admin_customer_directory_denies_unauthenticated_and_customer_access(self) -> None:
        unauthenticated_status, _ = self.client.request("GET", "/admin/customers")
        self.assertEqual(unauthenticated_status, 401)

        _, customer_token = self.create_customer_access(
            "directory-denied@example.com"
        )
        admin_token = self.create_admin()
        customer_status, _ = self.client.request(
            "GET", "/admin/customers", token=customer_token
        )
        self.assertEqual(customer_status, 403)
        admin_status, _ = self.client.request(
            "GET", "/admin/customers", token=admin_token
        )
        self.assertEqual(admin_status, 200)

    def test_admin_customer_directory_returns_empty_list_without_customers(self) -> None:
        admin_token = self.create_admin()
        status_code, customers = self.client.request(
            "GET", "/admin/customers", token=admin_token
        )
        self.assertEqual(status_code, 200, customers)
        self.assertEqual(customers, [])

    def test_booking_response_includes_related_equipment_image_url(self) -> None:
        admin_token = self.create_admin()
        customer, customer_token = self.create_customer_access(
            "booking-image@example.com"
        )
        image_url = "/equipment/mobile-crane.jpg"
        equipment_status, equipment = self.client.request(
            "POST",
            "/equipment",
            {
                "owner_id": customer["id"],
                "name": "Mobile Crane",
                "category": "Cranes",
                "daily_rate": 3500,
                "image_url": image_url,
            },
            token=admin_token,
        )
        self.assertEqual(equipment_status, 201, equipment)

        booking, _ = self.create_booking_for_test(
            customer_token, equipment["id"], 5
        )
        self.assertEqual(booking["image_url"], image_url)

        list_status, bookings = self.client.request(
            "GET", "/bookings", token=customer_token
        )
        self.assertEqual(list_status, 200)
        self.assertEqual(bookings[0]["image_url"], image_url)

    def test_booking_status_notifications_are_unique_and_customer_scoped(self) -> None:
        customer_email = "notification-customer@example.com"
        customer_status, customer = self.register(customer_email, "customer")
        self.assertEqual(customer_status, 201, customer)
        customer_login_status, customer_login = self.login(customer_email)
        self.assertEqual(customer_login_status, 200)
        customer_token = customer_login["access_token"]

        other_email = "other-notification-customer@example.com"
        other_status, _ = self.register(other_email, "customer")
        self.assertEqual(other_status, 201)
        other_login_status, other_login = self.login(other_email)
        self.assertEqual(other_login_status, 200)
        other_token = other_login["access_token"]
        admin_token = self.create_admin()

        equipment_status, equipment = self.client.request(
            "POST",
            "/equipment",
            {
                "owner_id": customer["id"],
                "name": "Notification Test Excavator",
                "category": "Excavator",
                "daily_rate": 125,
            },
            token=admin_token,
        )
        self.assertEqual(equipment_status, 201, equipment)

        bookings = []
        for offset in (5, 10, 15):
            start_date = date.today() + timedelta(days=offset)
            end_date = start_date + timedelta(days=3)
            booking_status, booking = self.client.request(
                "POST",
                "/bookings",
                {
                    "equipment_id": equipment["id"],
                    "start_date": start_date.isoformat(),
                    "end_date": end_date.isoformat(),
                },
                token=customer_token,
            )
            self.assertEqual(booking_status, 201, booking)
            bookings.append(booking)

        def update_status(booking: dict[str, Any], new_status: str):
            return self.client.request(
                "PATCH",
                f"/bookings/{booking['id']}",
                {"booking_status": new_status},
                token=admin_token,
            )

        for booking, transitions in zip(
            bookings,
            (
                ("approved", "approved"),
                ("rejected", "rejected"),
                ("approved",),
            ),
            strict=True,
        ):
            for new_status in transitions:
                status_code, _ = update_status(booking, new_status)
                self.assertEqual(status_code, 200)

        list_status, notifications = self.client.request(
            "GET", "/notifications", token=customer_token
        )
        unauthorized_list_status, _ = self.client.request(
            "GET", "/notifications"
        )
        self.assertEqual(unauthorized_list_status, 401)
        self.assertEqual(list_status, 200)
        self.assertEqual(len(notifications), 3)
        self.assertEqual(
            sorted(item["booking_status"] for item in notifications),
            ["approved", "approved", "rejected"],
        )
        self.assertTrue(all(not item["is_read"] for item in notifications))
        self.assertTrue(all(item["title"] and item["message"] for item in notifications))

        other_list_status, other_notifications = self.client.request(
            "GET", "/notifications", token=other_token
        )
        self.assertEqual(other_list_status, 200)
        self.assertEqual(other_notifications, [])
        forbidden_admin_status, _ = self.client.request(
            "GET", "/notifications", token=admin_token
        )
        self.assertEqual(forbidden_admin_status, 403)

        notification_id = notifications[0]["id"]
        other_read_status, _ = self.client.request(
            "PATCH",
            f"/notifications/{notification_id}/read",
            token=other_token,
        )
        self.assertEqual(other_read_status, 404)
        forbidden_admin_read_status, _ = self.client.request(
            "PATCH",
            f"/notifications/{notification_id}/read",
            token=admin_token,
        )
        self.assertEqual(forbidden_admin_read_status, 403)

        read_status, read_notification = self.client.request(
            "PATCH",
            f"/notifications/{notification_id}/read",
            token=customer_token,
        )
        self.assertEqual(read_status, 200)
        self.assertTrue(read_notification["is_read"])
        repeated_read_status, repeated_read = self.client.request(
            "PATCH",
            f"/notifications/{notification_id}/read",
            token=customer_token,
        )
        self.assertEqual(repeated_read_status, 200)
        self.assertTrue(repeated_read["is_read"])

        refreshed_status, refreshed_notifications = self.client.request(
            "GET", "/notifications", token=customer_token
        )
        self.assertEqual(refreshed_status, 200)
        refreshed_notification = next(
            item for item in refreshed_notifications if item["id"] == notification_id
        )
        self.assertTrue(refreshed_notification["is_read"])

    def test_customer_can_cancel_pending_booking_only_for_self_and_release_its_dates(self) -> None:
        admin_token = self.create_admin()
        customer, customer_token = self.create_customer_access(
            "pending-cancellation@example.com"
        )
        other_customer, other_token = self.create_customer_access(
            "other-cancellation@example.com"
        )
        equipment = self.create_test_equipment(
            admin_token, customer["id"], "Pending Cancellation Excavator"
        )
        booking, booking_payload = self.create_booking_for_test(
            customer_token, equipment["id"], 7
        )

        other_cancel_status, _ = self.client.request(
            "POST",
            f"/bookings/{booking['id']}/cancel",
            token=other_token,
        )
        self.assertEqual(other_cancel_status, 404)
        admin_cancel_status, _ = self.client.request(
            "POST",
            f"/bookings/{booking['id']}/cancel",
            token=admin_token,
        )
        self.assertEqual(admin_cancel_status, 403)

        cancel_status, cancelled_booking = self.client.request(
            "POST",
            f"/bookings/{booking['id']}/cancel",
            token=customer_token,
        )
        self.assertEqual(cancel_status, 200, cancelled_booking)
        self.assertEqual(cancelled_booking["booking_status"], "cancelled")
        repeated_status, _ = self.client.request(
            "POST",
            f"/bookings/{booking['id']}/cancel",
            token=customer_token,
        )
        self.assertEqual(repeated_status, 409)

        equipment_status, stored_equipment = self.client.request(
            "GET", f"/equipment/{equipment['id']}", token=admin_token
        )
        self.assertEqual(equipment_status, 200)
        self.assertEqual(stored_equipment["id"], equipment["id"])

        replacement_status, replacement = self.client.request(
            "POST", "/bookings", booking_payload, token=other_token
        )
        self.assertEqual(replacement_status, 201, replacement)
        admin_notifications_status, admin_notifications = self.client.request(
            "GET", "/admin/notifications", token=admin_token
        )
        if admin_notifications_status == 200:
            created_notifications = [
                item for item in admin_notifications
                if item['event_type'] == 'booking_created'
            ]
            self.assertTrue(created_notifications)
            self.assertEqual(
                len(created_notifications),
                len({item['booking_id'] for item in created_notifications}),
            )
            admin_notifications = [
                item for item in admin_notifications
                if item['event_type'] != 'booking_created'
            ]
        self.assertEqual(admin_notifications_status, 200)
        self.assertEqual(admin_notifications, [])

    def test_approved_cancellation_admin_decisions_notify_both_roles(self) -> None:
        admin_token = self.create_admin()
        customer, customer_token = self.create_customer_access(
            "approved-cancellation@example.com"
        )
        other_customer, other_token = self.create_customer_access(
            "other-approved-cancellation@example.com"
        )
        equipment = self.create_test_equipment(
            admin_token, customer["id"], "Approved Cancellation Excavator"
        )
        booking, booking_payload = self.create_booking_for_test(
            customer_token, equipment["id"], 8
        )
        approved_status, _ = self.client.request(
            "PATCH",
            f"/bookings/{booking['id']}",
            {"booking_status": "approved"},
            token=admin_token,
        )
        self.assertEqual(approved_status, 200)

        request_status, requested_booking = self.client.request(
            "POST",
            f"/bookings/{booking['id']}/cancel",
            token=customer_token,
        )
        self.assertEqual(request_status, 200, requested_booking)
        self.assertEqual(requested_booking["booking_status"], "cancellation_requested")
        duplicate_request_status, _ = self.client.request(
            "POST",
            f"/bookings/{booking['id']}/cancel",
            token=customer_token,
        )
        self.assertEqual(duplicate_request_status, 409)

        held_slot_status, _ = self.client.request(
            "POST", "/bookings", booking_payload, token=other_token
        )
        self.assertEqual(held_slot_status, 409)

        with self.session_factory() as session:
            session.add(
                BookingModel(
                    customer_id=other_customer["id"],
                    equipment_id=equipment["id"],
                    start_date=date.fromisoformat(booking_payload["start_date"]),
                    end_date=date.fromisoformat(booking_payload["end_date"]),
                    total_amount=Decimal("375.00"),
                    booking_status="active",
                )
            )
            session.commit()

        approve_cancellation_status, cancelled_booking = self.client.request(
            "PATCH",
            f"/bookings/{booking['id']}",
            {"booking_status": "cancelled"},
            token=admin_token,
        )
        self.assertEqual(approve_cancellation_status, 200, cancelled_booking)
        self.assertEqual(cancelled_booking["booking_status"], "cancelled")
        still_held_status, _ = self.client.request(
            "POST", "/bookings", booking_payload, token=other_token
        )
        self.assertEqual(still_held_status, 409)

        admin_list_status, admin_notifications = self.client.request(
            "GET", "/admin/notifications", token=admin_token
        )
        if admin_list_status == 200:
            created_notifications = [
                item for item in admin_notifications
                if item['event_type'] == 'booking_created'
            ]
            self.assertTrue(created_notifications)
            self.assertEqual(
                len(created_notifications),
                len({item['booking_id'] for item in created_notifications}),
            )
            admin_notifications = [
                item for item in admin_notifications
                if item['event_type'] != 'booking_created'
            ]
        self.assertEqual(admin_list_status, 200)
        self.assertEqual(len(admin_notifications), 1)
        self.assertEqual(admin_notifications[0]["event_type"], "cancellation_requested")
        unauthorized_admin_list_status, _ = self.client.request(
            "GET", "/admin/notifications", token=customer_token
        )
        if unauthorized_admin_list_status == 200:
            created_notifications = [
                item for item in _
                if item['event_type'] == 'booking_created'
            ]
            self.assertTrue(created_notifications)
            self.assertEqual(
                len(created_notifications),
                len({item['booking_id'] for item in created_notifications}),
            )
            _ = [
                item for item in _
                if item['event_type'] != 'booking_created'
            ]
        self.assertEqual(unauthorized_admin_list_status, 403)
        admin_read_status, read_admin_notification = self.client.request(
            "PATCH",
            f"/admin/notifications/{admin_notifications[0]['id']}/read",
            token=admin_token,
        )
        self.assertEqual(admin_read_status, 200)
        self.assertTrue(read_admin_notification["is_read"])
        customer_notifications_status, customer_notifications = self.client.request(
            "GET", "/notifications", token=customer_token
        )
        self.assertEqual(customer_notifications_status, 200)
        self.assertEqual(
            sorted(item["booking_status"] for item in customer_notifications),
            ["approved", "cancellation_approved"],
        )

        second_booking, _ = self.create_booking_for_test(
            customer_token, equipment["id"], 20
        )
        second_approval_status, _ = self.client.request(
            "PATCH",
            f"/bookings/{second_booking['id']}",
            {"booking_status": "approved"},
            token=admin_token,
        )
        self.assertEqual(second_approval_status, 200)
        second_request_status, _ = self.client.request(
            "POST",
            f"/bookings/{second_booking['id']}/cancel",
            token=customer_token,
        )
        self.assertEqual(second_request_status, 200)
        reject_cancellation_status, rejected_cancellation = self.client.request(
            "PATCH",
            f"/bookings/{second_booking['id']}",
            {"booking_status": "approved"},
            token=admin_token,
        )
        self.assertEqual(reject_cancellation_status, 200, rejected_cancellation)
        self.assertEqual(rejected_cancellation["booking_status"], "approved")
        refreshed_customer_status, refreshed_customer_notifications = self.client.request(
            "GET", "/notifications", token=customer_token
        )
        self.assertEqual(refreshed_customer_status, 200)
        self.assertIn(
            "cancellation_rejected",
            [item["booking_status"] for item in refreshed_customer_notifications],
        )
        repeated_request_status, repeated_request = self.client.request(
            "POST",
            f"/bookings/{second_booking['id']}/cancel",
            token=customer_token,
        )
        self.assertEqual(repeated_request_status, 200, repeated_request)
        final_cancel_status, final_cancel = self.client.request(
            "PATCH",
            f"/bookings/{second_booking['id']}",
            {"booking_status": "cancelled"},
            token=admin_token,
        )
        self.assertEqual(final_cancel_status, 200, final_cancel)
        released_slot_status, replacement_booking = self.client.request(
            "POST",
            "/bookings",
            {
                "equipment_id": equipment["id"],
                "start_date": second_booking["start_date"],
                "end_date": second_booking["end_date"],
            },
            token=other_token,
        )
        self.assertEqual(released_slot_status, 201, replacement_booking)

    def test_completed_and_rejected_bookings_cannot_be_cancelled(self) -> None:
        admin_token = self.create_admin()
        customer, customer_token = self.create_customer_access(
            "closed-cancellation@example.com"
        )
        equipment = self.create_test_equipment(
            admin_token, customer["id"], "Closed Cancellation Excavator"
        )
        rejected_booking, _ = self.create_booking_for_test(
            customer_token, equipment["id"], 7
        )
        completed_booking, _ = self.create_booking_for_test(
            customer_token, equipment["id"], 14
        )
        active_booking, _ = self.create_booking_for_test(
            customer_token, equipment["id"], 21
        )

        for booking, transitions in (
            (rejected_booking, ("rejected",)),
        ):
            for next_status in transitions:
                status_code, _ = self.client.request(
                    "PATCH",
                    f"/bookings/{booking['id']}",
                    {"booking_status": next_status},
                    token=admin_token,
                )
                self.assertEqual(status_code, 200)

        with self.session_factory() as session:
            session.get(BookingModel, completed_booking["id"]).booking_status = "completed"
            session.get(BookingModel, active_booking["id"]).booking_status = "active"
            session.commit()

        for booking in (completed_booking, active_booking):
            cancel_status, unchanged_booking = self.client.request(
                "POST",
                f"/bookings/{booking['id']}/cancel",
                token=customer_token,
            )
            self.assertEqual(cancel_status, 409)
            self.assertEqual(unchanged_booking["detail"], "Only pending or approved bookings can be cancelled or have cancellation requested.")

    def create_payment_booking(
        self,
        email: str,
        admin_token: str,
        confirmed: bool = False,
    ) -> tuple[str, dict[str, Any]]:
        registration_status, customer = self.register(email, "customer")
        self.assertEqual(registration_status, 201, customer)
        login_status, customer_login = self.login(email)
        self.assertEqual(login_status, 200, customer_login)

        equipment_status, equipment = self.client.request(
            "POST",
            "/equipment",
            {
                "owner_id": customer["id"],
                "name": f"Payment Test Equipment {customer['id']}",
                "category": "Excavator",
                "daily_rate": 125,
            },
            token=admin_token,
        )
        self.assertEqual(equipment_status, 201, equipment)
        start_date = date.today() + timedelta(days=8)
        booking_status, booking = self.client.request(
            "POST",
            "/bookings",
            {
                "equipment_id": equipment["id"],
                "delivery_address": "Test job site",
                "start_date": start_date.isoformat(),
                "end_date": (start_date + timedelta(days=3)).isoformat(),
            },
            token=customer_login["access_token"],
        )
        self.assertEqual(booking_status, 201, booking)
        customer_token = customer_login["access_token"]

        if confirmed:
            approval_status, approved = self.client.request(
                "PATCH",
                f"/bookings/{booking['id']}",
                {"booking_status": "approved"},
                token=admin_token,
            )
            self.assertEqual(approval_status, 200, approved)

            confirmation_status, booking = self.client.request(
                "POST",
                f"/bookings/{booking['id']}/confirm",
                token=customer_token,
            )
            self.assertEqual(confirmation_status, 200, booking)

        return customer_token, booking

    def create_payment_record(
        self,
        admin_token: str,
        booking_id: int,
        amount: str,
        idempotency_key: str,
    ) -> dict[str, Any]:
        response_status, payment = self.client.request(
            "POST",
            "/payments",
            {
                "booking_id": booking_id,
                "amount": amount,
                "payment_method": "Bank Transfer",
                "idempotency_key": idempotency_key,
            },
            token=admin_token,
        )
        self.assertEqual(response_status, 201, payment)
        return payment

    def test_customer_support_requests_are_persistent_and_customer_scoped(self) -> None:
        customer, customer_token = self.create_customer_access(
            "support-customer@example.com"
        )
        _, other_token = self.create_customer_access("other-support@example.com")
        admin_token = self.create_admin()

        payload = {
            "subject": "  Help with a booking  ",
            "category": "Booking or cancellation",
            "message": "  I need help reviewing my booking dates.  ",
        }
        create_status, created = self.client.request(
            "POST", "/support/requests", payload, token=customer_token
        )
        self.assertEqual(create_status, 201, created)
        self.assertEqual(created["subject"], "Help with a booking")
        self.assertEqual(created["message"], "I need help reviewing my booking dates.")
        self.assertTrue(created["request_number"].startswith("SR-"))
        self.assertEqual(created["status"], "Open")
        self.assertIsNone(created["admin_response"])

        list_status, customer_requests = self.client.request(
            "GET", "/support/requests", token=customer_token
        )
        self.assertEqual(list_status, 200, customer_requests)
        self.assertEqual(len(customer_requests), 1)
        self.assertEqual(customer_requests[0]["request_number"], created["request_number"])

        other_list_status, other_requests = self.client.request(
            "GET", "/support/requests", token=other_token
        )
        self.assertEqual(other_list_status, 200, other_requests)
        self.assertEqual(other_requests, [])
        own_read_status, own_request = self.client.request(
            "GET",
            f"/support/requests/{created['id']}",
            token=customer_token,
        )
        self.assertEqual(own_read_status, 200, own_request)
        other_read_status, _ = self.client.request(
            "GET",
            f"/support/requests/{created['id']}",
            token=other_token,
        )
        self.assertEqual(other_read_status, 404)

        admin_status, _ = self.client.request(
            "GET", "/support/requests", token=admin_token
        )
        self.assertEqual(admin_status, 403)

        with self.session_factory() as session:
            stored = session.query(SupportRequestModel).one()
            self.assertEqual(stored.customer_id, customer["id"])
            stored.admin_response = "Please review your booking page."
            stored.status = "In Progress"
            session.commit()

        refreshed_status, refreshed = self.client.request(
            "GET",
            f"/support/requests/{created['id']}",
            token=customer_token,
        )
        self.assertEqual(refreshed_status, 200, refreshed)
        self.assertEqual(refreshed["status"], "In Progress")
        self.assertEqual(refreshed["admin_response"], "Please review your booking page.")

    def test_support_requests_reject_unauthenticated_and_invalid_customer_input(self) -> None:
        _, customer_token = self.create_customer_access("invalid-support@example.com")

        unauthenticated_create, _ = self.client.request(
            "POST",
            "/support/requests",
            {
                "subject": "Need help",
                "category": "Other question",
                "message": "Please contact me.",
            },
        )
        unauthenticated_list, _ = self.client.request(
            "GET", "/support/requests"
        )
        unauthenticated_read, _ = self.client.request(
            "GET", "/support/requests/1"
        )
        self.assertEqual(unauthenticated_create, 401)
        self.assertEqual(unauthenticated_list, 401)
        self.assertEqual(unauthenticated_read, 401)

        invalid_payloads = [
            {"subject": "   ", "category": "Other question", "message": "A message"},
            {"subject": "A subject", "category": "Unknown category", "message": "A message"},
            {"subject": "A subject", "category": "Other question", "message": "   "},
            {"subject": "A subject", "category": "Other question", "message": "A message", "status": "Closed"},
            {"subject": "A subject", "category": "Other question", "message": "A message", "admin_response": "Forged"},
            {"subject": "A subject", "category": "Other question", "message": "A message", "customer_id": 999},
            {"category": "Other question", "message": "A message"},
            {"subject": "A subject", "category": "Other question", "message": "x" * 1001},
        ]
        for invalid_payload in invalid_payloads:
            response_status, _ = self.client.request(
                "POST",
                "/support/requests",
                invalid_payload,
                token=customer_token,
            )
            self.assertEqual(response_status, 422, invalid_payload)

        list_status, requests = self.client.request(
            "GET", "/support/requests", token=customer_token
        )
        self.assertEqual(list_status, 200)
        self.assertEqual(requests, [])

    def test_admin_can_list_filter_read_and_update_support_requests(self) -> None:
        customer, customer_token = self.create_customer_access(
            "admin-support-customer@example.com"
        )
        _, second_customer_token = self.create_customer_access(
            "second-admin-support-customer@example.com"
        )
        admin_token = self.create_admin()
        create_status, created = self.client.request(
            "POST",
            "/support/requests",
            {
                "subject": "Invoice question",
                "category": "Payment or invoice",
                "message": "Please explain this invoice.",
            },
            token=customer_token,
        )
        self.assertEqual(create_status, 201, created)
        second_status, second_request = self.client.request(
            "POST",
            "/support/requests",
            {
                "subject": "Equipment issue",
                "category": "Equipment problem",
                "message": "The machine needs inspection.",
            },
            token=second_customer_token,
        )
        self.assertEqual(second_status, 201, second_request)

        unauthenticated_list, _ = self.client.request("GET", "/admin/support/requests")
        customer_list, _ = self.client.request(
            "GET", "/admin/support/requests", token=customer_token
        )
        self.assertEqual(unauthenticated_list, 401)
        self.assertEqual(customer_list, 403)

        list_status, requests = self.client.request(
            "GET", "/admin/support/requests", token=admin_token
        )
        self.assertEqual(list_status, 200, requests)
        self.assertEqual(len(requests), 2)
        self.assertEqual(requests[0]["request_number"], second_request["request_number"])
        self.assertEqual(requests[1]["customer_id"], customer["id"])
        self.assertEqual(requests[1]["customer_name"], "MECHVO Test User")
        self.assertEqual(requests[1]["customer_email"], "admin-support-customer@example.com")
        self.assertNotIn("hashed_password", requests[1])

        filtered_status, filtered = self.client.request(
            "GET",
            "/admin/support/requests?status=Open&category=Payment%20or%20invoice",
            token=admin_token,
        )
        self.assertEqual(filtered_status, 200, filtered)
        self.assertEqual([item["id"] for item in filtered], [created["id"]])
        invalid_filter_status, _ = self.client.request(
            "GET", "/admin/support/requests?status=Unknown", token=admin_token
        )
        self.assertEqual(invalid_filter_status, 422)

        detail_status, detail = self.client.request(
            "GET",
            f"/admin/support/requests/{created['id']}",
            token=admin_token,
        )
        self.assertEqual(detail_status, 200, detail)
        self.assertEqual(detail["customer_email"], "admin-support-customer@example.com")
        missing_status, _ = self.client.request(
            "GET", "/admin/support/requests/9999", token=admin_token
        )
        self.assertEqual(missing_status, 404)

        original_created_at = detail["created_at"]
        update_status, updated = self.client.request(
            "PATCH",
            f"/admin/support/requests/{created['id']}",
            {
                "status": "In Progress",
                "admin_response": "We are reviewing your invoice question.",
            },
            token=admin_token,
        )
        self.assertEqual(update_status, 200, updated)
        self.assertEqual(updated["status"], "In Progress")
        self.assertEqual(updated["admin_response"], "We are reviewing your invoice question.")
        self.assertEqual(updated["created_at"], original_created_at)
        self.assertGreaterEqual(updated["updated_at"], original_created_at)

        customer_view_status, customer_view = self.client.request(
            "GET",
            f"/support/requests/{created['id']}",
            token=customer_token,
        )
        self.assertEqual(customer_view_status, 200, customer_view)
        self.assertEqual(customer_view["status"], "In Progress")
        self.assertEqual(
            customer_view["admin_response"],
            "We are reviewing your invoice question.",
        )

        unauthenticated_update, _ = self.client.request(
            "PATCH",
            f"/admin/support/requests/{created['id']}",
            {"status": "Closed"},
        )
        customer_update, _ = self.client.request(
            "PATCH",
            f"/admin/support/requests/{created['id']}",
            {"status": "Closed"},
            token=customer_token,
        )
        self.assertEqual(unauthenticated_update, 401)
        self.assertEqual(customer_update, 403)

        for invalid_update in (
            {"status": "Unknown"},
            {"status": None},
            {"customer_id": 999},
            {"request_number": "SR-CHANGED"},
            {"created_at": "2026-01-01T00:00:00Z"},
            {"status": "Closed", "admin_response": "x" * 4001},
            {},
        ):
            invalid_status, _ = self.client.request(
                "PATCH",
                f"/admin/support/requests/{created['id']}",
                invalid_update,
                token=admin_token,
            )
            self.assertEqual(invalid_status, 422, invalid_update)

        update_missing_status, _ = self.client.request(
            "PATCH",
            "/admin/support/requests/9999",
            {"status": "Closed"},
            token=admin_token,
        )
        self.assertEqual(update_missing_status, 404)

    def update_payment_record(
        self,
        admin_token: str,
        payment_id: int,
        payment_status: str,
    ) -> tuple[int, dict[str, Any] | None]:
        return self.client.request(
            "PATCH",
            f"/payments/{payment_id}",
            {
                "payment_status": payment_status,
                "transaction_reference": f"verified-{payment_id}",
            },
            token=admin_token,
        )

    def upload_document(
        self,
        path: str,
        token: str | None,
        booking_id: int,
        document_type: str = "identity",
        filename: str = "test-document.pdf",
        content_type: str = "application/pdf",
        file_content: bytes = b"%PDF-1.7\nFictional test document\n%%EOF\n",
    ) -> tuple[int, Any]:
        return self.client.request_multipart(
            "POST",
            path,
            {"booking_id": str(booking_id), "document_type": document_type},
            filename,
            content_type,
            file_content,
            token,
        )

    def test_document_storage_path_must_be_private_and_absolute(self) -> None:
        original_storage_dir = documents.DOCUMENT_STORAGE_DIR
        try:
            documents.DOCUMENT_STORAGE_DIR = documents.DEFAULT_DOCUMENT_STORAGE_DIR
            self.assertEqual(
                documents._storage_root(),
                documents.DEFAULT_DOCUMENT_STORAGE_DIR.resolve(),
            )

            for unsafe_path in (
                documents.PROJECT_ROOT / "uploads",
                documents.PROJECT_ROOT / "frontend" / "public" / "documents",
                Path("relative-private-documents"),
            ):
                with self.subTest(path=str(unsafe_path)):
                    documents.DOCUMENT_STORAGE_DIR = unsafe_path
                    with self.assertRaises(RuntimeError):
                        documents._storage_root()

            safe_external_path = documents.PROJECT_ROOT.parent / "mechvo-private-document-storage-test"
            documents.DOCUMENT_STORAGE_DIR = safe_external_path
            self.assertEqual(
                documents._storage_root(),
                safe_external_path.resolve(),
            )
        finally:
            documents.DOCUMENT_STORAGE_DIR = original_storage_dir

    def test_equipment_documents_are_admin_managed_and_customer_access_is_server_filtered(self) -> None:
        admin_token = self.create_admin()
        customer, customer_token = self.create_customer_access(
            "equipment-document-customer@example.com"
        )
        equipment = self.create_test_equipment(admin_token, customer["id"], "Demo hydraulic excavator")
        with self.session_factory() as session:
            entry = EquipmentCatalogueModel(
                name="Demo hydraulic excavator",
                category="Excavator",
                equipment_size="Large",
                description="Demo listing",
                is_active=True,
            )
            listing = RentalListingModel(
                catalogue_entry=entry,
                daily_rate=Decimal("125.00"),
                is_active=True,
            )
            session.add(listing)
            session.flush()
            session.add(RentalListingEquipmentModel(
                equipment_id=equipment["id"], rental_listing_id=listing.id
            ))
            session.commit()
            listing_id = listing.id

        second_equipment = self.create_test_equipment(
            admin_token, customer["id"], "Second demo hydraulic excavator"
        )
        with self.session_factory() as session:
            session.add(RentalListingEquipmentModel(
                equipment_id=second_equipment["id"], rental_listing_id=listing_id
            ))
            session.commit()

        def upload(
            document_type: str,
            visibility: str,
            filename: str,
            equipment_id: int = equipment["id"],
        ) -> tuple[int, Any]:
            return self.client.request_multipart(
                "POST",
                f"/equipment-documents/admin/{equipment_id}",
                {"document_type": document_type, "customer_visibility": visibility},
                filename,
                "application/pdf",
                b"%PDF-1.7\nSAMPLE equipment document\n%%EOF\n",
                admin_token,
            )

        private_status, private_doc = upload(
            "insurance_certificate", "private", "private-insurance.pdf"
        )
        approved_status, approved_doc = upload(
            "safety_inspection_certificate", "customer_approved", "approved-safety.pdf"
        )
        second_approved_status, second_approved_doc = upload(
            "insurance_certificate",
            "customer_approved",
            "second-unit-insurance.pdf",
            second_equipment["id"],
        )
        self.assertEqual(private_status, 201, private_doc)
        self.assertEqual(approved_status, 201, approved_doc)
        self.assertEqual(second_approved_status, 201, second_approved_doc)
        self.assertNotIn("storage_filename", approved_doc)

        invoice_status, invoice = upload(
            "purchase_invoice", "customer_approved", "private-invoice.pdf"
        )
        self.assertEqual(invoice_status, 422, invoice)
        ownership_status, ownership = upload(
            "ownership_document", "customer_approved", "private-ownership.pdf"
        )
        self.assertEqual(ownership_status, 422, ownership)

        admin_list_status, admin_items = self.client.request(
            "GET", f"/equipment-documents/admin/{equipment['id']}", token=admin_token
        )
        self.assertEqual(admin_list_status, 200)
        self.assertEqual(len(admin_items), 2)
        self.assertEqual({item["customer_visibility"] for item in admin_items}, {"private", "customer_approved"})

        customer_list_status, customer_items = self.client.request(
            "GET", f"/equipment-documents/listings/{listing_id}", token=customer_token
        )
        self.assertEqual(customer_list_status, 200, customer_items)
        self.assertEqual(
            {item["id"] for item in customer_items},
            {approved_doc["id"], second_approved_doc["id"]},
        )
        self.assertEqual(
            {item["id"]: item["equipment_id"] for item in customer_items},
            {approved_doc["id"]: equipment["id"], second_approved_doc["id"]: second_equipment["id"]},
        )
        self.assertNotIn(private_doc["id"], {item["id"] for item in customer_items})
        self.assertNotIn("uploader_name", customer_items[0])
        for path in (
            f"/equipment-documents/customer/documents/{private_doc['id']}/preview",
            f"/equipment-documents/customer/documents/{private_doc['id']}/download",
        ):
            denied_status, _ = self.client.request("GET", path, token=customer_token)
            self.assertEqual(denied_status, 404, path)

        approved_preview_status, preview_body = self.client.request(
            "GET",
            f"/equipment-documents/customer/documents/{approved_doc['id']}/preview",
            token=customer_token,
        )
        approved_download_status, download_body = self.client.request(
            "GET",
            f"/equipment-documents/customer/documents/{approved_doc['id']}/download",
            token=customer_token,
        )
        self.assertEqual(approved_preview_status, 200)
        self.assertEqual(approved_download_status, 200)
        self.assertEqual(preview_body, download_body)

        admin_download_status, _ = self.client.request(
            "GET",
            f"/equipment-documents/admin/documents/{private_doc['id']}/download",
            token=admin_token,
        )
        self.assertEqual(admin_download_status, 200)
        customer_admin_status, _ = self.client.request(
            "GET", f"/equipment-documents/admin/{equipment['id']}", token=customer_token
        )
        self.assertEqual(customer_admin_status, 403)

        update_status, updated = self.client.request(
            "PATCH",
            f"/equipment-documents/admin/documents/{private_doc['id']}",
            {"customer_visibility": "customer_approved"},
            token=admin_token,
        )
        self.assertEqual(update_status, 200, updated)
        self.assertEqual(updated["customer_visibility"], "customer_approved")
        delete_status, _ = self.client.request(
            "DELETE",
            f"/equipment-documents/admin/documents/{private_doc['id']}",
            token=admin_token,
        )
        self.assertEqual(delete_status, 204)

    def test_equipment_document_download_requires_authentication_and_private_type_rules(self) -> None:
        admin_token = self.create_admin()
        customer, customer_token = self.create_customer_access(
            "equipment-document-private-customer@example.com"
        )
        equipment = self.create_test_equipment(admin_token, customer["id"], "Restricted document excavator")
        response_status, private_invoice = self.client.request_multipart(
            "POST",
            f"/equipment-documents/admin/{equipment['id']}",
            {"document_type": "purchase_invoice", "customer_visibility": "private"},
            "invoice.pdf",
            "application/pdf",
            b"%PDF-1.7\nSAMPLE invoice\n%%EOF\n",
            admin_token,
        )
        self.assertEqual(response_status, 201, private_invoice)
        unauthenticated_status, _ = self.client.request(
            "GET", f"/equipment-documents/admin/documents/{private_invoice['id']}/download"
        )
        self.assertEqual(unauthenticated_status, 401)
        customer_file_status, _ = self.client.request(
            "GET",
            f"/equipment-documents/customer/documents/{private_invoice['id']}/download",
            token=customer_token,
        )
        self.assertEqual(customer_file_status, 404)
        approval_status, _ = self.client.request(
            "PATCH",
            f"/equipment-documents/admin/documents/{private_invoice['id']}",
            {"customer_visibility": "customer_approved"},
            token=admin_token,
        )
        self.assertEqual(approval_status, 422)

    def test_customer_documents_are_scoped_and_admin_can_read_across_customers(self) -> None:
        admin_token = self.create_admin()
        customer_a_token, booking_a = self.create_payment_booking(
            "fictional-document-customer-a@example.com",
            admin_token,
        )
        customer_b_token, booking_b = self.create_payment_booking(
            "fictional-document-customer-b@example.com",
            admin_token,
        )
        upload_a_status, document_a = self.upload_document(
            "/documents",
            customer_a_token,
            booking_a["id"],
        )
        upload_b_status, document_b = self.upload_document(
            "/documents",
            customer_b_token,
            booking_b["id"],
            filename="fictional-insurance.pdf",
        )
        self.assertEqual(upload_a_status, 201, document_a)
        self.assertEqual(upload_b_status, 201, document_b)
        self.assertEqual(document_a["customer_id"], booking_a["customer_id"])
        self.assertEqual(document_a["booking_id"], booking_a["id"])
        self.assertTrue(document_a["can_delete"])
        self.assertNotIn("storage_filename", document_a)
        self.assertNotIn("private_documents", str(document_a))

        customer_list_status, customer_documents = self.client.request(
            "GET",
            "/documents",
            token=customer_a_token,
        )
        self.assertEqual(customer_list_status, 200)
        self.assertEqual([item["id"] for item in customer_documents], [document_a["id"]])
        own_preview_status, own_preview_body = self.client.request(
            "GET",
            f"/documents/{document_a['id']}/preview",
            token=customer_a_token,
        )
        self.assertEqual(own_preview_status, 200)
        self.assertEqual(own_preview_body, b"%PDF-1.7\nFictional test document\n%%EOF\n")
        own_download_status, own_download_body = self.client.request(
            "GET",
            f"/documents/{document_a['id']}/download",
            token=customer_a_token,
        )
        self.assertEqual(own_download_status, 200)
        self.assertEqual(own_download_body, own_preview_body)

        for path, method in (
            (f"/documents/{document_b['id']}", "GET"),
            (f"/documents/{document_b['id']}/preview", "GET"),
            (f"/documents/{document_b['id']}/download", "GET"),
            (f"/documents/{document_b['id']}", "DELETE"),
        ):
            denied_status, _ = self.client.request(
                method,
                path,
                token=customer_a_token,
            )
            self.assertEqual(denied_status, 404, path)

        admin_list_status, admin_documents = self.client.request(
            "GET",
            "/documents/admin",
            token=admin_token,
        )
        self.assertEqual(admin_list_status, 200)
        self.assertEqual({item["id"] for item in admin_documents}, {document_a["id"], document_b["id"]})
        admin_preview_status, preview_body = self.client.request(
            "GET",
            f"/documents/admin/{document_b['id']}/preview",
            token=admin_token,
        )
        self.assertEqual(admin_preview_status, 200)
        self.assertEqual(preview_body, b"%PDF-1.7\nFictional test document\n%%EOF\n")
        admin_download_status, download_body = self.client.request(
            "GET",
            f"/documents/admin/{document_b['id']}/download",
            token=admin_token,
        )
        self.assertEqual(admin_download_status, 200)
        self.assertEqual(download_body, preview_body)

    def test_admin_document_operations_require_admin_and_official_documents_cannot_be_deleted(self) -> None:
        admin_token = self.create_admin()
        customer_token, booking = self.create_payment_booking(
            "fictional-official-document-customer@example.com",
            admin_token,
        )
        upload_status, official_document = self.upload_document(
            "/documents/admin",
            admin_token,
            booking["id"],
            document_type="agreement",
            filename="rental-agreement.pdf",
        )
        self.assertEqual(upload_status, 201, official_document)
        self.assertTrue(official_document["is_official"])
        self.assertEqual(official_document["document_status"], "issued")
        self.assertIsNotNone(official_document["issued_at"])
        self.assertFalse(official_document["can_delete"])

        unauthenticated_list_status, _ = self.client.request("GET", "/documents/admin")
        self.assertEqual(unauthenticated_list_status, 401)
        customer_admin_list_status, _ = self.client.request(
            "GET",
            "/documents/admin",
            token=customer_token,
        )
        self.assertEqual(customer_admin_list_status, 403)
        customer_admin_upload_status, _ = self.upload_document(
            "/documents/admin",
            customer_token,
            booking["id"],
            document_type="agreement",
        )
        self.assertEqual(customer_admin_upload_status, 403)
        customer_admin_patch_status, _ = self.client.request(
            "PATCH",
            f"/documents/admin/{official_document['id']}",
            {"document_status": "archived"},
            token=customer_token,
        )
        self.assertEqual(customer_admin_patch_status, 403)
        customer_admin_file_status, _ = self.client.request(
            "GET",
            f"/documents/admin/{official_document['id']}/download",
            token=customer_token,
        )
        self.assertEqual(customer_admin_file_status, 403)

        customer_documents_status, customer_documents = self.client.request(
            "GET",
            "/documents",
            token=customer_token,
        )
        self.assertEqual(customer_documents_status, 200)
        self.assertEqual(len(customer_documents), 1)
        self.assertFalse(customer_documents[0]["can_delete"])
        customer_delete_status, _ = self.client.request(
            "DELETE",
            f"/documents/{official_document['id']}",
            token=customer_token,
        )
        self.assertEqual(customer_delete_status, 403)

        admin_detail_status, admin_detail = self.client.request(
            "GET",
            f"/documents/admin/{official_document['id']}",
            token=admin_token,
        )
        self.assertEqual(admin_detail_status, 200)
        admin_update_status, updated_document = self.client.request(
            "PATCH",
            f"/documents/admin/{official_document['id']}",
            {"document_status": "archived", "document_type": "invoice"},
            token=admin_token,
        )
        self.assertEqual(admin_update_status, 200, updated_document)
        self.assertEqual(updated_document["document_status"], "archived")
        self.assertEqual(updated_document["document_type"], "invoice")

    def test_admin_booking_documents_are_scoped_and_deletable_by_admin(self) -> None:
        admin_token = self.create_admin()
        customer_a_token, booking_a = self.create_payment_booking(
            "booking-docs-admin-a@example.com", admin_token
        )
        customer_b_token, booking_b = self.create_payment_booking(
            "booking-docs-admin-b@example.com", admin_token
        )
        upload_a_status, document_a = self.upload_document(
            "/documents/admin", admin_token, booking_a["id"], filename="agreement-a.pdf"
        )
        upload_b_status, document_b = self.upload_document(
            "/documents", customer_b_token, booking_b["id"], filename="permit-b.pdf"
        )
        self.assertEqual(upload_a_status, 201, document_a)
        self.assertEqual(upload_b_status, 201, document_b)

        list_a_status, documents_a = self.client.request(
            "GET", f"/documents/admin/bookings/{booking_a['id']}", token=admin_token
        )
        list_b_status, documents_b = self.client.request(
            "GET", f"/documents/admin/bookings/{booking_b['id']}", token=admin_token
        )
        self.assertEqual(list_a_status, 200, documents_a)
        self.assertEqual(list_b_status, 200, documents_b)
        self.assertEqual([item["id"] for item in documents_a], [document_a["id"]])
        self.assertEqual([item["booking_id"] for item in documents_a], [booking_a["id"]])
        self.assertEqual([item["id"] for item in documents_b], [document_b["id"]])
        self.assertEqual([item["booking_id"] for item in documents_b], [booking_b["id"]])

        customer_list_status, _ = self.client.request(
            "GET", f"/documents/admin/bookings/{booking_a['id']}", token=customer_a_token
        )
        self.assertEqual(customer_list_status, 403)
        customer_delete_status, _ = self.client.request(
            "DELETE", f"/documents/admin/{document_a['id']}", token=customer_a_token
        )
        self.assertEqual(customer_delete_status, 403)

        delete_status, _ = self.client.request(
            "DELETE", f"/documents/admin/{document_a['id']}", token=admin_token
        )
        self.assertEqual(delete_status, 204)
        after_a_status, after_a = self.client.request(
            "GET", f"/documents/admin/bookings/{booking_a['id']}", token=admin_token
        )
        after_b_status, after_b = self.client.request(
            "GET", f"/documents/admin/bookings/{booking_b['id']}", token=admin_token
        )
        self.assertEqual(after_a_status, 200)
        self.assertEqual(after_a, [])
        self.assertEqual(after_b_status, 200)
        self.assertEqual([item["id"] for item in after_b], [document_b["id"]])

    def test_two_admin_document_types_on_one_booking_survive_refresh_and_independent_delete(self) -> None:
        admin_token = self.create_admin()
        customer_token, booking = self.create_payment_booking(
            "multiple-booking-documents@example.com", admin_token
        )
        agreement_status, agreement = self.upload_document(
            "/documents/admin",
            admin_token,
            booking["id"],
            document_type="booking_confirmation",
            filename="booking-confirmation.pdf",
        )
        invoice_status, invoice = self.upload_document(
            "/documents/admin",
            admin_token,
            booking["id"],
            document_type="invoice",
            filename="payment-invoice.pdf",
        )
        self.assertEqual(agreement_status, 201, agreement)
        self.assertEqual(invoice_status, 201, invoice)
        self.assertNotEqual(agreement["id"], invoice["id"])
        self.assertEqual(agreement["booking_id"], booking["id"])
        self.assertEqual(invoice["booking_id"], booking["id"])
        self.assertEqual(agreement["customer_id"], invoice["customer_id"])

        refresh_status, refreshed = self.client.request(
            "GET", f"/documents/admin/bookings/{booking['id']}", token=admin_token
        )
        self.assertEqual(refresh_status, 200, refreshed)
        self.assertEqual(
            {(item["document_type"], item["original_filename"]) for item in refreshed},
            {("booking_confirmation", "booking-confirmation.pdf"), ("invoice", "payment-invoice.pdf")},
        )
        customer_status, customer_documents = self.client.request(
            "GET", "/documents", token=customer_token
        )
        self.assertEqual(customer_status, 200, customer_documents)
        self.assertEqual({item["id"] for item in customer_documents}, {agreement["id"], invoice["id"]})

        with self.session_factory() as session:
            file_paths = {
                row.id: documents._stored_file_path(row.storage_filename)
                for row in session.scalars(
                    select(DocumentModel).where(DocumentModel.id.in_([agreement["id"], invoice["id"]]))
                )
            }
        self.assertTrue(file_paths[agreement["id"]].is_file())
        self.assertTrue(file_paths[invoice["id"]].is_file())
        delete_status, _ = self.client.request(
            "DELETE", f"/documents/admin/{agreement['id']}", token=admin_token
        )
        self.assertEqual(delete_status, 204)

        after_delete_status, remaining = self.client.request(
            "GET", f"/documents/admin/bookings/{booking['id']}", token=admin_token
        )
        self.assertEqual(after_delete_status, 200, remaining)
        self.assertEqual([item["id"] for item in remaining], [invoice["id"]])
        self.assertFalse(file_paths[agreement["id"]].exists())
        self.assertTrue(file_paths[invoice["id"]].is_file())
        customer_after_status, customer_after = self.client.request(
            "GET", "/documents", token=customer_token
        )
        self.assertEqual(customer_after_status, 200)
        self.assertEqual([item["id"] for item in customer_after], [invoice["id"]])

    def test_document_upload_rejects_invalid_files_and_booking_ids(self) -> None:
        admin_token = self.create_admin()
        customer_a_token, booking_a = self.create_payment_booking(
            "fictional-document-validation-a@example.com",
            admin_token,
        )
        _, booking_b = self.create_payment_booking(
            "fictional-document-validation-b@example.com",
            admin_token,
        )

        invalid_extension_status, _ = self.upload_document(
            "/documents",
            customer_a_token,
            booking_a["id"],
            filename="unsafe.exe",
            content_type="application/octet-stream",
            file_content=b"MZ\x00\x00not an executable",
        )
        self.assertEqual(invalid_extension_status, 422)
        invalid_mime_status, _ = self.upload_document(
            "/documents",
            customer_a_token,
            booking_a["id"],
            filename="notes.pdf",
            content_type="text/plain",
        )
        self.assertEqual(invalid_mime_status, 422)
        mismatched_content_status, _ = self.upload_document(
            "/documents",
            customer_a_token,
            booking_a["id"],
            filename="notes.pdf",
            file_content=b"plain text, not a PDF",
        )
        self.assertEqual(mismatched_content_status, 422)
        unsafe_filename_status, _ = self.upload_document(
            "/documents",
            customer_a_token,
            booking_a["id"],
            filename="..\\private.pdf",
        )
        self.assertEqual(unsafe_filename_status, 422)
        oversized_status, _ = self.upload_document(
            "/documents",
            customer_a_token,
            booking_a["id"],
            filename="large.pdf",
            file_content=b"%PDF-1.7\n" + (b"x" * (10 * 1024 * 1024)) + b"\n%%EOF\n",
        )
        self.assertEqual(oversized_status, 413)

        other_booking_status, _ = self.upload_document(
            "/documents",
            customer_a_token,
            booking_b["id"],
        )
        self.assertEqual(other_booking_status, 404)
        missing_booking_status, _ = self.upload_document(
            "/documents",
            customer_a_token,
            999999,
        )
        self.assertEqual(missing_booking_status, 404)
        invalid_booking_status, _ = self.upload_document(
            "/documents",
            customer_a_token,
            0,
        )
        self.assertEqual(invalid_booking_status, 422)
        invalid_customer_type_status, _ = self.upload_document(
            "/documents",
            customer_a_token,
            booking_a["id"],
            document_type="invoice",
        )
        self.assertEqual(invalid_customer_type_status, 422)

        valid_status, document = self.upload_document(
            "/documents",
            customer_a_token,
            booking_a["id"],
        )
        self.assertEqual(valid_status, 201, document)
        stored_files = list(Path(documents.DOCUMENT_STORAGE_DIR).iterdir())
        self.assertEqual(len(stored_files), 1)
        delete_status, _ = self.client.request(
            "DELETE",
            f"/documents/{document['id']}",
            token=customer_a_token,
        )
        self.assertEqual(delete_status, 204)
        self.assertEqual(list(Path(documents.DOCUMENT_STORAGE_DIR).iterdir()), [])

    def test_payments_are_scoped_to_customer_bookings_and_visible_to_admin(self) -> None:
        admin_token = self.create_admin()
        customer_one_token, booking_one = self.create_payment_booking(
            "payment-customer-one@example.com",
            admin_token,
            confirmed=True,
        )
        customer_two_token, booking_two = self.create_payment_booking(
            "payment-customer-two@example.com",
            admin_token,
            confirmed=True,
        )

        created_payments = []
        for booking, key in (
            (booking_one, "payment-one-create"),
            (booking_two, "payment-two-create"),
        ):
            create_status, payment = self.client.request(
                "POST",
                "/payments",
                {
                    "booking_id": booking["id"],
                    "amount": "125.00",
                    "payment_method": "Bank Transfer",
                    "idempotency_key": key,
                },
                token=admin_token,
            )
            self.assertEqual(create_status, 201, payment)
            self.assertEqual(payment["payment_status"], "pending")
            created_payments.append(payment)

        unauthorized_status, _ = self.client.request("GET", "/payments")
        self.assertEqual(unauthorized_status, 401)

        customer_one_status, customer_one_payments = self.client.request(
            "GET",
            "/payments",
            token=customer_one_token,
        )
        self.assertEqual(customer_one_status, 200)
        self.assertEqual(
            [payment["id"] for payment in customer_one_payments],
            [created_payments[0]["id"]],
        )
        customer_two_status, customer_two_payments = self.client.request(
            "GET",
            "/payments",
            token=customer_two_token,
        )
        self.assertEqual(customer_two_status, 200)
        self.assertEqual(
            [payment["id"] for payment in customer_two_payments],
            [created_payments[1]["id"]],
        )

        admin_status, all_payments = self.client.request(
            "GET",
            "/payments",
            token=admin_token,
        )
        self.assertEqual(admin_status, 200)
        self.assertEqual(
            {payment["id"] for payment in all_payments},
            {payment["id"] for payment in created_payments},
        )

    def test_installments_ignore_unpaid_records_and_full_refunds_restore_balance(self) -> None:
        admin_token = self.create_admin()
        _, booking = self.create_payment_booking(
            "payment-installment-customer@example.com",
            admin_token,
            confirmed=True,
        )

        pending = self.create_payment_record(
            admin_token,
            booking["id"],
            "120.00",
            "installment-pending",
        )
        duplicate_status, duplicate = self.client.request(
            "POST",
            "/payments",
            {
                "booking_id": booking["id"],
                "amount": "80.00",
                "payment_method": "Bank Transfer",
                "idempotency_key": "installment-duplicate-pending",
            },
            token=admin_token,
        )
        self.assertEqual(duplicate_status, 409, duplicate)

        pending_status, pending_after_failure = self.update_payment_record(
            admin_token, pending["id"], "failed"
        )
        self.assertEqual(pending_status, 200, pending_after_failure)
        self.assertEqual(pending_after_failure["payment_status"], "failed")

        failed = self.create_payment_record(
            admin_token,
            booking["id"],
            "80.00",
            "installment-failed",
        )
        failed_status, failed = self.update_payment_record(
            admin_token,
            failed["id"],
            "failed",
        )
        self.assertEqual(failed_status, 200, failed)
        self.assertEqual(failed["payment_status"], "failed")

        first_paid = self.create_payment_record(
            admin_token,
            booking["id"],
            "125.00",
            "installment-paid-one",
        )
        first_paid_status, first_paid = self.update_payment_record(
            admin_token,
            first_paid["id"],
            "paid",
        )
        self.assertEqual(first_paid_status, 200, first_paid)

        final_installment = self.create_payment_record(
            admin_token,
            booking["id"],
            "250.00",
            "installment-paid-two",
        )
        final_status, final_installment = self.update_payment_record(
            admin_token,
            final_installment["id"],
            "paid",
        )
        self.assertEqual(final_status, 200, final_installment)

        overpayment_status, overpayment = self.client.request(
            "POST",
            "/payments",
            {
                "booking_id": booking["id"],
                "amount": "0.01",
                "payment_method": "Bank Transfer",
                "idempotency_key": "installment-overpayment-create",
            },
            token=admin_token,
        )
        self.assertEqual(overpayment_status, 409, overpayment)

        refund_status, refunded = self.update_payment_record(
            admin_token,
            first_paid["id"],
            "refunded",
        )
        self.assertEqual(refund_status, 200, refunded)
        self.assertEqual(refunded["payment_status"], "refunded")

        replacement = self.create_payment_record(
            admin_token,
            booking["id"],
            "125.00",
            "installment-after-refund",
        )
        replacement_status, replacement = self.update_payment_record(
            admin_token,
            replacement["id"],
            "paid",
        )
        self.assertEqual(replacement_status, 200, replacement)
        self.assertEqual(replacement["payment_status"], "paid")
        self.assertEqual(pending["payment_status"], "pending")

    def test_paid_transition_rechecks_remaining_balance(self) -> None:
        admin_token = self.create_admin()
        _, booking = self.create_payment_booking(
            "payment-overpay-status-customer@example.com",
            admin_token,
            confirmed=True,
        )
        first = self.create_payment_record(
            admin_token,
            booking["id"],
            "200.00",
            "installment-status-one",
        )
        first_status, _ = self.update_payment_record(
            admin_token, first["id"], "paid"
        )
        self.assertEqual(first_status, 200)

        second = self.create_payment_record(
            admin_token,
            booking["id"],
            "175.00",
            "installment-status-two",
        )

        # Simulate a changed balance in the isolated test database.
        from decimal import Decimal

        with self.session_factory() as session:
            self.assertEqual(session.get_bind().dialect.name, "sqlite")
            record = session.get(BookingModel, booking["id"])
            record.total_amount = Decimal("350.00")
            session.commit()

        second_status, second_result = self.update_payment_record(
            admin_token,
            second["id"],
            "paid",
        )
        self.assertEqual(second_status, 409, second_result)
        self.assertIn("remaining balance", second_result["detail"])

        list_status, payments = self.client.request(
            "GET",
            "/payments",
            token=admin_token,
        )
        self.assertEqual(list_status, 200)
        second_after_rejection = next(
            payment for payment in payments if payment["id"] == second["id"]
        )
        self.assertEqual(second_after_rejection["payment_status"], "pending")

    def test_only_admin_can_create_pending_payments_and_update_status(self) -> None:
        admin_token = self.create_admin()
        customer_token, booking = self.create_payment_booking(
            "payment-permission-customer@example.com",
            admin_token,
            confirmed=True,
        )
        payment_data = {
            "booking_id": booking["id"],
            "amount": "125.00",
            "payment_method": "Cash",
            "idempotency_key": "payment-permission-create",
        }

        unauthorized_status, _ = self.client.request(
            "POST",
            "/payments",
            payment_data,
        )
        self.assertEqual(unauthorized_status, 401)
        customer_create_status, _ = self.client.request(
            "POST",
            "/payments",
            payment_data,
            token=customer_token,
        )
        self.assertEqual(customer_create_status, 403)

        paid_create_status, _ = self.client.request(
            "POST",
            "/payments",
            {
                **payment_data,
                "payment_status": "paid",
                "transaction_reference": "verified-bank-reference",
            },
            token=admin_token,
        )
        self.assertEqual(paid_create_status, 422)

        create_status, payment = self.client.request(
            "POST",
            "/payments",
            payment_data,
            token=admin_token,
        )
        self.assertEqual(create_status, 201, payment)
        self.assertEqual(payment["payment_status"], "pending")

        missing_reference_status, _ = self.client.request(
            "PATCH",
            f"/payments/{payment['id']}",
            {"payment_status": "paid"},
            token=admin_token,
        )
        self.assertEqual(missing_reference_status, 422)

        paid_status, paid_payment = self.client.request(
            "PATCH",
            f"/payments/{payment['id']}",
            {
                "payment_status": "paid",
                "transaction_reference": "verified-bank-reference",
            },
            token=admin_token,
        )
        self.assertEqual(paid_status, 200, paid_payment)
        self.assertEqual(paid_payment["payment_status"], "paid")
        self.assertEqual(
            paid_payment["transaction_reference"],
            "verified-bank-reference",
        )
        self.assertIsNotNone(paid_payment["paid_at"])

        customer_update_status, _ = self.client.request(
            "PATCH",
            f"/payments/{payment['id']}",
            {
                "payment_status": "paid",
                "transaction_reference": "verified-bank-reference",
            },
            token=customer_token,
        )
        self.assertEqual(customer_update_status, 403)

    def test_customer_offline_payment_requests_are_pending_idempotent_and_booking_scoped(self) -> None:
        admin_token = self.create_admin()
        customer_token, booking = self.create_payment_booking(
            "customer-offline-payment-request@example.com",
            admin_token,
        )
        approval_status, approved_booking = self.client.request(
            "PATCH",
            f"/bookings/{booking['id']}",
            {"booking_status": "approved"},
            token=admin_token,
        )
        self.assertEqual(approval_status, 200, approved_booking)
        request_payload = {
            "booking_id": booking["id"],
            "payment_method": "Bank Transfer",
            "idempotency_key": "customer-offline-request-once",
        }

        unconfirmed_status, unconfirmed = self.client.request(
            "POST",
            "/payments/requests",
            request_payload,
            token=customer_token,
        )
        self.assertEqual(unconfirmed_status, 409, unconfirmed)

        confirmation_status, confirmed_booking = self.client.request(
            "POST",
            f"/bookings/{booking['id']}/confirm",
            token=customer_token,
        )
        self.assertEqual(
            confirmation_status, 200, confirmed_booking
        )

        request_status, payment = self.client.request(
            "POST",
            "/payments/requests",
            request_payload,
            token=customer_token,
        )
        self.assertEqual(request_status, 201, payment)
        self.assertEqual(payment["amount"], booking["total_amount"])
        self.assertEqual(payment["payment_status"], "pending")
        self.assertIsNone(payment["transaction_reference"])
        self.assertIsNone(payment["paid_at"])
        self.assertEqual(payment["booking_status"], "approved")

        retry_status, retry = self.client.request(
            "POST",
            "/payments/requests",
            request_payload,
            token=customer_token,
        )
        self.assertEqual(retry_status, 200, retry)
        self.assertEqual(retry["id"], payment["id"])

        duplicate_status, duplicate = self.client.request(
            "POST",
            "/payments/requests",
            {**request_payload, "idempotency_key": "customer-offline-request-twice"},
            token=customer_token,
        )
        self.assertEqual(duplicate_status, 409, duplicate)

        customer_status, customer_payments = self.client.request(
            "GET",
            "/payments",
            token=customer_token,
        )
        self.assertEqual(customer_status, 200)
        self.assertEqual([item["id"] for item in customer_payments], [payment["id"]])

    def test_customer_payment_request_requires_approval_and_rejects_unsupported_methods(self) -> None:
        admin_token = self.create_admin()
        customer_token, booking = self.create_payment_booking(
            "customer-pending-payment-request@example.com",
            admin_token,
        )
        request_payload = {
            "booking_id": booking["id"],
            "payment_method": "Cash",
            "idempotency_key": "customer-pending-request",
        }
        pending_status, pending_error = self.client.request(
            "POST",
            "/payments/requests",
            request_payload,
            token=customer_token,
        )
        self.assertEqual(pending_status, 409, pending_error)

        unsupported_status, _ = self.client.request(
            "POST",
            "/payments/requests",
            {**request_payload, "payment_method": "UPI"},
            token=customer_token,
        )
        self.assertEqual(unsupported_status, 422)

        admin_request_status, _ = self.client.request(
            "POST",
            "/payments/requests",
            request_payload,
            token=admin_token,
        )
        self.assertEqual(admin_request_status, 403)

    def test_payment_creation_is_idempotent_and_rejects_key_reuse(self) -> None:
        admin_token = self.create_admin()
        _, booking = self.create_payment_booking(
            "payment-duplicate-customer@example.com",
            admin_token,
            confirmed=True,
        )
        payment_data = {
            "booking_id": booking["id"],
            "amount": "50.00",
            "payment_method": "Check",
            "idempotency_key": "payment-duplicate-key",
        }

        first_status, first_payment = self.client.request(
            "POST",
            "/payments",
            payment_data,
            token=admin_token,
        )
        retry_status, retried_payment = self.client.request(
            "POST",
            "/payments",
            payment_data,
            token=admin_token,
        )
        self.assertEqual(first_status, 201, first_payment)
        self.assertEqual(retry_status, 200, retried_payment)
        self.assertEqual(first_payment["id"], retried_payment["id"])

        conflicting_status, _ = self.client.request(
            "POST",
            "/payments",
            {**payment_data, "amount": "75.00"},
            token=admin_token,
        )
        self.assertEqual(conflicting_status, 409)

        list_status, payments = self.client.request(
            "GET",
            "/payments",
            token=admin_token,
        )
        self.assertEqual(list_status, 200)
        self.assertEqual(len(payments), 1)

    def test_equipment_size_validation_and_price_requirement(self) -> None:
        migration_path = (
            Path(__file__).resolve().parents[1]
            / "migrations"
            / "012_add_equipment_size.sql"
        )
        migration = migration_path.read_text(encoding="utf-8")
        self.assertIn("ADD COLUMN IF NOT EXISTS equipment_size", migration)
        self.assertIn("CHECK (equipment_size IS NULL OR equipment_size IN ('Small', 'Medium', 'Large'))", migration)

        admin_token = self.create_admin()
        _, customer = self.register("catalog-owner@example.com", "customer")

        missing_rate_status, _ = self.client.request(
            "POST",
            "/equipment",
            {
                "owner_id": customer["id"],
                "name": "Electric Demolition Hammer",
                "category": "Small construction tools",
                "equipment_size": "Small",
            },
            token=admin_token,
        )
        self.assertEqual(missing_rate_status, 422)

        zero_rate_status, _ = self.client.request(
            "POST",
            "/equipment",
            {
                "owner_id": customer["id"],
                "name": "Electric Demolition Hammer",
                "category": "Small construction tools",
                "equipment_size": "Small",
                "daily_rate": 0,
            },
            token=admin_token,
        )
        self.assertEqual(zero_rate_status, 422)

        invalid_size_status, _ = self.client.request(
            "POST",
            "/equipment",
            {
                "owner_id": customer["id"],
                "name": "Electric Demolition Hammer",
                "category": "Small construction tools",
                "equipment_size": "ExtraLarge",
                "daily_rate": "45.00",
            },
            token=admin_token,
        )
        self.assertEqual(invalid_size_status, 422)

        created_status, tool = self.client.request(
            "POST",
            "/equipment",
            {
                "owner_id": customer["id"],
                "name": "Electric Demolition Hammer",
                "category": "Small construction tools",
                "equipment_size": "small",
                "daily_rate": "45.00",
            },
            token=admin_token,
        )
        self.assertEqual(created_status, 201, tool)
        self.assertEqual(tool["equipment_size"], "Small")
        self.assertEqual(tool["category"], "Small construction tools")

        updated_status, updated_tool = self.client.request(
            "PUT",
            f"/equipment/{tool['id']}",
            {"equipment_size": "Medium"},
            token=admin_token,
        )
        self.assertEqual(updated_status, 200, updated_tool)
        self.assertEqual(updated_tool["equipment_size"], "Medium")

        cleared_status, cleared_tool = self.client.request(
            "PUT",
            f"/equipment/{tool['id']}",
            {"equipment_size": ""},
            token=admin_token,
        )
        self.assertEqual(cleared_status, 200, cleared_tool)
        self.assertIsNone(cleared_tool["equipment_size"])

    def test_equipment_with_bookings_cannot_be_deleted(self) -> None:
        admin_token = self.create_admin()
        customer, customer_token = self.create_customer_access(
            "delete-guard-customer@example.com"
        )
        equipment = self.create_test_equipment(
            admin_token,
            customer["id"],
            name="Protected Plate Compactor",
        )
        self.create_booking_for_test(customer_token, equipment["id"], start_offset=4)

        delete_status, _ = self.client.request(
            "DELETE",
            f"/equipment/{equipment['id']}",
            token=admin_token,
        )
        self.assertEqual(delete_status, 409)


if __name__ == "__main__":
    unittest.main()

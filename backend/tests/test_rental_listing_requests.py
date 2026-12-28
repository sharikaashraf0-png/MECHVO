"""Isolated tests proving listing requests do not fabricate physical stock."""

import unittest
from datetime import date, datetime, timedelta
from decimal import Decimal

from fastapi import HTTPException
from pydantic import ValidationError
from sqlalchemy import create_engine, func, select
from sqlalchemy.dialects import postgresql
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from app.equipment_catalogue_constants import CANONICAL_EQUIPMENT_CATEGORIES
from app.models import (
    Base,
    Booking,
    Equipment,
    EquipmentCatalogue,
    Mobilization,
    Notification,
    RentalListing,
    RentalListingEquipment,
    RentalRequest,
    User,
)
from app.bookings import list_bookings
from app.quotations import save_rental_request_quotation_draft, update_quotation
from app.schemas import RentalRequestQuotationDraft, QuotationUpdate
from app.rental_listings import confirm_customer_rental_request
from app.rental_listings import (
    _admin_listing_update_statement,
    link_physical_unit,
    list_rental_requests,
    list_rental_listings_for_admin,
    list_rental_listings,
    submit_rental_listing_request,
    update_rental_listing,
    update_rental_request_status,
    unlink_physical_unit,
)
from app.schemas import (
    RentalListingEquipmentLinkCreate,
    RentalListingUpdate,
    RentalRequestCreate,
    RentalRequestStatusUpdate,
)


class RentalListingRequestTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.session = Session(self.engine, expire_on_commit=False)
        self.customer = User(
            full_name="Test Customer",
            email="rental-test@example.com",
            hashed_password="not-used-in-this-unit-test",
            role="customer",
        )
        self.admin = User(
            full_name="Test Admin",
            email="rental-admin@example.invalid",
            hashed_password="not-used-in-this-unit-test",
            role="admin",
        )
        self.session.add_all((self.customer, self.admin))
        self.session.flush()
        catalogue = EquipmentCatalogue(
            name="Demolition hammer",
            category=CANONICAL_EQUIPMENT_CATEGORIES[0],
            equipment_size="Small",
            description="A catalogue description.",
            is_active=True,
        )
        self.session.add(catalogue)
        self.session.flush()
        self.listing = RentalListing(catalogue_entry_id=catalogue.id)
        self.session.add(self.listing)
        self.session.commit()

    def tearDown(self):
        self.session.close()
        self.engine.dispose()

    def test_admin_listing_update_locks_only_the_listing_row_with_postgres(self):
        sql = str(
            _admin_listing_update_statement(self.listing.id).compile(
                dialect=postgresql.dialect()
            )
        )

        self.assertIn("LEFT OUTER JOIN equipment_catalogue", sql)
        self.assertIn("FOR UPDATE OF rental_listings", sql)

    def request_payload(self, start_offset=2, end_offset=4):
        return RentalRequestCreate(
            start_date=date.today() + timedelta(days=start_offset),
            end_date=date.today() + timedelta(days=end_offset),
        )

    def create_unit(self, *, name="Demolition hammer", category=None, size="Small", status="available"):
        unit = Equipment(
            owner_id=self.admin.id,
            name=name,
            category=category or CANONICAL_EQUIPMENT_CATEGORIES[0],
            equipment_size=size,
            daily_rate=Decimal("99.00"),
            availability_status=status,
        )
        self.session.add(unit)
        self.session.flush()
        return unit

    def link_unit(self, unit):
        self.session.expire_all()
        return link_physical_unit(
            RentalListingEquipmentLinkCreate(equipment_id=unit.id),
            self.listing.id,
            self.session,
            self.admin,
        )


    def prepare_quotation(self, result):
        return save_rental_request_quotation_draft(
            RentalRequestQuotationDraft(
                daily_rate=result.daily_rate or Decimal("50.00"),
                estimated_delivery_date=result.start_date,
            ),
            result.id,
            self.session,
            self.admin,
        )

    def approve_and_send(self, result):
        quotation = self.prepare_quotation(result)
        update_rental_request_status(
            RentalRequestStatusUpdate(
                status="approved",
                reason="Verified for isolated integration test.",
            ),
            result.id,
            self.session,
            self.admin,
        )

        sent = update_quotation(
            quotation_update=QuotationUpdate(status="Sent"),
            quotation_id=quotation.id,
            db=self.session,
            current_user=self.admin,
        )
        self.assertEqual(sent.status, "Sent")
        return sent

    def confirm_request(self, result):
        self.assertEqual(result.kind, "rental_request")
        self.approve_and_send(result)
        return confirm_customer_rental_request(
            result.id, self.session, self.customer
        )

    def test_no_stock_saves_inquiry_without_creating_booking_or_equipment(self):
        result = submit_rental_listing_request(
            self.request_payload(), self.listing.id, self.session, self.customer
        )
        self.assertEqual(result.kind, "rental_request")
        self.assertIn("Admin review", result.message)
        self.assertEqual(self.session.scalar(select(func.count()).select_from(Booking)), 0)
        self.assertEqual(self.session.scalar(select(func.count()).select_from(Equipment)), 0)
        self.assertEqual(self.session.scalar(select(func.count()).select_from(RentalRequest)), 1)

    def test_admin_rental_request_details_include_customer_phone(self):
        self.customer.phone = "+1 555 0100"
        result = submit_rental_listing_request(
            self.request_payload(), self.listing.id, self.session, self.customer
        )

        records = list_rental_requests(self.session, self.admin)
        self.prepare_quotation(result)
        updated = update_rental_request_status(
            RentalRequestStatusUpdate(
                status="approved",
                reason="The requested dates and equipment details were verified.",
            ),
            records[0].id,
            self.session,
            self.admin,
        )
        notification = self.session.scalar(
            select(Notification).where(
                Notification.rental_request_id == records[0].id
            )
        )

        self.assertEqual(records[0].customer_phone, "+1 555 0100")
        self.assertEqual(updated.customer_phone, "+1 555 0100")
        self.assertEqual(updated.status, "approved")
        self.assertIn(
            "Approval note: The requested dates and equipment details were verified.",
            notification.message,
        )
        self.assertEqual(result.kind, "rental_request")
        self.assertEqual(self.session.scalar(select(func.count()).select_from(Booking)), 0)

    def test_unpriced_listing_with_linked_available_stock_saves_inquiry_only(self):
        unit = Equipment(
            owner_id=self.admin.id,
            name="Demolition hammer",
            category=CANONICAL_EQUIPMENT_CATEGORIES[0],
            equipment_size="Small",
            daily_rate=Decimal("99.00"),
            availability_status="available",
        )
        self.session.add(unit)
        self.session.flush()
        self.session.add(
            RentalListingEquipment(
                equipment_id=unit.id,
                rental_listing_id=self.listing.id,
            )
        )
        self.session.commit()

        result = submit_rental_listing_request(
            self.request_payload(), self.listing.id, self.session, self.customer
        )

        self.assertEqual(result.kind, "rental_request")
        self.assertIn("Admin review", result.message)
        self.assertEqual(self.session.scalar(select(func.count()).select_from(Booking)), 0)
        self.assertEqual(self.session.scalar(select(func.count()).select_from(Equipment)), 1)
        self.assertEqual(self.session.scalar(select(func.count()).select_from(RentalRequest)), 1)

    def test_priced_but_unstocked_listing_saves_inquiry_not_booking(self):
        self.listing.daily_rate = Decimal("50.00")
        self.session.commit()
        result = submit_rental_listing_request(
            self.request_payload(), self.listing.id, self.session, self.customer
        )
        self.assertEqual(result.kind, "rental_request")
        with self.assertRaises(HTTPException) as blocked:
            self.confirm_request(result)
        self.assertEqual(blocked.exception.status_code, 409)
        self.assertIn("Admin review", result.message)
        self.assertEqual(self.session.scalar(select(func.count()).select_from(Booking)), 0)
        self.assertEqual(self.session.scalar(select(func.count()).select_from(Equipment)), 0)
        self.assertEqual(self.session.scalar(select(func.count()).select_from(RentalRequest)), 1)

    def test_verified_stock_creates_booking_only_after_customer_confirmation(self):
        self.listing.daily_rate = Decimal("50.00")
        self.session.flush()
        unit = self.create_unit()
        self.link_unit(unit)

        result = submit_rental_listing_request(
            self.request_payload(), self.listing.id, self.session, self.customer
        )
        self.assertEqual(
            self.session.scalar(select(func.count()).select_from(Booking)), 0
        )
        confirmed = self.confirm_request(result)
        booking = self.session.get(Booking, confirmed.id)
        self.assertEqual(booking.booking_status, "approved")
        self.assertIsNotNone(booking.customer_confirmed_at)
        self.assertEqual(booking.equipment_id, unit.id)
        self.assertEqual(booking.daily_rate, Decimal("50.00"))
        self.assertEqual(booking.total_amount, Decimal("100.00"))
        self.assertEqual(self.session.scalar(select(func.count()).select_from(RentalRequest)), 1)
        self.session.refresh(unit)
        self.assertEqual(unit.daily_rate, Decimal("99.00"))

    def test_customer_delivery_address_is_stored_and_returned_to_admin_bookings_api(self):
        self.listing.daily_rate = Decimal("1500.00")
        unit = self.create_unit()
        self.link_unit(unit)
        address = "ponnani,malappuram"
        request_data = RentalRequestCreate(
            start_date=date.today() + timedelta(days=2),
            end_date=date.today() + timedelta(days=5),
            delivery_address=address,
        )

        result = submit_rental_listing_request(
            request_data, self.listing.id, self.session, self.customer
        )
        confirmed = self.confirm_request(result)
        booking = self.session.get(Booking, confirmed.id)
        admin_records = list_bookings(self.session, self.admin)

        self.assertEqual(result.kind, "rental_request")
        self.assertEqual(booking.delivery_address, address)
        self.assertEqual(admin_records[0].delivery_address, address)

    def test_link_and_unlink_update_counts_without_deleting_physical_unit(self):
        self.listing.daily_rate = Decimal("50.00")
        unit = self.create_unit()
        second_unit = self.create_unit()
        linked = self.link_unit(unit)

        self.assertEqual(linked.physical_stock, 1)
        self.assertEqual(linked.available_stock, 1)
        self.assertTrue(linked.can_book)
        linked = self.link_unit(second_unit)
        self.assertEqual(linked.physical_stock, 2)
        self.assertEqual(linked.available_stock, 2)

        self.session.add(Booking(
            customer_id=self.customer.id,
            equipment_id=unit.id,
            rental_listing_id=self.listing.id,
            daily_rate=Decimal("50.00"),
            start_date=date.today(),
            end_date=date.today() + timedelta(days=1),
            total_amount=Decimal("50.00"),
            booking_status="pending",
        ))
        self.session.commit()
        self.session.expire_all()
        listed = list_rental_listings_for_admin(self.session, self.admin)[0]
        self.assertEqual(listed.physical_stock, 2)
        self.assertEqual(listed.available_stock, 1)
        self.assertTrue(listed.can_book)

        unlink_physical_unit(self.listing.id, second_unit.id, self.session, self.admin)
        self.assertIsNotNone(self.session.get(Equipment, unit.id))
        self.assertIsNotNone(self.session.get(Equipment, second_unit.id))
        self.assertIsNone(self.session.get(RentalListingEquipment, second_unit.id))

    def test_admin_listing_availability_uses_shared_physical_rental_status(self):
        self.listing.daily_rate = Decimal("50.00")
        cases = [
            ("active-overdue", "active", date.today() - timedelta(days=10), date.today() - timedelta(days=3), "available"),
            ("pending", "pending", date.today(), date.today() + timedelta(days=2), "available"),
            ("future-approved", "approved", date.today() + timedelta(days=5), date.today() + timedelta(days=8), "available"),
            ("cancelled", "cancelled", date.today() - timedelta(days=2), date.today() + timedelta(days=2), "available"),
            ("maintenance", "active", date.today() - timedelta(days=2), date.today() + timedelta(days=2), "maintenance"),
            ("returned", "completed", date.today() - timedelta(days=8), date.today() - timedelta(days=2), "rented"),
        ]
        expected = {}
        for name, booking_status, start_date, end_date, stored_status in cases:
            unit = self.create_unit(status=stored_status)
            self.link_unit(unit)
            booking = Booking(
                customer_id=self.customer.id,
                equipment_id=unit.id,
                rental_listing_id=self.listing.id,
                daily_rate=Decimal("50.00"),
                start_date=start_date,
                end_date=end_date,
                total_amount=Decimal("100.00"),
                booking_status=booking_status,
            )
            self.session.add(booking)
            self.session.flush()
            expected[unit.id] = "maintenance" if name == "maintenance" else (
                "rented" if name == "active-overdue" else "available"
            )
            if name == "returned":
                returned_at = datetime.now()
                self.session.add(Mobilization(
                    booking_id=booking.id,
                    status="returned",
                    destination_address="Test site",
                    delivered_at=returned_at - timedelta(days=3),
                    collected_at=returned_at - timedelta(days=1),
                    returned_at=returned_at,
                    created_by=self.admin.id,
                    updated_by=self.admin.id,
                ))
        self.session.commit()
        self.session.expire_all()

        listing = list_rental_listings_for_admin(self.session, self.admin)[0]
        actual = {unit.id: unit.availability_status for unit in listing.physical_units}

        self.assertEqual(actual, expected)
        self.assertEqual(listing.physical_stock, len(cases))
        self.assertEqual(listing.available_stock, 3)

    def test_link_rejects_equipment_type_category_and_size_mismatches(self):
        wrong_type = self.create_unit(name="Rotary hammer drill")
        with self.assertRaises(HTTPException) as type_error:
            self.link_unit(wrong_type)
        self.assertEqual(type_error.exception.status_code, 422)

        wrong_category = self.create_unit(category=CANONICAL_EQUIPMENT_CATEGORIES[1])
        with self.assertRaises(HTTPException) as category_error:
            self.link_unit(wrong_category)
        self.assertEqual(category_error.exception.status_code, 422)

        wrong_size = self.create_unit(size="Medium")
        with self.assertRaises(HTTPException) as size_error:
            self.link_unit(wrong_size)
        self.assertEqual(size_error.exception.status_code, 422)

    def test_linked_under_maintenance_unit_counts_as_stock_but_not_available(self):
        self.listing.daily_rate = Decimal("50.00")
        unit = self.create_unit(status="maintenance")

        linked = self.link_unit(unit)

        self.assertEqual(linked.physical_stock, 1)
        self.assertEqual(linked.available_stock, 0)
        self.assertFalse(linked.can_book)
        self.assertEqual(linked.availability_state, "temporarily_unavailable")

    def test_admin_listing_update_saves_listing_fields_without_changing_equipment_rate(self):
        self.listing.daily_rate = Decimal("1500.00")
        unit = self.create_unit()
        self.link_unit(unit)
        payload = RentalListingUpdate(
            daily_rate=Decimal("1400.00"),
            image_url=" https://images.example.test/demolition-hammer.jpg ",
            is_active=False,
        )

        result = update_rental_listing(payload, self.listing.id, self.session, self.admin)

        self.session.refresh(self.listing)
        self.session.refresh(unit)
        self.assertEqual(result.daily_rate, Decimal("1400.00"))
        self.assertEqual(result.image_url, "https://images.example.test/demolition-hammer.jpg")
        self.assertFalse(result.is_active)
        self.assertEqual(self.listing.daily_rate, Decimal("1400.00"))
        self.assertEqual(unit.daily_rate, Decimal("99.00"))

    def test_admin_listing_fields_save_individually_and_persist_after_reload(self):
        self.listing.daily_rate = Decimal("1500.00")
        self.session.commit()
        updates = [
            (RentalListingUpdate(daily_rate=Decimal("1425.50")), "daily_rate", Decimal("1425.50")),
            (RentalListingUpdate(image_url="https://images.example.test/loader.jpg"), "image_url", "https://images.example.test/loader.jpg"),
            (RentalListingUpdate(is_active=False), "is_active", False),
        ]

        for payload, field, expected in updates:
            result = update_rental_listing(payload, self.listing.id, self.session, self.admin)
            self.session.expire_all()
            persisted = self.session.get(RentalListing, self.listing.id)
            self.assertEqual(getattr(result, field), expected)
            self.assertEqual(getattr(persisted, field), expected)

    def test_admin_listing_update_rejects_invalid_values_before_saving(self):
        with self.assertRaises(ValidationError):
            RentalListingUpdate(daily_rate=Decimal("0"))
        with self.assertRaises(ValidationError):
            RentalListingUpdate(image_url="x" * 501)
        with self.assertRaises(ValidationError):
            RentalListingUpdate(is_active="not-a-boolean")

        self.session.expire_all()
        persisted = self.session.get(RentalListing, self.listing.id)
        self.assertIsNone(persisted.daily_rate)
        self.assertIsNone(persisted.image_url)
        self.assertTrue(persisted.is_active)

    def test_customer_listing_changes_from_bookable_to_enquiry_only_after_last_unlink(self):
        self.listing.daily_rate = Decimal("1500.00")
        unit = self.create_unit()
        self.link_unit(unit)

        customer_listing = list_rental_listings(self.session, self.customer)[0]
        self.assertEqual(customer_listing.availability_state, "available")
        self.assertTrue(customer_listing.can_book)

        unlink_physical_unit(self.listing.id, unit.id, self.session, self.admin)
        self.session.expire_all()
        customer_listing = list_rental_listings(self.session, self.customer)[0]

        self.assertEqual(customer_listing.availability_state, "request_only")
        self.assertFalse(customer_listing.can_book)
        self.assertEqual(customer_listing.physical_stock, 0)
        self.assertIsNotNone(self.session.get(Equipment, unit.id))

    def test_overlapping_booking_conflict_saves_enquiry_instead_of_allocating_unit(self):
        self.listing.daily_rate = Decimal("50.00")
        unit = self.create_unit()
        self.link_unit(unit)
        dates = self.request_payload()
        self.session.add(Booking(
            customer_id=self.customer.id,
            equipment_id=unit.id,
            rental_listing_id=self.listing.id,
            daily_rate=Decimal("50.00"),
            start_date=dates.start_date,
            end_date=dates.end_date,
            total_amount=Decimal("100.00"),
            booking_status="pending",
        ))
        self.session.commit()

        result = submit_rental_listing_request(dates, self.listing.id, self.session, self.customer)

        self.assertEqual(result.kind, "rental_request")
        with self.assertRaises(HTTPException) as blocked:
            self.confirm_request(result)
        self.assertEqual(blocked.exception.status_code, 409)
        self.assertEqual(self.session.scalar(select(func.count()).select_from(Booking)), 1)
        self.assertEqual(self.session.scalar(select(func.count()).select_from(RentalRequest)), 1)

    def test_allocator_uses_another_available_unit_when_first_is_date_conflicted(self):
        self.listing.daily_rate = Decimal("50.00")
        first = self.create_unit()
        second = self.create_unit()
        self.link_unit(first)
        self.link_unit(second)
        dates = self.request_payload()
        self.session.add(Booking(
            customer_id=self.customer.id,
            equipment_id=first.id,
            rental_listing_id=self.listing.id,
            daily_rate=Decimal("50.00"),
            start_date=dates.start_date,
            end_date=dates.end_date,
            total_amount=Decimal("100.00"),
            booking_status="approved",
        ))
        self.session.commit()

        result = submit_rental_listing_request(dates, self.listing.id, self.session, self.customer)
        self.confirm_request(result)
        allocated = self.session.scalars(select(Booking).order_by(Booking.id)).all()

        self.assertEqual(result.kind, "rental_request")
        self.assertEqual([booking.equipment_id for booking in allocated], [first.id, second.id])

    def test_cancelled_and_rejected_bookings_do_not_occupy_stock(self):
        self.listing.daily_rate = Decimal("50.00")
        unit = self.create_unit()
        self.link_unit(unit)
        dates = self.request_payload()
        for status in ("cancelled", "rejected"):
            self.session.add(Booking(
                customer_id=self.customer.id,
                equipment_id=unit.id,
                rental_listing_id=self.listing.id,
                daily_rate=Decimal("50.00"),
                start_date=dates.start_date,
                end_date=dates.end_date,
                total_amount=Decimal("100.00"),
                booking_status=status,
            ))
        self.session.commit()

        result = submit_rental_listing_request(dates, self.listing.id, self.session, self.customer)

        self.confirm_request(result)
        self.assertEqual(result.kind, "rental_request")
        bookings = self.session.scalars(select(Booking).order_by(Booking.id)).all()
        self.assertEqual([booking.booking_status for booking in bookings], ["cancelled", "rejected", "approved"])

    def test_all_other_active_booking_statuses_block_overlapping_allocation(self):
        self.listing.daily_rate = Decimal("50.00")
        dates = self.request_payload()
        blocking_statuses = ("pending", "approved", "cancellation_requested", "active")
        units = [self.create_unit() for _ in range(len(blocking_statuses))]
        for unit, status in zip(units, blocking_statuses):
            self.link_unit(unit)
            self.session.add(Booking(
                customer_id=self.customer.id,
                equipment_id=unit.id,
                rental_listing_id=self.listing.id,
                daily_rate=Decimal("50.00"),
                start_date=dates.start_date,
                end_date=dates.end_date,
                total_amount=Decimal("100.00"),
                booking_status=status,
            ))
        self.session.commit()

        result = submit_rental_listing_request(dates, self.listing.id, self.session, self.customer)

        self.assertEqual(result.kind, "rental_request")
        with self.assertRaises(HTTPException) as blocked:
            self.confirm_request(result)
        self.assertEqual(blocked.exception.status_code, 409)
        bookings = self.session.scalars(select(Booking)).all()
        self.assertEqual(len(bookings), len(blocking_statuses))

    def test_second_overlapping_request_cannot_allocate_same_unit(self):
        self.listing.daily_rate = Decimal("50.00")
        unit = self.create_unit()
        self.link_unit(unit)
        dates = self.request_payload()

        first = submit_rental_listing_request(dates, self.listing.id, self.session, self.customer)
        second = submit_rental_listing_request(dates, self.listing.id, self.session, self.customer)
        self.confirm_request(first)

        with self.assertRaises(HTTPException) as conflict:
            self.confirm_request(second)
        self.assertEqual(conflict.exception.status_code, 409)

        bookings = self.session.scalars(select(Booking)).all()

        self.assertEqual(first.kind, "rental_request")
        self.assertEqual(second.kind, "rental_request")
        self.assertEqual(len(bookings), 1)
        self.assertEqual(bookings[0].equipment_id, unit.id)

    def test_inactive_listing_never_creates_booking_even_if_unit_is_available(self):
        self.listing.daily_rate = Decimal("50.00")
        self.listing.is_active = False
        unit = Equipment(
            owner_id=self.admin.id,
            name="Demolition hammer",
            category=CANONICAL_EQUIPMENT_CATEGORIES[0],
            equipment_size="Small",
            daily_rate=Decimal("99.00"),
            availability_status="available",
        )
        self.session.add(unit)
        self.session.flush()
        self.session.add(RentalListingEquipment(equipment_id=unit.id, rental_listing_id=self.listing.id))
        self.session.commit()

        result = submit_rental_listing_request(
            self.request_payload(), self.listing.id, self.session, self.customer
        )
        self.assertEqual(result.kind, "rental_request")
        with self.assertRaises(HTTPException) as blocked:
            self.confirm_request(result)
        self.assertEqual(blocked.exception.status_code, 409)
        self.assertIn("Admin review", result.message)
        self.assertEqual(self.session.scalar(select(func.count()).select_from(Booking)), 0)
        self.assertEqual(self.session.scalar(select(func.count()).select_from(RentalRequest)), 1)


if __name__ == "__main__":
    unittest.main()

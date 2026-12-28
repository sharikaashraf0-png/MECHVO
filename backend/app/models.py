"""SQLAlchemy models describing MECHVO's database tables.

These classes describe table structure only. Importing this file does not
create tables in PostgreSQL; table creation will be handled in a later step.
"""

from datetime import date, datetime
from decimal import Decimal

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Date,
    DateTime,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
    false,
    func,
    text,
    true,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column, relationship


class Base(DeclarativeBase):
    """One shared parent class that collects model table descriptions."""


class User(Base):
    """A person who uses MECHVO as an admin or customer."""

    __tablename__ = "users"
    __table_args__ = (
        CheckConstraint(
            "role IN ('admin', 'customer')",
            name="ck_users_role",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    full_name: Mapped[str] = mapped_column(String(150), nullable=False)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    # Store a password hash here, never the original password.
    hashed_password: Mapped[str] = mapped_column(String(255), nullable=False)
    phone: Mapped[str | None] = mapped_column(String(30), nullable=True)
    company_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    delivery_address: Mapped[str | None] = mapped_column(Text, nullable=True)
    role: Mapped[str] = mapped_column(String(30), default="customer", nullable=False)
    is_active: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default=true(), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    # These relationships let Python navigate from a user to owned equipment
    # and bookings made as a customer.
    equipment: Mapped[list["Equipment"]] = relationship(back_populates="owner")
    bookings: Mapped[list["Booking"]] = relationship(back_populates="customer")
    quotations: Mapped[list["Quotation"]] = relationship(back_populates="customer")
    notifications: Mapped[list["Notification"]] = relationship(back_populates="customer")
    support_requests: Mapped[list["SupportRequest"]] = relationship(
        back_populates="customer"
    )
    documents_uploaded: Mapped[list["Document"]] = relationship(
        back_populates="uploader",
        foreign_keys="Document.uploader_id",
    )


class Equipment(Base):
    """A construction machine or tool that can be listed for rental."""

    __tablename__ = "equipment"
    __table_args__ = (
        CheckConstraint(
            "equipment_size IS NULL OR equipment_size IN ('Small', 'Medium', 'Large')",
            name="ck_equipment_size",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    owner_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    category: Mapped[str] = mapped_column(String(100), nullable=False)
    equipment_size: Mapped[str | None] = mapped_column(String(20), nullable=True)
    brand: Mapped[str | None] = mapped_column(String(100), nullable=True)
    model: Mapped[str | None] = mapped_column(String(100), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    location: Mapped[str | None] = mapped_column(String(255), nullable=True)
    image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    daily_rate: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    availability_status: Mapped[str] = mapped_column(
        String(30), default="available", nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    owner: Mapped["User"] = relationship(back_populates="equipment")
    bookings: Mapped[list["Booking"]] = relationship(back_populates="equipment")
    maintenance_records: Mapped[list["Maintenance"]] = relationship(
        back_populates="equipment"
    )
    breakdown_reports: Mapped[list["BreakdownReport"]] = relationship(
        back_populates="equipment"
    )
    quotations: Mapped[list["Quotation"]] = relationship(back_populates="equipment")
    rental_listing_link: Mapped["RentalListingEquipment | None"] = relationship(
        back_populates="equipment",
        uselist=False,
    )
    equipment_documents: Mapped[list["EquipmentDocument"]] = relationship(
        back_populates="equipment"
    )


class Booking(Base):
    """A customer's request to rent a particular piece of equipment."""

    __tablename__ = "bookings"
    __table_args__ = (
        CheckConstraint(
            "daily_rate IS NULL OR daily_rate > 0",
            name="ck_bookings_daily_rate_positive",
        ),
        Index("ix_bookings_rental_listing_id", "rental_listing_id"),
        Index("uq_bookings_rental_request_id", "rental_request_id", unique=True),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    customer_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    equipment_id: Mapped[int] = mapped_column(
        ForeignKey("equipment.id"), nullable=False
    )
    rental_listing_id: Mapped[int | None] = mapped_column(
        ForeignKey(
            "rental_listings.id",
            ondelete="RESTRICT",
            name="fk_bookings_rental_listing_id",
        ),
        nullable=True,
    )
    rental_request_id: Mapped[int | None] = mapped_column(
        ForeignKey("rental_requests.id", ondelete="RESTRICT"), nullable=True
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    customer_confirmation_required: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=false(), nullable=False
    )
    customer_confirmed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    # Snapshot the listing's admin-set rate. Existing rows remain NULL and use
    # their linked physical equipment's daily_rate when serialized.
    daily_rate: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    delivery_address: Mapped[str | None] = mapped_column(Text, nullable=True)
    total_amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    booking_status: Mapped[str] = mapped_column(
        String(30), default="pending", nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    customer: Mapped["User"] = relationship(back_populates="bookings")
    equipment: Mapped["Equipment"] = relationship(back_populates="bookings")
    rental_listing: Mapped["RentalListing | None"] = relationship(
        back_populates="bookings"
    )
    rental_request: Mapped["RentalRequest | None"] = relationship(
        back_populates="booking", uselist=False
    )
    payments: Mapped[list["Payment"]] = relationship(back_populates="booking")
    quotations: Mapped[list["Quotation"]] = relationship(back_populates="booking")
    documents: Mapped[list["Document"]] = relationship(back_populates="booking")
    notifications: Mapped[list["Notification"]] = relationship(back_populates="booking")
    mobilization: Mapped["Mobilization | None"] = relationship(
        back_populates="booking",
        uselist=False,
    )
    contract: Mapped["Contract | None"] = relationship(
        back_populates="booking",
        uselist=False,
    )

    @property
    def estimated_delivery_date(self) -> date | None:
        return next(
            (
                quotation.estimated_delivery_date
                for quotation in self.quotations
                if quotation.estimated_delivery_date is not None
            ),
            None,
        )


class Mobilization(Base):
    """Dispatch and return logistics for one approved equipment booking."""

    __tablename__ = "mobilizations"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending_dispatch', 'dispatched', 'delivered', "
            "'return_scheduled', 'collected', 'returned', 'cancelled')",
            name="ck_mobilizations_status",
        ),
        CheckConstraint(
            "length(trim(destination_address)) > 0",
            name="ck_mobilizations_destination_address",
        ),
        CheckConstraint(
            "scheduled_dispatch_at IS NULL OR scheduled_delivery_at IS NULL "
            "OR scheduled_delivery_at >= scheduled_dispatch_at",
            name="ck_mobilizations_scheduled_delivery_order",
        ),
        CheckConstraint(
            "scheduled_delivery_at IS NULL OR scheduled_collection_at IS NULL "
            "OR scheduled_collection_at >= scheduled_delivery_at",
            name="ck_mobilizations_scheduled_collection_order",
        ),
        CheckConstraint(
            "dispatched_at IS NULL OR delivered_at IS NULL "
            "OR delivered_at >= dispatched_at",
            name="ck_mobilizations_actual_delivery_order",
        ),
        CheckConstraint(
            "delivered_at IS NULL OR collected_at IS NULL "
            "OR collected_at >= delivered_at",
            name="ck_mobilizations_actual_collection_order",
        ),
        CheckConstraint(
            "collected_at IS NULL OR returned_at IS NULL "
            "OR returned_at >= collected_at",
            name="ck_mobilizations_actual_return_order",
        ),
        UniqueConstraint("booking_id", name="uq_mobilizations_booking_id"),
        UniqueConstraint(
            "id",
            "booking_id",
            name="uq_mobilizations_id_booking_id",
        ),
        ForeignKeyConstraint(
            ["delivery_inspection_id", "id"],
            [
                "mobilization_inspections.id",
                "mobilization_inspections.mobilization_id",
            ],
            name="fk_mobilizations_delivery_inspection",
            ondelete="RESTRICT",
            use_alter=True,
        ),
        Index(
            "ix_mobilizations_status_scheduled_dispatch_at",
            "status",
            "scheduled_dispatch_at",
        ),
        Index(
            "ix_mobilizations_scheduled_delivery_at",
            "scheduled_delivery_at",
        ),
    )

    id: Mapped[int] = mapped_column(
        Integer,
        primary_key=True,
        autoincrement="ignore_fk",
    )
    booking_id: Mapped[int] = mapped_column(
        ForeignKey(
            "bookings.id",
            name="fk_mobilizations_booking_id",
            ondelete="RESTRICT",
        ),
        nullable=False,
    )
    delivery_inspection_id: Mapped[int | None] = mapped_column(
        Integer,
        nullable=True,
    )
    status: Mapped[str] = mapped_column(
        String(30),
        default="pending_dispatch",
        server_default="pending_dispatch",
        nullable=False,
    )
    destination_address: Mapped[str] = mapped_column(Text, nullable=False)
    delivery_contact_name: Mapped[str | None] = mapped_column(
        String(150),
        nullable=True,
    )
    delivery_contact_phone: Mapped[str | None] = mapped_column(
        String(30),
        nullable=True,
    )
    transport_method: Mapped[str | None] = mapped_column(String(60), nullable=True)
    carrier_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    vehicle_registration: Mapped[str | None] = mapped_column(
        String(40),
        nullable=True,
    )
    delivery_instructions: Mapped[str | None] = mapped_column(Text, nullable=True)
    driver_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    operator_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    scheduled_dispatch_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    scheduled_delivery_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    scheduled_collection_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    dispatched_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    delivered_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    collected_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    returned_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    created_by: Mapped[int] = mapped_column(
        ForeignKey(
            "users.id",
            name="fk_mobilizations_created_by",
            ondelete="RESTRICT",
        ),
        nullable=False,
    )
    updated_by: Mapped[int] = mapped_column(
        ForeignKey(
            "users.id",
            name="fk_mobilizations_updated_by",
            ondelete="RESTRICT",
        ),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )
    booking: Mapped["Booking"] = relationship(back_populates="mobilization")
    creator: Mapped["User"] = relationship(foreign_keys=[created_by])
    updater: Mapped["User"] = relationship(foreign_keys=[updated_by])
    delivery_inspection: Mapped["MobilizationInspection | None"] = relationship(
        "MobilizationInspection",
        primaryjoin=(
            "and_(Mobilization.delivery_inspection_id == "
            "MobilizationInspection.id, Mobilization.id == "
            "MobilizationInspection.mobilization_id)"
        ),
        foreign_keys="[Mobilization.delivery_inspection_id]",
        uselist=False,
    )
    inspections: Mapped[list["MobilizationInspection"]] = relationship(
        back_populates="mobilization",
        foreign_keys="MobilizationInspection.mobilization_id",
        order_by="MobilizationInspection.inspected_at",
    )
    status_events: Mapped[list["MobilizationStatusEvent"]] = relationship(
        back_populates="mobilization",
        order_by="MobilizationStatusEvent.created_at",
    )
    customer_acknowledgments: Mapped[list["MobilizationAcknowledgment"]] = (
        relationship(
            back_populates="mobilization",
            order_by="MobilizationAcknowledgment.acknowledged_at",
        )
    )
    documents: Mapped[list["Document"]] = relationship(
        back_populates="mobilization",
        primaryjoin=(
            "and_(Mobilization.id == foreign(Document.mobilization_id), "
            "Mobilization.booking_id == foreign(Document.booking_id))"
        ),
        foreign_keys="[Document.mobilization_id, Document.booking_id]",
        overlaps="booking,documents",
    )


class MobilizationInspection(Base):
    """A dispatch, delivery, or return condition inspection."""

    __tablename__ = "mobilization_inspections"
    __table_args__ = (
        CheckConstraint(
            "inspection_type IN ('dispatch', 'delivery', 'return')",
            name="ck_mobilization_inspections_type",
        ),
        CheckConstraint(
            "result IN ('pass', 'issues_found')",
            name="ck_mobilization_inspections_result",
        ),
        CheckConstraint(
            "proposed_damage_charge >= 0 AND proposed_other_charge >= 0",
            name="ck_mobilization_inspections_nonnegative_charges",
        ),
        CheckConstraint(
            "inspection_type = 'return' OR "
            "(proposed_damage_charge = 0 AND proposed_other_charge = 0)",
            name="ck_mobilization_inspections_return_charges_only",
        ),
        UniqueConstraint(
            "id",
            "mobilization_id",
            name="uq_mobilization_inspections_id_mobilization_id",
        ),
        Index(
            "uq_mobilization_inspections_idempotency_key",
            "mobilization_id",
            "inspection_type",
            "idempotency_key",
            unique=True,
        ),
        Index(
            "ix_mobilization_inspections_mobilization_type_inspected_at",
            "mobilization_id",
            "inspection_type",
            "inspected_at",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    mobilization_id: Mapped[int] = mapped_column(
        ForeignKey(
            "mobilizations.id",
            name="fk_mobilization_inspections_mobilization_id",
            ondelete="RESTRICT",
        ),
        nullable=False,
    )
    inspection_type: Mapped[str] = mapped_column(String(20), nullable=False)
    idempotency_key: Mapped[str | None] = mapped_column(String(128), nullable=True)
    result: Mapped[str] = mapped_column(String(20), nullable=False)
    observations: Mapped[str | None] = mapped_column(Text, nullable=True)
    proposed_damage_charge: Mapped[Decimal] = mapped_column(
        Numeric(14, 2),
        default=Decimal("0.00"),
        server_default="0.00",
        nullable=False,
    )
    proposed_other_charge: Mapped[Decimal] = mapped_column(
        Numeric(14, 2),
        default=Decimal("0.00"),
        server_default="0.00",
        nullable=False,
    )
    inspected_by: Mapped[int] = mapped_column(
        ForeignKey(
            "users.id",
            name="fk_mobilization_inspections_inspected_by",
            ondelete="RESTRICT",
        ),
        nullable=False,
    )
    inspected_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    mobilization: Mapped["Mobilization"] = relationship(
        back_populates="inspections",
        foreign_keys=[mobilization_id],
    )
    inspector: Mapped["User"] = relationship()
    checklist_items: Mapped[list["MobilizationChecklistItem"]] = relationship(
        back_populates="inspection",
        order_by="MobilizationChecklistItem.item_code",
    )
    documents: Mapped[list["Document"]] = relationship(
        back_populates="inspection",
        primaryjoin=(
            "and_(MobilizationInspection.id == foreign(Document.inspection_id), "
            "MobilizationInspection.mobilization_id == "
            "foreign(Document.mobilization_id))"
        ),
        foreign_keys="[Document.inspection_id, Document.mobilization_id]",
        overlaps="documents,mobilization",
    )


class MobilizationChecklistItem(Base):
    """One result in an inspection checklist."""

    __tablename__ = "mobilization_checklist_items"
    __table_args__ = (
        CheckConstraint(
            "length(trim(item_code)) > 0 AND length(trim(label)) > 0",
            name="ck_mobilization_checklist_items_required_text",
        ),
        CheckConstraint(
            "result IN ('pending', 'pass', 'fail', 'not_applicable')",
            name="ck_mobilization_checklist_items_result",
        ),
        CheckConstraint(
            "(result = 'pending' AND checked_by IS NULL AND checked_at IS NULL) "
            "OR (result <> 'pending' AND checked_by IS NOT NULL "
            "AND checked_at IS NOT NULL)",
            name="ck_mobilization_checklist_items_checked_metadata",
        ),
        CheckConstraint(
            "result <> 'fail' OR length(trim(coalesce(notes, ''))) > 0",
            name="ck_mobilization_checklist_items_failure_notes",
        ),
        UniqueConstraint(
            "inspection_id",
            "item_code",
            name="uq_mobilization_checklist_items_inspection_item",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    inspection_id: Mapped[int] = mapped_column(
        ForeignKey(
            "mobilization_inspections.id",
            name="fk_mobilization_checklist_items_inspection_id",
            ondelete="RESTRICT",
        ),
        nullable=False,
    )
    item_code: Mapped[str] = mapped_column(String(80), nullable=False)
    label: Mapped[str] = mapped_column(String(255), nullable=False)
    result: Mapped[str] = mapped_column(
        String(20),
        default="pending",
        server_default="pending",
        nullable=False,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    checked_by: Mapped[int | None] = mapped_column(
        ForeignKey(
            "users.id",
            name="fk_mobilization_checklist_items_checked_by",
            ondelete="RESTRICT",
        ),
        nullable=True,
    )
    checked_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    inspection: Mapped["MobilizationInspection"] = relationship(
        back_populates="checklist_items",
    )
    checker: Mapped["User | None"] = relationship()


class MobilizationStatusEvent(Base):
    """Append-only record of a mobilization status transition."""

    __tablename__ = "mobilization_status_events"
    __table_args__ = (
        CheckConstraint(
            "previous_status IS NULL OR previous_status IN "
            "('pending_dispatch', 'dispatched', 'delivered', "
            "'return_scheduled', 'collected', 'returned', 'cancelled')",
            name="ck_mobilization_status_events_previous_status",
        ),
        CheckConstraint(
            "status IN ('pending_dispatch', 'dispatched', 'delivered', "
            "'return_scheduled', 'collected', 'returned', 'cancelled')",
            name="ck_mobilization_status_events_status",
        ),
        CheckConstraint(
            "previous_status IS NULL OR previous_status <> status",
            name="ck_mobilization_status_events_status_changed",
        ),
        Index(
            "ix_mobilization_status_events_mobilization_created_at",
            "mobilization_id",
            "created_at",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    mobilization_id: Mapped[int] = mapped_column(
        ForeignKey(
            "mobilizations.id",
            name="fk_mobilization_status_events_mobilization_id",
            ondelete="RESTRICT",
        ),
        nullable=False,
    )
    previous_status: Mapped[str | None] = mapped_column(String(30), nullable=True)
    status: Mapped[str] = mapped_column(String(30), nullable=False)
    note: Mapped[str | None] = mapped_column(Text, nullable=True)
    actor_user_id: Mapped[int] = mapped_column(
        ForeignKey(
            "users.id",
            name="fk_mobilization_status_events_actor_user_id",
            ondelete="RESTRICT",
        ),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    mobilization: Mapped["Mobilization"] = relationship(
        back_populates="status_events",
    )
    actor: Mapped["User"] = relationship()


class MobilizationAcknowledgment(Base):
    """Authenticated customer acknowledgment of equipment delivery."""

    __tablename__ = "mobilization_acknowledgments"
    __table_args__ = (
        CheckConstraint(
            "outcome IN ('received', 'received_with_issues')",
            name="ck_mobilization_acknowledgments_outcome",
        ),
        CheckConstraint(
            "outcome <> 'received_with_issues' "
            "OR length(trim(coalesce(comment, ''))) > 0",
            name="ck_mobilization_acknowledgments_issue_comment",
        ),
        ForeignKeyConstraint(
            ["inspection_id", "mobilization_id"],
            [
                "mobilization_inspections.id",
                "mobilization_inspections.mobilization_id",
            ],
            name="fk_mobilization_acknowledgments_inspection_mobilization",
            ondelete="RESTRICT",
        ),
        UniqueConstraint(
            "inspection_id",
            name="uq_mobilization_acknowledgments_inspection_id",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    inspection_id: Mapped[int] = mapped_column(Integer, nullable=False)
    mobilization_id: Mapped[int] = mapped_column(
        ForeignKey(
            "mobilizations.id",
            name="fk_mobilization_acknowledgments_mobilization_id",
            ondelete="RESTRICT",
        ),
        nullable=False,
    )
    acknowledged_by: Mapped[int] = mapped_column(
        ForeignKey(
            "users.id",
            name="fk_mobilization_acknowledgments_acknowledged_by",
            ondelete="RESTRICT",
        ),
        nullable=False,
    )
    outcome: Mapped[str] = mapped_column(String(30), nullable=False)
    comment: Mapped[str | None] = mapped_column(Text, nullable=True)
    acknowledged_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    mobilization: Mapped["Mobilization"] = relationship(
        back_populates="customer_acknowledgments",
    )
    customer: Mapped["User"] = relationship()


class Contract(Base):
    """A rental contract created from one approved booking."""

    __tablename__ = "contracts"
    __table_args__ = (
        CheckConstraint(
            "status IN ('Draft', 'Active', 'Expired', 'Cancelled')",
            name="ck_contracts_status",
        ),
        UniqueConstraint("contract_number", name="uq_contracts_contract_number"),
        UniqueConstraint("booking_id", name="uq_contracts_booking_id"),
        Index("ix_contracts_status_created_at", "status", "created_at"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    contract_number: Mapped[str] = mapped_column(String(40), nullable=False)
    booking_id: Mapped[int] = mapped_column(
        ForeignKey("bookings.id", ondelete="RESTRICT"),
        nullable=False,
    )
    status: Mapped[str] = mapped_column(
        String(20),
        default="Draft",
        server_default="Draft",
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    booking: Mapped["Booking"] = relationship(back_populates="contract")


class Quotation(Base):
    """A price quotation for a customer's future equipment rental."""

    __tablename__ = "quotations"
    __table_args__ = (
        CheckConstraint(
            "status IN ('Draft', 'Sent', 'Accepted', 'Rejected')",
            name="ck_quotations_status",
        ),
        CheckConstraint(
            "rental_end_date > rental_start_date",
            name="ck_quotations_rental_dates",
        ),
        CheckConstraint(
            "estimated_delivery_date IS NULL OR "
            "estimated_delivery_date <= rental_end_date",
            name="ck_quotations_estimated_delivery_by_rental_end",
        ),
        CheckConstraint("daily_rate > 0", name="ck_quotations_daily_rate"),
        CheckConstraint("rental_days > 0", name="ck_quotations_rental_days"),
        CheckConstraint(
            "rental_days = rental_end_date - rental_start_date",
            name="ck_quotations_rental_days_match_dates",
        ).ddl_if(dialect="postgresql"),
        CheckConstraint(
            "rental_days = CAST("
            "julianday(rental_end_date) - julianday(rental_start_date) AS INTEGER"
            ")",
            name="ck_quotations_rental_days_match_dates",
        ).ddl_if(dialect="sqlite"),
        CheckConstraint(
            "ROUND(rental_subtotal, 2) = ROUND(daily_rate * rental_days, 2)",
            name="ck_quotations_rental_subtotal_calculation",
        ),
        CheckConstraint(
            "rental_subtotal >= 0 AND transportation_charge >= 0 "
            "AND mobilization_charge >= 0 AND other_charges >= 0 "
            "AND discount >= 0 AND total_amount >= 0",
            name="ck_quotations_nonnegative_amounts",
        ),
        CheckConstraint(
            "discount <= rental_subtotal + transportation_charge "
            "+ mobilization_charge + other_charges",
            name="ck_quotations_discount_limit",
        ),
        CheckConstraint(
            "ROUND(total_amount, 2) = ROUND(rental_subtotal "
            "+ transportation_charge + mobilization_charge "
            "+ other_charges - discount, 2)",
            name="ck_quotations_total_calculation",
        ),
        UniqueConstraint("quotation_number", name="uq_quotations_quotation_number"),
        Index("ix_quotations_customer_created_at", "customer_id", "created_at"),
        Index("ix_quotations_equipment_created_at", "equipment_id", "created_at"),
        Index("ix_quotations_status_created_at", "status", "created_at"),
        Index("uq_quotations_booking_id", "booking_id", unique=True),
        Index("uq_quotations_rental_request_id", "rental_request_id", unique=True),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    quotation_number: Mapped[str] = mapped_column(String(40), nullable=False)
    customer_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    equipment_id: Mapped[int | None] = mapped_column(
        ForeignKey("equipment.id", ondelete="RESTRICT"),
        nullable=True,
    )
    booking_id: Mapped[int | None] = mapped_column(
        ForeignKey("bookings.id", ondelete="RESTRICT"),
        nullable=True,
    )
    rental_request_id: Mapped[int | None] = mapped_column(
        ForeignKey("rental_requests.id", ondelete="RESTRICT"),
        nullable=True,
    )
    rental_start_date: Mapped[date] = mapped_column(Date, nullable=False)
    rental_end_date: Mapped[date] = mapped_column(Date, nullable=False)
    estimated_delivery_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    daily_rate: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    rental_days: Mapped[int] = mapped_column(Integer, nullable=False)
    rental_subtotal: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    transportation_charge: Mapped[Decimal] = mapped_column(
        Numeric(14, 2),
        default=Decimal("0.00"),
        server_default="0.00",
        nullable=False,
    )
    mobilization_charge: Mapped[Decimal] = mapped_column(
        Numeric(14, 2),
        default=Decimal("0.00"),
        server_default="0.00",
        nullable=False,
    )
    other_charges: Mapped[Decimal] = mapped_column(
        Numeric(14, 2),
        default=Decimal("0.00"),
        server_default="0.00",
        nullable=False,
    )
    discount: Mapped[Decimal] = mapped_column(
        Numeric(14, 2),
        default=Decimal("0.00"),
        server_default="0.00",
        nullable=False,
    )
    total_amount: Mapped[Decimal] = mapped_column(Numeric(14, 2), nullable=False)
    status: Mapped[str] = mapped_column(
        String(20),
        default="Draft",
        server_default="Draft",
        nullable=False,
    )
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    customer: Mapped["User"] = relationship(back_populates="quotations")
    equipment: Mapped["Equipment | None"] = relationship(back_populates="quotations")
    booking: Mapped["Booking | None"] = relationship(back_populates="quotations")
    rental_request: Mapped["RentalRequest | None"] = relationship(
        back_populates="quotation"
    )


class Notification(Base):
    """A persistent customer booking update or rental reminder."""

    __tablename__ = "notifications"
    __table_args__ = (
        CheckConstraint(
            "booking_status IN ('approved', 'rejected', 'completed', "
            "'cancellation_approved', 'cancellation_rejected', "
            "'rental_request_approved', 'rental_request_rejected', "
            "'rental_request_quotation_sent', "
            "'estimated_delivery_changed', "
            "'delivery_reminder', 'rental_start_reminder', "
            "'return_tomorrow_reminder', 'return_due_today_reminder', "
            "'return_overdue_reminder')",
            name="ck_notifications_booking_status",
        ),
        CheckConstraint(
            "(booking_id IS NOT NULL AND rental_request_id IS NULL) OR "
            "(booking_id IS NULL AND rental_request_id IS NOT NULL)",
            name="ck_notifications_booking_or_rental_request",
        ),
        Index(
            "uq_notifications_booking_reminder_type",
            "booking_id",
            "booking_status",
            unique=True,
            postgresql_where=text(
                "booking_status IN ('delivery_reminder', 'rental_start_reminder', "
                "'return_tomorrow_reminder', 'return_due_today_reminder', "
                "'return_overdue_reminder')"
            ),
            sqlite_where=text(
                "booking_status IN ('delivery_reminder', 'rental_start_reminder', "
                "'return_tomorrow_reminder', 'return_due_today_reminder', "
                "'return_overdue_reminder')"
            ),
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    customer_id: Mapped[int] = mapped_column(
        ForeignKey("users.id"), nullable=False, index=True
    )
    booking_id: Mapped[int | None] = mapped_column(
        ForeignKey("bookings.id"), nullable=True
    )
    rental_request_id: Mapped[int | None] = mapped_column(
        ForeignKey("rental_requests.id", ondelete="RESTRICT"), nullable=True
    )
    booking_status: Mapped[str] = mapped_column(String(30), nullable=False)
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    is_read: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=false(), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    customer: Mapped["User"] = relationship(back_populates="notifications")
    booking: Mapped["Booking | None"] = relationship(back_populates="notifications")
    rental_request: Mapped["RentalRequest | None"] = relationship(
        back_populates="notifications"
    )


class SupportRequest(Base):
    """A support request submitted by a customer."""

    __tablename__ = "support_requests"
    __table_args__ = (
        CheckConstraint(
            "category IN ('Equipment rental', 'Booking or cancellation', "
            "'Payment or invoice', 'Equipment problem', 'Other question')",
            name="ck_support_requests_category",
        ),
        CheckConstraint(
            "status IN ('Open', 'In Progress', 'Resolved', 'Closed')",
            name="ck_support_requests_status",
        ),
        CheckConstraint("length(trim(subject)) > 0", name="ck_support_requests_subject"),
        CheckConstraint("length(trim(message)) > 0", name="ck_support_requests_message"),
        Index(
            "ix_support_requests_customer_created_at",
            "customer_id",
            "created_at",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    request_number: Mapped[str] = mapped_column(String(32), unique=True, nullable=False)
    customer_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    subject: Mapped[str] = mapped_column(String(100), nullable=False)
    category: Mapped[str] = mapped_column(String(40), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(
        String(20),
        default="Open",
        server_default="Open",
        nullable=False,
    )
    admin_response: Mapped[str | None] = mapped_column(Text, nullable=True)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    customer: Mapped["User"] = relationship(back_populates="support_requests")


class AdminNotification(Base):
    """A persistent alert delivered to an administrator."""

    __tablename__ = "admin_notifications"
    __table_args__ = (
        Index(
            "uq_admin_notifications_admin_event_key",
            "admin_id",
            "event_key",
            unique=True,
        ),
        Index(
            "ix_admin_notifications_admin_id_created_at",
            "admin_id",
            "created_at",
        ),
    )

    event_key: Mapped[str | None] = mapped_column(
        String(200), nullable=True
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    admin_id: Mapped[int] = mapped_column(ForeignKey("users.id"), nullable=False)
    booking_id: Mapped[int | None] = mapped_column(
        ForeignKey("bookings.id"), nullable=True
    )
    event_type: Mapped[str] = mapped_column(String(40), nullable=False)
    title: Mapped[str] = mapped_column(String(180), nullable=False)
    message: Mapped[str] = mapped_column(Text, nullable=False)
    is_read: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=false(), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )


class Payment(Base):
    """A payment record associated with a booking."""

    __tablename__ = "payments"
    __table_args__ = (
        Index("uq_payments_idempotency_key", "idempotency_key", unique=True),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    booking_id: Mapped[int] = mapped_column(ForeignKey("bookings.id"), nullable=False)
    amount: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    payment_method: Mapped[str] = mapped_column(String(40), nullable=False)
    payment_status: Mapped[str] = mapped_column(
        String(30), default="pending", nullable=False
    )
    transaction_reference: Mapped[str | None] = mapped_column(
        String(150), nullable=True
    )
    idempotency_key: Mapped[str | None] = mapped_column(String(128), nullable=True)
    paid_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    booking: Mapped["Booking"] = relationship(back_populates="payments")


class Document(Base):
    """Private file metadata attached to a customer booking."""

    __tablename__ = "documents"
    __table_args__ = (
        CheckConstraint(
            "document_type IN ('agreement', 'booking_confirmation', 'quotation', "
            "'invoice', 'delivery', 'return', 'identity', 'insurance', 'permit', "
            "'other', 'dispatch_photo', 'delivery_photo', 'return_photo', "
            "'equipment_insurance', 'fahas_certificate', 'tuv_certificate', "
            "'muroor_registration')",
            name="ck_documents_document_type",
        ),
        CheckConstraint(
            "document_status IN ('uploaded', 'under_review', 'approved', "
            "'rejected', 'issued', 'archived')",
            name="ck_documents_document_status",
        ),
        CheckConstraint(
            "file_size > 0 AND file_size <= 10485760",
            name="ck_documents_file_size",
        ),
        CheckConstraint(
            "inspection_id IS NULL OR mobilization_id IS NOT NULL",
            name="ck_documents_inspection_requires_mobilization",
        ),
        CheckConstraint(
            "booking_id IS NOT NULL OR rental_request_id IS NOT NULL",
            name="ck_documents_booking_or_rental_request",
        ),
        ForeignKeyConstraint(
            ["mobilization_id", "booking_id"],
            ["mobilizations.id", "mobilizations.booking_id"],
            name="fk_documents_mobilization_booking",
            ondelete="RESTRICT",
        ),
        ForeignKeyConstraint(
            ["inspection_id", "mobilization_id"],
            [
                "mobilization_inspections.id",
                "mobilization_inspections.mobilization_id",
            ],
            name="fk_documents_inspection_mobilization",
            ondelete="RESTRICT",
        ),
        Index(
            "ix_documents_booking_created_at",
            "booking_id",
            "created_at",
        ),
        Index(
            "ix_documents_rental_request_created_at",
            "rental_request_id",
            "created_at",
        ),
        Index(
            "ix_documents_mobilization_created_at",
            "mobilization_id",
            "created_at",
        ),
        Index(
            "uq_documents_storage_filename",
            "storage_filename",
            unique=True,
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    booking_id: Mapped[int | None] = mapped_column(
        ForeignKey("bookings.id", ondelete="RESTRICT"),
        nullable=True,
    )
    rental_request_id: Mapped[int | None] = mapped_column(
        ForeignKey("rental_requests.id", ondelete="RESTRICT"),
        nullable=True,
    )
    mobilization_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    inspection_id: Mapped[int | None] = mapped_column(Integer, nullable=True)
    document_type: Mapped[str] = mapped_column(String(40), nullable=False)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    storage_filename: Mapped[str] = mapped_column(String(80), nullable=False)
    content_type: Mapped[str] = mapped_column(String(100), nullable=False)
    file_size: Mapped[int] = mapped_column(Integer, nullable=False)
    uploader_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )
    is_official: Mapped[bool] = mapped_column(
        Boolean,
        default=False,
        server_default=false(),
        nullable=False,
    )
    issued_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )
    document_status: Mapped[str] = mapped_column(
        String(30),
        default="uploaded",
        server_default="uploaded",
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    booking: Mapped["Booking | None"] = relationship(
        back_populates="documents",
        foreign_keys=[booking_id],
        overlaps="documents",
    )
    rental_request: Mapped["RentalRequest | None"] = relationship(
        back_populates="documents",
        foreign_keys=[rental_request_id],
    )
    mobilization: Mapped["Mobilization | None"] = relationship(
        back_populates="documents",
        primaryjoin=(
            "and_(Mobilization.id == foreign(Document.mobilization_id), "
            "Mobilization.booking_id == foreign(Document.booking_id))"
        ),
        foreign_keys="[Document.mobilization_id, Document.booking_id]",
        overlaps="booking,documents",
    )
    inspection: Mapped["MobilizationInspection | None"] = relationship(
        back_populates="documents",
        primaryjoin=(
            "and_(MobilizationInspection.id == foreign(Document.inspection_id), "
            "MobilizationInspection.mobilization_id == "
            "foreign(Document.mobilization_id))"
        ),
        foreign_keys="[Document.inspection_id, Document.mobilization_id]",
        overlaps="documents,mobilization",
    )
    uploader: Mapped["User"] = relationship(
        back_populates="documents_uploaded",
        foreign_keys=[uploader_id],
    )


class EquipmentDocument(Base):
    """Private Admin-managed documents attached to a physical equipment unit."""

    __tablename__ = "equipment_documents"
    __table_args__ = (
        CheckConstraint(
            "document_type IN ('insurance_certificate', 'safety_inspection_certificate', "
            "'registration_certificate', 'purchase_invoice', 'ownership_document', "
            "'maintenance_service_record', 'other_supporting_document')",
            name="ck_equipment_documents_type",
        ),
        CheckConstraint(
            "customer_visibility IN ('private', 'customer_approved')",
            name="ck_equipment_documents_visibility",
        ),
        CheckConstraint("file_size > 0 AND file_size <= 10485760", name="ck_equipment_documents_size"),
        Index("ix_equipment_documents_equipment_created", "equipment_id", "created_at"),
        Index("uq_equipment_documents_storage_filename", "storage_filename", unique=True),
        Index(
            "uq_equipment_documents_demo_type",
            "equipment_id",
            "document_type",
            unique=True,
            sqlite_where=text("is_demo = 1"),
            postgresql_where=text("is_demo = TRUE"),
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    equipment_id: Mapped[int] = mapped_column(
        ForeignKey("equipment.id", ondelete="RESTRICT"), nullable=False
    )
    document_type: Mapped[str] = mapped_column(String(40), nullable=False)
    original_filename: Mapped[str] = mapped_column(String(255), nullable=False)
    storage_filename: Mapped[str] = mapped_column(String(80), nullable=False)
    content_type: Mapped[str] = mapped_column(String(100), nullable=False)
    file_size: Mapped[int] = mapped_column(Integer, nullable=False)
    customer_visibility: Mapped[str] = mapped_column(
        String(30), default="private", server_default="private", nullable=False
    )
    is_demo: Mapped[bool] = mapped_column(
        Boolean, default=False, server_default=false(), nullable=False
    )
    uploader_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    equipment: Mapped["Equipment"] = relationship(back_populates="equipment_documents")
    uploader: Mapped["User"] = relationship(foreign_keys=[uploader_id])


class EquipmentCatalogue(Base):
    """A master catalogue of equipment types. Independent of rental inventory."""

    __tablename__ = "equipment_catalogue"
    __table_args__ = (
        CheckConstraint(
            "equipment_size IS NULL OR equipment_size IN ('Small', 'Medium', 'Large')",
            name="ck_equipment_catalogue_size",
        ),
        UniqueConstraint("name", name="uq_equipment_catalogue_name"),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    name: Mapped[str] = mapped_column(String(150), nullable=False)
    category: Mapped[str] = mapped_column(String(100), nullable=False)
    equipment_size: Mapped[str | None] = mapped_column(String(20), nullable=True)
    description: Mapped[str | None] = mapped_column(Text, nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default=true(), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    rental_listing: Mapped["RentalListing | None"] = relationship(
        back_populates="catalogue_entry",
        uselist=False,
    )


class RentalListing(Base):
    """Priced, customer-visible type listing, independent of physical stock."""

    __tablename__ = "rental_listings"
    __table_args__ = (
        CheckConstraint(
            "daily_rate IS NULL OR daily_rate > 0",
            name="ck_rental_listings_daily_rate_positive",
        ),
        UniqueConstraint(
            "catalogue_entry_id",
            name="uq_rental_listings_catalogue_entry_id",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    catalogue_entry_id: Mapped[int] = mapped_column(
        ForeignKey(
            "equipment_catalogue.id",
            ondelete="RESTRICT",
            name="fk_rental_listings_catalogue_entry",
        ),
        nullable=False,
    )
    daily_rate: Mapped[Decimal | None] = mapped_column(Numeric(12, 2), nullable=True)
    image_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    is_active: Mapped[bool] = mapped_column(
        Boolean, default=True, server_default=true(), nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    catalogue_entry: Mapped["EquipmentCatalogue"] = relationship(
        back_populates="rental_listing"
    )
    physical_units: Mapped[list["RentalListingEquipment"]] = relationship(
        back_populates="rental_listing",
        cascade="all, delete-orphan",
    )
    requests: Mapped[list["RentalRequest"]] = relationship(back_populates="rental_listing")
    bookings: Mapped[list["Booking"]] = relationship(back_populates="rental_listing")


class RentalListingEquipment(Base):
    """Explicit association from a listing type to a real physical unit."""

    __tablename__ = "rental_listing_equipment"
    __table_args__ = (
        Index("ix_rental_listing_equipment_listing_id", "rental_listing_id"),
    )

    equipment_id: Mapped[int] = mapped_column(
        ForeignKey(
            "equipment.id",
            ondelete="RESTRICT",
            name="fk_rental_listing_equipment_unit",
        ),
        primary_key=True,
    )
    rental_listing_id: Mapped[int] = mapped_column(
        ForeignKey(
            "rental_listings.id",
            ondelete="RESTRICT",
            name="fk_rental_listing_equipment_listing",
        ),
        nullable=False,
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    equipment: Mapped["Equipment"] = relationship(back_populates="rental_listing_link")
    rental_listing: Mapped["RentalListing"] = relationship(back_populates="physical_units")


class RentalRequest(Base):
    """Unconfirmed customer inquiry for a listing without verified stock/rate."""

    __tablename__ = "rental_requests"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'in_review', 'approved', 'quotation_sent', 'rejected', "
            "'confirmed', 'closed', 'declined', 'cancelled')",
            name="ck_rental_requests_status",
        ),
        CheckConstraint(
            "end_date > start_date",
            name="ck_rental_requests_date_order",
        ),
        CheckConstraint(
            "daily_rate_at_request IS NULL OR daily_rate_at_request > 0",
            name="ck_rental_requests_rate_positive",
        ),
        Index("ix_rental_requests_status_created_at", "status", "created_at"),
        Index("uq_rental_requests_request_key", "request_key", unique=True),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    customer_id: Mapped[int] = mapped_column(
        ForeignKey(
            "users.id",
            ondelete="RESTRICT",
            name="fk_rental_requests_customer",
        ),
        nullable=False,
    )
    rental_listing_id: Mapped[int] = mapped_column(
        ForeignKey(
            "rental_listings.id",
            ondelete="RESTRICT",
            name="fk_rental_requests_listing",
        ),
        nullable=False,
    )
    start_date: Mapped[date] = mapped_column(Date, nullable=False)
    end_date: Mapped[date] = mapped_column(Date, nullable=False)
    delivery_address: Mapped[str | None] = mapped_column(Text, nullable=True)
    notes: Mapped[str | None] = mapped_column(Text, nullable=True)
    request_key: Mapped[str | None] = mapped_column(String(100), nullable=True)
    customer_confirmed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True
    )
    daily_rate_at_request: Mapped[Decimal | None] = mapped_column(
        Numeric(12, 2), nullable=True
    )
    status: Mapped[str] = mapped_column(
        String(20), default="pending", server_default="pending", nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now(), nullable=False
    )

    customer: Mapped["User"] = relationship()
    rental_listing: Mapped["RentalListing"] = relationship(back_populates="requests")
    booking: Mapped["Booking | None"] = relationship(back_populates="rental_request", uselist=False)
    notifications: Mapped[list["Notification"]] = relationship(
        back_populates="rental_request"
    )
    documents: Mapped[list["Document"]] = relationship(
        back_populates="rental_request",
        foreign_keys="Document.rental_request_id",
    )
    quotation: Mapped["Quotation | None"] = relationship(
        back_populates="rental_request",
        uselist=False,
    )


class Maintenance(Base):
    """A service or repair record for a piece of equipment."""

    __tablename__ = "maintenance"
    __table_args__ = (
        CheckConstraint(
            "operating_hours IS NULL OR operating_hours >= 0",
            name="ck_maintenance_operating_hours_nonnegative",
        ),
        CheckConstraint(
            "next_service_date IS NULL OR next_service_date >= maintenance_date",
            name="ck_maintenance_next_service_date",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    equipment_id: Mapped[int] = mapped_column(
        ForeignKey("equipment.id"), nullable=False
    )
    maintenance_type: Mapped[str] = mapped_column(String(40), nullable=False)
    description: Mapped[str] = mapped_column(Text, nullable=False)
    maintenance_date: Mapped[date] = mapped_column(Date, nullable=False)
    cost: Mapped[Decimal] = mapped_column(Numeric(12, 2), nullable=False)
    operating_hours: Mapped[Decimal | None] = mapped_column(
        Numeric(10, 1), nullable=True
    )
    next_service_date: Mapped[date | None] = mapped_column(Date, nullable=True)
    service_personnel: Mapped[str | None] = mapped_column(String(150), nullable=True)
    maintenance_status: Mapped[str] = mapped_column(
        String(30), default="scheduled", nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    equipment: Mapped["Equipment"] = relationship(back_populates="maintenance_records")


class BreakdownReport(Base):
    """A reported equipment failure and its service assignment lifecycle."""

    __tablename__ = "equipment_breakdown_reports"
    __table_args__ = (
        Index(
            "ix_equipment_breakdown_reports_equipment_date",
            "equipment_id",
            "reported_at",
        ),
        CheckConstraint(
            "status IN ('reported', 'assigned', 'in_progress', 'resolved', 'cancelled')",
            name="ck_equipment_breakdown_reports_status",
        ),
        CheckConstraint(
            "length(trim(incident_description)) > 0",
            name="ck_equipment_breakdown_reports_description",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    equipment_id: Mapped[int] = mapped_column(
        ForeignKey(
            "equipment.id",
            ondelete="RESTRICT",
            name="fk_equipment_breakdown_reports_equipment",
        ),
        nullable=False,
    )
    incident_description: Mapped[str] = mapped_column(Text, nullable=False)
    reported_at: Mapped[date] = mapped_column(Date, nullable=False)
    assigned_service_personnel: Mapped[str | None] = mapped_column(
        String(150), nullable=True
    )
    status: Mapped[str] = mapped_column(
        String(30), default="reported", nullable=False
    )
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )

    equipment: Mapped["Equipment"] = relationship(back_populates="breakdown_reports")

class EquipmentUsageLog(Base):
    """Daily equipment usage recorded against an actual rental booking."""

    __tablename__ = "equipment_usage_logs"
    __table_args__ = (
        CheckConstraint(
            "idle_hours >= 0",
            name="ck_equipment_usage_idle_hours_nonnegative",
        ),
        CheckConstraint(
            "breakdown_hours >= 0",
            name="ck_equipment_usage_breakdown_hours_nonnegative",
        ),
        CheckConstraint(
            "fuel_liters >= 0",
            name="ck_equipment_usage_fuel_nonnegative",
        ),
        CheckConstraint(
            "status IN ('Working', 'Idle', 'Breakdown', 'Completed')",
            name="ck_equipment_usage_status",
        ),
        Index(
            "ix_equipment_usage_booking_date",
            "booking_id",
            "work_date",
        ),
    )

    id: Mapped[int] = mapped_column(Integer, primary_key=True)

    booking_id: Mapped[int] = mapped_column(
        ForeignKey("bookings.id", ondelete="RESTRICT"),
        nullable=False,
    )

    work_date: Mapped[date] = mapped_column(Date, nullable=False)
    operator_name: Mapped[str | None] = mapped_column(String(150), nullable=True)
    site: Mapped[str | None] = mapped_column(String(250), nullable=True)

    start_time: Mapped[str] = mapped_column(String(5), nullable=False)
    end_time: Mapped[str] = mapped_column(String(5), nullable=False)

    idle_hours: Mapped[Decimal] = mapped_column(
        Numeric(6, 2), default=Decimal("0"), nullable=False
    )
    breakdown_hours: Mapped[Decimal] = mapped_column(
        Numeric(6, 2), default=Decimal("0"), nullable=False
    )
    fuel_liters: Mapped[Decimal] = mapped_column(
        Numeric(8, 2), default=Decimal("0"), nullable=False
    )

    status: Mapped[str] = mapped_column(
        String(20), default="Working", nullable=False
    )

    breakdown_note: Mapped[str | None] = mapped_column(Text, nullable=True)
    activity_notes: Mapped[str | None] = mapped_column(Text, nullable=True)

    created_by: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

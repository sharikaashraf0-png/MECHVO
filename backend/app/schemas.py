"""Pydantic request and response shapes used by the authentication API."""

from datetime import date, datetime
from decimal import Decimal
from typing import Annotated, Literal

from pydantic import (
    BaseModel,
    ConfigDict,
    EmailStr,
    Field,
    SecretStr,
    field_validator,
    model_validator,
)

from app.equipment_catalogue_constants import (
    normalize_approved_equipment_category,
    normalize_approved_equipment_name,
)


class UserRegistrationDetails(BaseModel):
    """Validated contact and credential fields shared by account-creation flows."""

    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(min_length=1, max_length=150)
    email: EmailStr
    password: SecretStr = Field(min_length=8, max_length=128)
    phone: str | None = Field(default=None, max_length=30)

    @field_validator("full_name")
    @classmethod
    def trim_full_name(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Full name is required.")
        return cleaned

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: object) -> object:
        # Save email addresses in lowercase so differently-cased versions match.
        return value.strip().lower() if isinstance(value, str) else value

    @field_validator("phone")
    @classmethod
    def clean_phone(cls, value: str | None) -> str | None:
        cleaned = value.strip() if value else None
        return cleaned or None


class UserRegister(UserRegistrationDetails):
    """Public registration data for a customer account."""

    # Admin accounts are created by the protected initial-setup command.
    role: Literal["customer"]


class UserLogin(BaseModel):
    """Email and password submitted to the login endpoint."""

    email: EmailStr
    password: SecretStr

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value


class PasswordResetRequest(BaseModel):
    """Email address submitted to request a password reset message."""

    email: EmailStr

    @field_validator("email", mode="before")
    @classmethod
    def normalize_email(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value


class PasswordResetConfirmation(BaseModel):
    """One-time reset token and matching new password values."""

    token: SecretStr = Field(min_length=1, max_length=4096)
    password: SecretStr = Field(min_length=8, max_length=128)
    confirm_password: SecretStr = Field(min_length=8, max_length=128)

    @model_validator(mode="after")
    def passwords_match(self) -> "PasswordResetConfirmation":
        if self.password.get_secret_value() != self.confirm_password.get_secret_value():
            raise ValueError("The passwords do not match.")
        return self


class UserPublic(BaseModel):
    """Safe user fields returned to the client; password fields are omitted."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: EmailStr
    phone: str | None
    role: Literal["admin", "customer"]
    is_active: bool
    created_at: datetime


class AdminCustomerRead(BaseModel):
    """Minimal customer account fields visible to authenticated Admins."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    full_name: str
    email: EmailStr
    phone: str | None
    company_name: str | None
    created_at: datetime
    is_active: bool


class CustomerProfileUpdate(BaseModel):
    """Fields a signed-in customer may change on their own profile."""

    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(min_length=1, max_length=150)
    email: EmailStr = Field(max_length=255)
    phone: str = Field(min_length=1, max_length=30)
    company_name: str | None = Field(max_length=150)
    delivery_address: str = Field(min_length=1, max_length=4000)

    @field_validator("full_name", "phone", "delivery_address")
    @classmethod
    def trim_required_profile_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("This field is required.")
        return cleaned

    @field_validator("email", mode="before")
    @classmethod
    def normalize_profile_email(cls, value: object) -> object:
        return value.strip().lower() if isinstance(value, str) else value

    @field_validator("company_name")
    @classmethod
    def clean_company_name(cls, value: str | None) -> str | None:
        cleaned = value.strip() if value else None
        return cleaned or None


class CustomerProfileRead(BaseModel):
    """Safe profile fields visible to the authenticated customer."""

    model_config = ConfigDict(from_attributes=True)

    full_name: str
    email: EmailStr
    phone: str | None
    company_name: str | None
    delivery_address: str | None


class AccessTokenResponse(BaseModel):
    """The token information returned after a successful login."""

    access_token: str
    token_type: str = "bearer"


EquipmentAvailability = Literal["available", "rented", "maintenance", "unavailable"]
EquipmentSize = Literal["Small", "Medium", "Large"]


def _normalize_equipment_size(value: object) -> object:
    if value is None or not isinstance(value, str):
        return value
    cleaned = value.strip()
    if not cleaned:
        return None
    canonical = {
        "small": "Small",
        "medium": "Medium",
        "large": "Large",
    }
    return canonical.get(cleaned.lower(), cleaned)


def _clean_optional_equipment_text(value: str | None) -> str | None:
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


class EquipmentCreate(BaseModel):
    """Fields needed to add one physical piece of MECHVO equipment."""

    owner_id: int = Field(gt=0)
    name: str = Field(min_length=1, max_length=150)
    category: str = Field(min_length=1, max_length=100)
    equipment_size: EquipmentSize | None = None
    brand: str | None = Field(default=None, max_length=100)
    model: str | None = Field(default=None, max_length=100)
    description: str | None = None
    location: str | None = Field(default=None, max_length=255)
    image_url: str | None = Field(default=None, max_length=500)
    daily_rate: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    availability_status: EquipmentAvailability = "available"

    @field_validator("equipment_size", mode="before")
    @classmethod
    def normalize_equipment_size(cls, value: object) -> object:
        return _normalize_equipment_size(value)

    @field_validator("brand", "model", "description", "location", "image_url")
    @classmethod
    def clean_optional_fields(cls, value: str | None) -> str | None:
        return _clean_optional_equipment_text(value)

    @field_validator("name", "category")
    @classmethod
    def trim_required_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("This field cannot be blank.")
        return cleaned


class EquipmentBatchCreate(BaseModel):
    """Create several separate physical equipment records from one form entry."""

    equipment: EquipmentCreate
    quantity: int = Field(gt=0)


class EquipmentUpdate(BaseModel):
    """Fields that may be changed on existing equipment (owner cannot be changed)."""

    name: str | None = Field(default=None, min_length=1, max_length=150)
    category: str | None = Field(default=None, min_length=1, max_length=100)
    equipment_size: EquipmentSize | None = None
    brand: str | None = Field(default=None, max_length=100)
    model: str | None = Field(default=None, max_length=100)
    description: str | None = None
    location: str | None = Field(default=None, max_length=255)
    image_url: str | None = Field(default=None, max_length=500)
    daily_rate: Decimal | None = Field(default=None, gt=0, max_digits=12, decimal_places=2)
    availability_status: EquipmentAvailability | None = None

    @field_validator("equipment_size", mode="before")
    @classmethod
    def normalize_equipment_size(cls, value: object) -> object:
        return _normalize_equipment_size(value)

    @field_validator("brand", "model", "description", "location", "image_url")
    @classmethod
    def clean_optional_fields(cls, value: str | None) -> str | None:
        return _clean_optional_equipment_text(value)

    @field_validator("name", "category")
    @classmethod
    def trim_required_text(cls, value: str | None) -> str | None:
        if value is None:
            return value
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("This field cannot be blank.")
        return cleaned

    @model_validator(mode="after")
    def require_at_least_one_change(self) -> "EquipmentUpdate":
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update.")
        return self


class EquipmentRead(BaseModel):
    """Public equipment details returned by the API."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    owner_id: int
    name: str
    category: str
    equipment_size: str | None
    brand: str | None
    model: str | None
    description: str | None
    location: str | None
    image_url: str | None
    daily_rate: Decimal
    availability_status: str
    rental_listing_id: int | None = None
    created_at: datetime


MaintenanceStatus = Literal["scheduled", "in_progress", "completed"]
BreakdownStatus = Literal[
    "reported", "assigned", "in_progress", "resolved", "cancelled"
]


class MaintenanceCreate(BaseModel):
    """Fields needed to schedule one database-backed service record."""

    model_config = ConfigDict(extra="forbid")

    equipment_id: int = Field(gt=0)
    maintenance_type: str = Field(min_length=1, max_length=40)
    description: str = Field(min_length=1, max_length=5000)
    maintenance_date: date
    next_service_date: date | None = None
    operating_hours: Decimal | None = Field(
        default=None, ge=0, max_digits=10, decimal_places=1
    )
    cost: Decimal = Field(ge=0, max_digits=12, decimal_places=2)
    service_personnel: str | None = Field(default=None, max_length=150)

    @field_validator("maintenance_type", "description")
    @classmethod
    def trim_required_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("This field cannot be blank.")
        return cleaned

    @field_validator("service_personnel")
    @classmethod
    def clean_service_personnel(cls, value: str | None) -> str | None:
        cleaned = value.strip() if value else None
        return cleaned or None

    @model_validator(mode="after")
    def validate_service_dates(self) -> "MaintenanceCreate":
        if (
            self.next_service_date is not None
            and self.next_service_date < self.maintenance_date
        ):
            raise ValueError("Next service date must be on or after service date.")
        return self


class MaintenanceUpdate(BaseModel):
    """Editable fields for an existing service record; status has its own route."""

    model_config = ConfigDict(extra="forbid")

    equipment_id: int | None = Field(default=None, gt=0)
    maintenance_type: str | None = Field(default=None, min_length=1, max_length=40)
    description: str | None = Field(default=None, min_length=1, max_length=5000)
    maintenance_date: date | None = None
    next_service_date: date | None = None
    operating_hours: Decimal | None = Field(
        default=None, ge=0, max_digits=10, decimal_places=1
    )
    cost: Decimal | None = Field(default=None, ge=0, max_digits=12, decimal_places=2)
    service_personnel: str | None = Field(default=None, max_length=150)

    @field_validator("maintenance_type", "description")
    @classmethod
    def trim_required_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("This field cannot be blank.")
        return cleaned

    @field_validator("service_personnel")
    @classmethod
    def clean_service_personnel(cls, value: str | None) -> str | None:
        cleaned = value.strip() if value else None
        return cleaned or None

    @model_validator(mode="after")
    def require_a_change(self) -> "MaintenanceUpdate":
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update.")
        return self


class MaintenanceStatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: MaintenanceStatus


class AdminMaintenanceRead(BaseModel):
    """Safe maintenance fields with the related equipment's public identity."""

    id: int
    equipment_id: int
    equipment_name: str
    maintenance_type: str
    description: str
    maintenance_date: date
    next_service_date: date | None
    operating_hours: Decimal | None
    cost: Decimal
    maintenance_status: str
    service_personnel: str | None
    created_at: datetime


class BreakdownReportCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    equipment_id: int = Field(gt=0)
    incident_description: str = Field(min_length=1, max_length=5000)
    reported_at: date
    assigned_service_personnel: str | None = Field(default=None, max_length=150)

    @field_validator("incident_description")
    @classmethod
    def trim_incident_description(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Incident description cannot be blank.")
        return cleaned

    @field_validator("assigned_service_personnel")
    @classmethod
    def clean_assigned_personnel(cls, value: str | None) -> str | None:
        cleaned = value.strip() if value else None
        return cleaned or None


class BreakdownReportUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    incident_description: str | None = Field(
        default=None, min_length=1, max_length=5000
    )
    reported_at: date | None = None
    assigned_service_personnel: str | None = Field(default=None, max_length=150)
    status: BreakdownStatus | None = None

    @field_validator("incident_description")
    @classmethod
    def trim_incident_description(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Incident description cannot be blank.")
        return cleaned

    @field_validator("assigned_service_personnel")
    @classmethod
    def clean_assigned_personnel(cls, value: str | None) -> str | None:
        cleaned = value.strip() if value else None
        return cleaned or None

    @model_validator(mode="after")
    def require_a_change(self) -> "BreakdownReportUpdate":
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update.")
        return self


class AdminBreakdownReportRead(BaseModel):
    """Breakdown report fields without exposing equipment-owner information."""

    id: int
    equipment_id: int
    equipment_name: str
    incident_description: str
    reported_at: date
    assigned_service_personnel: str | None
    status: str
    created_at: datetime


class BookingCreate(BaseModel):
    """Fields a customer may submit when requesting an equipment rental."""

    model_config = ConfigDict(extra="forbid")

    equipment_id: int = Field(gt=0)
    start_date: date
    end_date: date
    delivery_address: str | None = Field(default=None, max_length=2000)
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("delivery_address")
    @classmethod
    def trim_delivery_address(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Delivery address cannot be blank.")
        return cleaned

    @model_validator(mode="after")
    def validate_rental_window(self) -> "BookingCreate":
        if self.end_date <= self.start_date:
            raise ValueError("The end date must be after the start date.")
        return self


class BookingDeliveryAddressUpdate(BaseModel):
    """A customer-confirmed job-site address for an existing booking."""

    model_config = ConfigDict(extra="forbid")

    delivery_address: str = Field(min_length=1, max_length=2000)

    @field_validator("delivery_address")
    @classmethod
    def trim_delivery_address(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Delivery address cannot be blank.")
        return cleaned


BookingStatus = Literal[
    "pending",
    "approved",
    "rejected",
    "active",
    "completed",
    "cancellation_requested",
    "cancelled",
]
ContractStatus = Literal["Draft", "Active", "Expired", "Cancelled"]
QuotationStatus = Literal["Draft", "Sent", "Accepted", "Rejected"]
NotificationBookingStatus = Literal[
    "approved",
    "rejected",
    "rental_request_approved",
    "rental_request_rejected",
    "rental_request_quotation_sent",
    "estimated_delivery_changed",
    "completed",
    "cancellation_approved",
    "cancellation_rejected",
    "delivery_reminder",
    "rental_start_reminder",
    "return_tomorrow_reminder",
    "return_due_today_reminder",
    "return_overdue_reminder",
]


class BookingStatusUpdate(BaseModel):
    """Status update submitted by an authenticated administrator."""

    model_config = ConfigDict(extra="forbid")

    booking_status: BookingStatus


class BookingRead(BaseModel):
    """Safe booking details with related customer and equipment information."""

    id: int
    customer_id: int
    customer_name: str
    customer_email: EmailStr
    customer_phone: str | None
    equipment_id: int
    rental_listing_id: int | None = None
    rental_request_id: int | None = None
    notes: str | None = None
    customer_confirmation_required: bool = False
    customer_confirmed_at: datetime | None = None
    equipment_name: str
    equipment_category: str
    equipment_size: str | None
    equipment_brand: str | None
    equipment_model: str | None
    equipment_location: str | None
    image_url: str | None = None
    daily_rate: Decimal
    start_date: date
    end_date: date
    estimated_delivery_date: date | None = None
    delivery_address: str | None
    total_amount: Decimal
    booking_status: BookingStatus
    created_at: datetime


MobilizationStatus = Literal[
    "pending_dispatch",
    "dispatched",
    "delivered",
    "return_scheduled",
    "collected",
    "returned",
    "cancelled",
]


class EmptyRequest(BaseModel):
    """An empty request body that rejects client-supplied protected fields."""

    model_config = ConfigDict(extra="forbid")


class MobilizationFromBookingCreate(BaseModel):
    """Optional schedule supplied when creating a pending mobilization."""

    model_config = ConfigDict(extra="forbid")

    scheduled_delivery_at: datetime | None = None

    @field_validator("scheduled_delivery_at")
    @classmethod
    def require_timezone_on_scheduled_delivery(
        cls,
        value: datetime | None,
    ) -> datetime | None:
        if value is not None and (
            value.tzinfo is None or value.utcoffset() is None
        ):
            raise ValueError("Scheduled delivery timestamps must include a timezone.")
        return value


class MobilizationPlanUpdate(BaseModel):
    """Admin-editable planning fields; milestones and linked records are immutable."""

    model_config = ConfigDict(extra="forbid")

    delivery_contact_name: str | None = Field(default=None, max_length=150)
    delivery_contact_phone: str | None = Field(default=None, max_length=30)
    transport_method: str | None = Field(default=None, max_length=60)
    carrier_name: str | None = Field(default=None, max_length=150)
    vehicle_registration: str | None = Field(default=None, max_length=40)
    delivery_instructions: str | None = Field(default=None, max_length=4000)
    driver_name: str | None = Field(default=None, max_length=150)
    operator_name: str | None = Field(default=None, max_length=150)
    scheduled_dispatch_at: datetime | None = None
    scheduled_delivery_at: datetime | None = None
    scheduled_collection_at: datetime | None = None

    @field_validator(
        "delivery_contact_name",
        "delivery_contact_phone",
        "transport_method",
        "carrier_name",
        "vehicle_registration",
        "delivery_instructions",
        "driver_name",
        "operator_name",
    )
    @classmethod
    def trim_nonblank_planning_text(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Supplied planning text cannot be blank.")
        return cleaned

    @field_validator(
        "scheduled_dispatch_at",
        "scheduled_delivery_at",
        "scheduled_collection_at",
    )
    @classmethod
    def require_timezone_on_schedule(
        cls,
        value: datetime | None,
    ) -> datetime | None:
        if value is not None and (
            value.tzinfo is None or value.utcoffset() is None
        ):
            raise ValueError("Scheduled timestamps must include a timezone.")
        return value

    @model_validator(mode="after")
    def require_at_least_one_change(self) -> "MobilizationPlanUpdate":
        if not self.model_fields_set:
            raise ValueError("Provide at least one planning field to update.")
        return self


InspectionType = Literal["dispatch", "delivery", "return"]
InspectionResult = Literal["pass", "issues_found"]
ChecklistResult = Literal["pending", "pass", "fail", "not_applicable"]


class MobilizationChecklistItemCreate(BaseModel):
    """Checklist result supplied with a new immutable inspection record."""

    model_config = ConfigDict(extra="forbid")

    item_code: str = Field(min_length=1, max_length=80)
    label: str = Field(min_length=1, max_length=255)
    result: ChecklistResult
    notes: str | None = Field(default=None, max_length=2000)

    @field_validator("item_code", "label")
    @classmethod
    def trim_required_checklist_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Checklist item code and label cannot be blank.")
        return cleaned

    @field_validator("notes")
    @classmethod
    def trim_checklist_notes(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def require_notes_for_failed_item(self) -> "MobilizationChecklistItemCreate":
        if self.result == "fail" and not self.notes:
            raise ValueError("Failed checklist items require notes.")
        return self


class MobilizationInspectionCreate(BaseModel):
    """Common request fields for dispatch and delivery inspections."""

    model_config = ConfigDict(extra="forbid")

    result: InspectionResult
    observations: str | None = Field(default=None, max_length=5000)
    checklist_items: list[MobilizationChecklistItemCreate] = Field(
        default_factory=list,
        max_length=100,
    )

    @field_validator("observations")
    @classmethod
    def trim_observations(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def require_unique_item_codes(self) -> "MobilizationInspectionCreate":
        item_codes = [
            item.item_code.casefold()
            for item in self.checklist_items
        ]
        if len(item_codes) != len(set(item_codes)):
            raise ValueError("Checklist item codes must be unique.")
        return self


class ReturnMobilizationInspectionCreate(MobilizationInspectionCreate):
    """Return inspection fields, including return-only proposed charges."""

    proposed_damage_charge: Decimal = Field(
        default=Decimal("0.00"),
        ge=Decimal("0"),
        max_digits=14,
        decimal_places=2,
    )
    proposed_other_charge: Decimal = Field(
        default=Decimal("0.00"),
        ge=Decimal("0"),
        max_digits=14,
        decimal_places=2,
    )


class MobilizationActionRequest(BaseModel):
    """Optional note for a status action; actual timestamps are server-owned."""

    model_config = ConfigDict(extra="forbid")

    note: str | None = Field(default=None, max_length=1000)

    @field_validator("note")
    @classmethod
    def trim_action_note(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None


class DeliveryVerificationRequest(MobilizationActionRequest):
    """Explicit Admin confirmation when a delivery inspection found issues."""

    confirm_delivery_with_issues: bool = False


class ReturnScheduleRequest(MobilizationActionRequest):
    """Collection schedule confirmed while advancing to return_scheduled."""

    scheduled_collection_at: datetime

    @field_validator("scheduled_collection_at")
    @classmethod
    def require_timezone_on_collection_schedule(cls, value: datetime) -> datetime:
        if value.tzinfo is None or value.utcoffset() is None:
            raise ValueError("Scheduled collection must include a timezone.")
        return value


class AdminMobilizationCustomerRead(BaseModel):
    id: int
    full_name: str
    email: str
    phone: str | None
    company_name: str | None


class AdminMobilizationEquipmentRead(BaseModel):
    id: int
    name: str
    category: str
    brand: str | None
    model: str | None
    location: str | None
    image_url: str | None
    daily_rate: Decimal


class AdminMobilizationBookingRead(BaseModel):
    id: int
    booking_status: BookingStatus
    start_date: date
    end_date: date
    delivery_address: str | None
    total_amount: Decimal
    customer: AdminMobilizationCustomerRead
    equipment: AdminMobilizationEquipmentRead


class MobilizationStatusEventRead(BaseModel):
    id: int
    previous_status: MobilizationStatus | None
    status: MobilizationStatus
    note: str | None
    actor_user_id: int
    actor_name: str
    created_at: datetime


class MobilizationInspectorRead(BaseModel):
    id: int
    full_name: str
    email: EmailStr


class MobilizationChecklistItemRead(BaseModel):
    id: int
    inspection_id: int
    item_code: str
    label: str
    result: ChecklistResult
    notes: str | None
    checked_by: int | None
    checked_at: datetime | None
    checker: MobilizationInspectorRead | None


class AdminMobilizationInspectionRead(BaseModel):
    id: int
    mobilization_id: int
    inspection_type: InspectionType
    result: InspectionResult
    observations: str | None
    proposed_damage_charge: Decimal
    proposed_other_charge: Decimal
    inspected_by: MobilizationInspectorRead
    inspected_at: datetime
    checklist_items: list[MobilizationChecklistItemRead]


class AdminMobilizationRead(BaseModel):
    id: int
    booking_id: int
    status: MobilizationStatus
    destination_address: str
    delivery_contact_name: str | None
    delivery_contact_phone: str | None
    transport_method: str | None
    carrier_name: str | None
    vehicle_registration: str | None
    delivery_instructions: str | None
    driver_name: str | None
    operator_name: str | None
    scheduled_dispatch_at: datetime | None
    scheduled_delivery_at: datetime | None
    scheduled_collection_at: datetime | None
    dispatched_at: datetime | None
    delivered_at: datetime | None
    collected_at: datetime | None
    returned_at: datetime | None
    created_by: int
    updated_by: int
    created_at: datetime
    updated_at: datetime
    booking: AdminMobilizationBookingRead
    status_history: list[MobilizationStatusEventRead]


class CustomerMobilizationBookingRead(BaseModel):
    """Booking details safe for the owning customer."""

    model_config = ConfigDict(extra="forbid")

    booking_number: str
    equipment_name: str
    start_date: date
    end_date: date
    booking_status: BookingStatus
    customer_confirmed_at: datetime | None


class CustomerMobilizationInspectionSummary(BaseModel):
    """Minimal inspection summary without Admin observations or charges."""

    model_config = ConfigDict(extra="forbid")

    result: InspectionResult
    inspected_at: datetime


class CustomerMobilizationRead(BaseModel):
    """Tracking details safe for the customer who owns the booking."""

    model_config = ConfigDict(extra="forbid")

    id: int
    booking: CustomerMobilizationBookingRead
    status: MobilizationStatus
    created_at: datetime
    destination_address: str
    scheduled_dispatch_at: datetime | None
    scheduled_delivery_at: datetime | None
    dispatched_at: datetime | None
    delivered_at: datetime | None
    scheduled_collection_at: datetime | None
    collected_at: datetime | None
    returned_at: datetime | None
    delivery_inspection: CustomerMobilizationInspectionSummary | None
    return_inspection: CustomerMobilizationInspectionSummary | None


DeliveryAcknowledgmentOutcome = Literal["received", "received_with_issues"]


class DeliveryAcknowledgmentCreate(BaseModel):
    """Customer-provided delivery outcome and optional issue comment."""

    model_config = ConfigDict(extra="forbid")

    outcome: DeliveryAcknowledgmentOutcome
    comment: str | None = Field(default=None, max_length=2000)

    @field_validator("comment")
    @classmethod
    def trim_acknowledgment_comment(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def require_comment_for_delivery_issues(self) -> "DeliveryAcknowledgmentCreate":
        if self.outcome == "received_with_issues" and not self.comment:
            raise ValueError(
                "A comment is required when the delivery was received with issues."
            )
        return self


class CustomerDeliveryAcknowledgmentRead(BaseModel):
    """Safe confirmation of the authenticated customer's acknowledgment."""

    model_config = ConfigDict(extra="forbid")

    id: int
    mobilization_id: int
    inspection_id: int
    outcome: DeliveryAcknowledgmentOutcome
    comment: str | None
    acknowledged_at: datetime


class ContractCustomerRead(BaseModel):
    """Safe customer details linked to an Admin contract view."""

    id: int
    full_name: str
    email: EmailStr
    phone: str | None


class ContractEquipmentRead(BaseModel):
    """Safe equipment details linked to an Admin contract view."""

    id: int
    name: str
    category: str
    brand: str | None
    model: str | None
    location: str | None


class ContractBookingRead(BaseModel):
    """Booking details used as the source for a rental contract."""

    id: int
    booking_status: BookingStatus
    start_date: date
    end_date: date
    total_amount: Decimal
    customer: ContractCustomerRead
    equipment: ContractEquipmentRead


class AdminContractRead(BaseModel):
    """Contract record and safe details from its linked booking."""

    id: int
    contract_number: str
    booking_id: int
    status: ContractStatus
    created_at: datetime
    updated_at: datetime
    days_until_expiry: int
    expiry_reminder: bool
    booking: ContractBookingRead


class ContractStatusUpdate(BaseModel):
    """The only field an administrator may change on a contract."""

    model_config = ConfigDict(extra="forbid")

    status: ContractStatus


QuotationMoney = Annotated[Decimal, Field(ge=Decimal("0"), max_digits=14, decimal_places=2)]


class QuotationCreate(BaseModel):
    """Admin-submitted customer, equipment, rental dates, and optional charges."""

    model_config = ConfigDict(extra="forbid")

    customer_id: int = Field(gt=0)
    equipment_id: int = Field(gt=0)
    rental_start_date: date
    rental_end_date: date
    transportation_charge: QuotationMoney = Decimal("0.00")
    mobilization_charge: QuotationMoney = Decimal("0.00")
    other_charges: QuotationMoney = Decimal("0.00")
    discount: QuotationMoney = Decimal("0.00")
    notes: str | None = Field(default=None, max_length=4000)

    @field_validator("notes")
    @classmethod
    def clean_notes(cls, value: str | None) -> str | None:
        cleaned = value.strip() if value else None
        return cleaned or None

    @model_validator(mode="after")
    def validate_rental_window(self) -> "QuotationCreate":
        if self.rental_end_date <= self.rental_start_date:
            raise ValueError("The rental end date must be after the start date.")
        return self


class QuotationUpdate(BaseModel):
    """Editable draft quotation details and a permitted status transition."""

    model_config = ConfigDict(extra="forbid")

    customer_id: int | None = Field(default=None, gt=0)
    equipment_id: int | None = Field(default=None, gt=0)
    rental_start_date: date | None = None
    rental_end_date: date | None = None
    transportation_charge: QuotationMoney | None = None
    mobilization_charge: QuotationMoney | None = None
    other_charges: QuotationMoney | None = None
    discount: QuotationMoney | None = None
    notes: str | None = Field(default=None, max_length=4000)
    status: QuotationStatus | None = None

    @field_validator("notes")
    @classmethod
    def clean_notes(cls, value: str | None) -> str | None:
        cleaned = value.strip() if value else None
        return cleaned or None

    @model_validator(mode="after")
    def validate_patch(self) -> "QuotationUpdate":
        changes = self.model_dump(exclude_unset=True)
        if not changes:
            raise ValueError("Provide at least one quotation field to update.")
        if any(value is None for name, value in changes.items() if name != "notes"):
            raise ValueError("Quotation fields cannot be set to null.")
        if (
            self.rental_start_date is not None
            and self.rental_end_date is not None
            and self.rental_end_date <= self.rental_start_date
        ):
            raise ValueError("The rental end date must be after the start date.")
        return self


class QuotationCustomerRead(BaseModel):
    """Safe customer identity fields for Admin quotation views."""

    id: int
    full_name: str
    email: EmailStr
    phone: str | None
    company_name: str | None


class QuotationEquipmentRead(BaseModel):
    """Safe equipment details and current listing price."""

    id: int
    name: str
    category: str
    brand: str | None
    model: str | None
    location: str | None
    daily_rate: Decimal
    availability_status: str


class AdminQuotationRead(BaseModel):
    """Persisted quotation and safe related customer/equipment details."""

    id: int
    quotation_number: str
    customer_id: int
    equipment_id: int | None
    booking_id: int | None = None
    rental_request_id: int | None = None
    rental_request_status: str | None = None
    rental_start_date: date
    rental_end_date: date
    estimated_delivery_date: date | None = None
    daily_rate: Decimal
    rental_days: int
    rental_subtotal: Decimal
    transportation_charge: Decimal
    mobilization_charge: Decimal
    other_charges: Decimal
    discount: Decimal
    total_amount: Decimal
    status: QuotationStatus
    notes: str | None
    created_at: datetime
    updated_at: datetime
    customer: QuotationCustomerRead
    equipment: QuotationEquipmentRead | None


class BookingQuotationDraft(BaseModel):
    """Admin-editable charges and terms for a quotation tied to one booking."""

    model_config = ConfigDict(extra="forbid")

    transportation_charge: QuotationMoney = Decimal("0.00")
    mobilization_charge: QuotationMoney = Decimal("0.00")
    other_charges: QuotationMoney = Decimal("0.00")
    discount: QuotationMoney = Decimal("0.00")
    notes: str | None = Field(default=None, max_length=4000)

    @field_validator("notes")
    @classmethod
    def clean_booking_quotation_terms(cls, value: str | None) -> str | None:
        cleaned = value.strip() if value else None
        return cleaned or None


class RentalRequestQuotationDraft(BookingQuotationDraft):
    """Admin-set base rate and charges for a Rental Request quotation."""

    daily_rate: Annotated[Decimal, Field(gt=0)]
    estimated_delivery_date: date | None = None


class CustomerQuotationRead(BaseModel):
    """Customer-safe view of a quotation linked to their own booking."""

    id: int
    quotation_number: str
    booking_id: int | None = None
    rental_request_id: int | None = None
    equipment_id: int | None
    rental_start_date: date
    rental_end_date: date
    estimated_delivery_date: date | None = None
    daily_rate: Decimal
    rental_days: int
    rental_subtotal: Decimal
    transportation_charge: Decimal
    mobilization_charge: Decimal
    other_charges: Decimal
    discount: Decimal
    total_amount: Decimal
    status: QuotationStatus
    notes: str | None
    created_at: datetime
    equipment: QuotationEquipmentRead | None


class CustomerQuotationResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["Accepted", "Rejected"]


class NotificationRead(BaseModel):
    """Customer-visible booking status notification fields."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    booking_id: int | None = None
    rental_request_id: int | None = None
    booking_status: NotificationBookingStatus
    title: str
    message: str
    is_read: bool
    created_at: datetime


SupportRequestCategory = Literal[
    "Equipment rental",
    "Booking or cancellation",
    "Payment or invoice",
    "Equipment problem",
    "Other question",
]
SupportRequestStatus = Literal["Open", "In Progress", "Resolved", "Closed"]


class SupportRequestCreate(BaseModel):
    """Fields a customer may provide when submitting a support request."""

    model_config = ConfigDict(extra="forbid")

    subject: str = Field(min_length=1, max_length=100)
    category: SupportRequestCategory
    message: str = Field(min_length=1, max_length=1000)

    @field_validator("subject", "message")
    @classmethod
    def trim_required_support_text(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("This field cannot be blank.")
        return cleaned


class SupportRequestRead(BaseModel):
    """Support request fields returned to its owning customer."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    request_number: str
    subject: str
    category: SupportRequestCategory
    message: str
    status: SupportRequestStatus
    admin_response: str | None
    created_at: datetime
    updated_at: datetime


class AdminSupportRequestUpdate(BaseModel):
    """Fields an administrator may change on a support request."""

    model_config = ConfigDict(extra="forbid")

    status: SupportRequestStatus | None = None
    admin_response: str | None = Field(default=None, max_length=4000)

    @field_validator("admin_response")
    @classmethod
    def trim_admin_response(cls, value: str | None) -> str | None:
        cleaned = value.strip() if value else None
        return cleaned or None

    @model_validator(mode="after")
    def require_at_least_one_update(self) -> "AdminSupportRequestUpdate":
        if not self.model_fields_set:
            raise ValueError("Provide a status or Admin response to update.")
        if "status" in self.model_fields_set and self.status is None:
            raise ValueError("A valid status is required.")
        return self


class AdminSupportRequestRead(SupportRequestRead):
    """Support request details visible to an administrator."""

    customer_id: int
    customer_name: str
    customer_email: EmailStr


class EquipmentCatalogueCreate(BaseModel):
    """Fields needed to add one equipment type to the master catalogue."""

    model_config = ConfigDict(extra="forbid")

    name: str = Field(min_length=1, max_length=150)
    category: str = Field(min_length=1, max_length=100)
    equipment_size: EquipmentSize | None = None
    description: str | None = None

    @field_validator("equipment_size", mode="before")
    @classmethod
    def normalize_equipment_size(cls, value: object) -> object:
        return _normalize_equipment_size(value)

    @field_validator("name", mode="before")
    @classmethod
    def validate_approved_name(cls, value: object) -> object:
        if value is None:
            return value
        if not isinstance(value, str):
            return value
        approved_name = normalize_approved_equipment_name(value)
        if approved_name is None:
            raise ValueError("Name must match one of the 85 approved equipment names.")
        return approved_name

    @field_validator("category", mode="before")
    @classmethod
    def validate_approved_category(cls, value: object) -> object:
        if value is None:
            return value
        if not isinstance(value, str):
            return value
        canonical_category = normalize_approved_equipment_category(value)
        if canonical_category is None:
            raise ValueError("Category must match one of the 8 canonical equipment categories or a recognized alias.")
        return canonical_category

    @field_validator("description")
    @classmethod
    def trim_description(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None


class EquipmentCatalogueRead(BaseModel):
    """Public catalogue entry returned by the API."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    category: str
    equipment_size: str | None
    description: str | None
    is_active: bool
    created_at: datetime


class EquipmentCatalogueUpdate(BaseModel):
    """Editable fields for an existing catalogue entry."""

    model_config = ConfigDict(extra="forbid")

    name: str | None = Field(default=None, min_length=1, max_length=150)
    category: str | None = Field(default=None, min_length=1, max_length=100)
    equipment_size: EquipmentSize | None = None
    description: str | None = None
    is_active: bool | None = None

    @field_validator("equipment_size", mode="before")
    @classmethod
    def normalize_equipment_size(cls, value: object) -> object:
        return _normalize_equipment_size(value)

    @field_validator("name", mode="before")
    @classmethod
    def validate_approved_name(cls, value: object) -> object:
        if value is None:
            return value
        if not isinstance(value, str):
            return value
        approved_name = normalize_approved_equipment_name(value)
        if approved_name is None:
            raise ValueError("Name must match one of the 85 approved equipment names.")
        return approved_name

    @field_validator("category", mode="before")
    @classmethod
    def validate_approved_category(cls, value: object) -> object:
        if value is None:
            return value
        if not isinstance(value, str):
            return value
        canonical_category = normalize_approved_equipment_category(value)
        if canonical_category is None:
            raise ValueError("Category must match one of the 8 canonical equipment categories or a recognized alias.")
        return canonical_category

    @field_validator("description")
    @classmethod
    def trim_description(cls, value: str | None) -> str | None:
        return value.strip() if value is not None else None

    @model_validator(mode="after")
    def require_at_least_one_change(self) -> "EquipmentCatalogueUpdate":
        if not self.model_fields_set:
            raise ValueError("Provide at least one field to update.")
        return self


RentalListingAvailability = Literal[
    "price_pending", "available", "request_only", "temporarily_unavailable"
]


class RentalListingPhysicalUnitRead(BaseModel):
    id: int
    name: str
    availability_status: str
    image_url: str | None
    location: str | None


class RentalListingRead(BaseModel):
    id: int
    catalogue_entry_id: int
    name: str
    category: str
    equipment_size: str | None
    description: str | None
    daily_rate: Decimal | None
    image_url: str | None
    is_active: bool
    physical_stock: int
    available_stock: int
    availability_state: RentalListingAvailability
    can_book: bool
    physical_units: list[RentalListingPhysicalUnitRead] = Field(default_factory=list)


class RentalListingUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    daily_rate: Decimal | None = Field(default=None, gt=0, max_digits=12, decimal_places=2)
    image_url: str | None = Field(default=None, max_length=500)
    is_active: bool | None = None

    @field_validator("image_url")
    @classmethod
    def trim_listing_image_url(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def require_at_least_one_change(self) -> "RentalListingUpdate":
        if not self.model_fields_set:
            raise ValueError("Provide at least one listing field to update.")
        return self


class RentalListingEquipmentLinkCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    equipment_id: int = Field(gt=0)


class RentalRequestCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    start_date: date
    end_date: date
    delivery_address: str | None = Field(default=None, max_length=2000)
    notes: str | None = Field(default=None, max_length=2000)
    request_key: str | None = Field(default=None, min_length=8, max_length=100)

    @field_validator("delivery_address")
    @classmethod
    def trim_rental_request_address(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Delivery address cannot be blank.")
        return cleaned

    @model_validator(mode="after")
    def validate_request_window(self) -> "RentalRequestCreate":
        if self.end_date <= self.start_date:
            raise ValueError("The end date must be after the start date.")
        return self


class RentalRequestSubmissionRead(BaseModel):
    kind: Literal["booking_request", "rental_request"]
    id: int
    rental_listing_id: int
    name: str
    start_date: date
    end_date: date
    daily_rate: Decimal | None
    total_amount: Decimal | None
    status: str
    image_url: str | None
    message: str


class CustomerRentalRequestRead(BaseModel):
    id: int
    rental_listing_id: int
    equipment_name: str
    category: str
    equipment_size: str | None
    image_url: str | None
    start_date: date
    end_date: date
    delivery_address: str | None
    notes: str | None
    daily_rate_at_request: Decimal | None
    status: Literal["pending", "in_review", "approved", "quotation_sent", "rejected", "confirmed", "closed", "declined", "cancelled"]
    customer_confirmed_at: datetime | None
    created_at: datetime


class RentalRequestAdminRead(BaseModel):
    id: int
    customer_id: int
    customer_name: str
    customer_email: EmailStr
    customer_phone: str | None
    rental_listing_id: int
    equipment_name: str
    category: str
    equipment_size: str | None
    start_date: date
    end_date: date
    delivery_address: str | None
    daily_rate_at_request: Decimal | None
    notes: str | None
    status: Literal["pending", "in_review", "approved", "quotation_sent", "rejected", "confirmed", "closed", "declined", "cancelled"]
    created_at: datetime


class RentalRequestStatusUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["approved", "rejected", "in_review", "closed", "declined", "cancelled"]
    reason: str | None = Field(default=None, max_length=1000)

    @field_validator("reason")
    @classmethod
    def trim_review_reason(cls, value: str | None) -> str | None:
        if value is None:
            return None
        cleaned = value.strip()
        return cleaned or None

    @model_validator(mode="after")
    def require_decision_reason(self) -> "RentalRequestStatusUpdate":
        if self.status in {"approved", "rejected"} and not self.reason:
            raise ValueError("An approval note or rejection reason is required.")
        return self


class AdminNotificationRead(BaseModel):
    """Operational alerts visible to an authenticated administrator."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    booking_id: int | None
    event_type: str
    title: str
    message: str
    is_read: bool
    created_at: datetime


class AdminDashboardBooking(BaseModel):
    """Recent booking details used by the Admin dashboard."""

    id: int
    rental_request_id: int | None = None
    customer_name: str
    equipment_name: str
    start_date: date
    end_date: date
    total_amount: Decimal
    booking_status: BookingStatus
    created_at: datetime


class AdminDashboardRentalRequest(BaseModel):
    """Recent unconverted rental request details used by the Admin dashboard."""

    id: int
    customer_name: str
    equipment_name: str
    start_date: date
    end_date: date
    status: Literal[
        "pending",
        "in_review",
        "approved",
        "quotation_sent",
        "rejected",
        "confirmed",
        "closed",
        "declined",
        "cancelled",
    ]
    created_at: datetime


class AdminDashboardPaymentStatus(BaseModel):
    """Current count and amount totals for one payment status."""

    count: int
    amount: Decimal


class AdminDashboardRevenueBucket(BaseModel):
    """Collected payment total for one date bucket."""

    label: str
    amount: Decimal


class AdminDashboardEquipmentRevenue(BaseModel):
    """Collected payment total attributed to an equipment category."""

    category: str
    amount: Decimal


class AdminDashboardMaintenanceAlert(BaseModel):
    """A scheduled service due now, soon, or overdue."""

    equipment_name: str
    maintenance_type: str
    description: str
    maintenance_date: date
    urgency: Literal["overdue", "due_soon"]


class AdminDashboardNotification(BaseModel):
    """A persistent Admin notification shown on the dashboard."""

    id: int
    title: str
    message: str
    is_read: bool
    created_at: datetime


class AdminDashboardRead(BaseModel):
    """Database-backed summary data displayed by the Admin dashboard."""

    period: Literal["today", "this_week", "this_month"]
    equipment_counts: dict[str, int]
    customer_count: int
    booking_counts: dict[str, int]
    booking_value_total: Decimal
    completed_transaction_count: int
    recent_bookings: list[AdminDashboardBooking]
    recent_rental_requests: list[AdminDashboardRentalRequest]
    payment_statuses: dict[str, AdminDashboardPaymentStatus]
    collected_total: Decimal
    revenue_buckets: list[AdminDashboardRevenueBucket]
    equipment_revenue: list[AdminDashboardEquipmentRevenue]
    maintenance_alerts: list[AdminDashboardMaintenanceAlert]
    admin_notifications: list[AdminDashboardNotification]


PaymentMethod = Literal["Bank Transfer", "Cash", "Check", "Other"]
PaymentStatus = Literal["pending", "paid", "failed", "refunded"]


class CustomerPaymentRequestCreate(BaseModel):
    """Customer request for an offline payment, pending Admin verification."""

    model_config = ConfigDict(extra="forbid")

    booking_id: int = Field(gt=0)
    payment_method: PaymentMethod
    idempotency_key: str = Field(min_length=1, max_length=128)

    @field_validator("idempotency_key")
    @classmethod
    def trim_payment_request_key(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("An idempotency key is required.")
        return cleaned


class PaymentCreate(BaseModel):
    """Admin-created payment records are always pending and require a retry key."""

    model_config = ConfigDict(extra="forbid")

    booking_id: int = Field(gt=0)
    amount: Decimal = Field(gt=0, max_digits=12, decimal_places=2)
    payment_method: PaymentMethod
    idempotency_key: str = Field(min_length=1, max_length=128)

    @field_validator("idempotency_key")
    @classmethod
    def trim_idempotency_key(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("An idempotency key is required.")
        return cleaned


class PaymentStatusUpdate(BaseModel):
    """Admin status changes; paid records must include a real transaction reference."""

    model_config = ConfigDict(extra="forbid")

    payment_status: PaymentStatus
    transaction_reference: str | None = Field(default=None, max_length=150)

    @field_validator("transaction_reference")
    @classmethod
    def trim_transaction_reference(cls, value: str | None) -> str | None:
        cleaned = value.strip() if value else None
        return cleaned or None

    @model_validator(mode="after")
    def paid_requires_reference(self) -> "PaymentStatusUpdate":
        if self.payment_status == "paid" and not self.transaction_reference:
            raise ValueError(
                "A verified transaction reference is required before marking a payment paid."
            )
        return self


class PaymentRead(BaseModel):
    """Payment details and the booking context visible to the caller."""

    id: int
    booking_id: int
    amount: Decimal
    payment_method: str
    payment_status: str
    transaction_reference: str | None
    paid_at: datetime | None
    created_at: datetime
    customer_id: int
    customer_name: str
    customer_email: EmailStr
    equipment_id: int
    equipment_name: str
    equipment_category: str
    booking_status: str
    booking_start_date: date
    booking_end_date: date
    booking_total_amount: Decimal


DocumentType = Literal[
    "agreement",
    "booking_confirmation",
    "quotation",
    "invoice",
    "delivery",
    "return",
    "identity",
    "insurance",
    "permit",
    "other",
]
DocumentStatus = Literal[
    "uploaded",
    "under_review",
    "approved",
    "rejected",
    "issued",
    "archived",
]


class DocumentUpdate(BaseModel):
    """Admin-editable document metadata and workflow status."""

    model_config = ConfigDict(extra="forbid")

    document_type: DocumentType | None = None
    document_status: DocumentStatus | None = None
    issued_at: datetime | None = None

    @model_validator(mode="after")
    def require_at_least_one_change(self) -> "DocumentUpdate":
        if not self.model_fields_set:
            raise ValueError("Provide at least one document field to update.")
        return self


class DocumentRead(BaseModel):
    """Document metadata visible to its customer or an administrator."""

    id: int
    booking_id: int | None
    rental_request_id: int | None = None
    customer_id: int
    customer_name: str
    equipment_name: str
    document_type: DocumentType
    original_filename: str
    content_type: str
    file_size: int
    uploader_id: int
    uploader_name: str
    is_official: bool
    issued_at: datetime | None
    document_status: DocumentStatus
    created_at: datetime
    can_delete: bool


EquipmentDocumentType = Literal[
    "insurance_certificate",
    "safety_inspection_certificate",
    "registration_certificate",
    "purchase_invoice",
    "ownership_document",
    "maintenance_service_record",
    "other_supporting_document",
]
EquipmentDocumentVisibility = Literal["private", "customer_approved"]


class EquipmentDocumentUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    document_type: EquipmentDocumentType | None = None
    customer_visibility: EquipmentDocumentVisibility | None = None

    @model_validator(mode="after")
    def require_change(self) -> "EquipmentDocumentUpdate":
        if not self.model_fields_set:
            raise ValueError("Provide at least one equipment document field to update.")
        return self


class EquipmentDocumentRead(BaseModel):
    id: int
    equipment_id: int
    equipment_name: str
    document_type: EquipmentDocumentType
    original_filename: str
    content_type: str
    file_size: int
    customer_visibility: EquipmentDocumentVisibility
    is_demo: bool
    uploader_id: int
    uploader_name: str
    created_at: datetime


class CustomerEquipmentDocumentRead(BaseModel):
    id: int
    equipment_id: int
    equipment_name: str
    document_type: EquipmentDocumentType
    original_filename: str
    content_type: str
    file_size: int
    is_demo: bool
    created_at: datetime


class EquipmentUsageLogCreate(BaseModel):
    """Admin input for one daily equipment usage record."""

    model_config = ConfigDict(extra="forbid")

    booking_id: int = Field(gt=0)
    work_date: date
    operator_name: str | None = Field(default=None, max_length=150)
    site: str | None = Field(default=None, max_length=250)
    start_time: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    end_time: str = Field(pattern=r"^([01]\d|2[0-3]):[0-5]\d$")
    idle_hours: Decimal = Field(default=Decimal("0"), ge=0, max_digits=6, decimal_places=2)
    breakdown_hours: Decimal = Field(default=Decimal("0"), ge=0, max_digits=6, decimal_places=2)
    fuel_liters: Decimal = Field(default=Decimal("0"), ge=0, max_digits=8, decimal_places=2)
    status: Literal["Working", "Idle", "Breakdown", "Completed"] = "Working"
    breakdown_note: str | None = None
    activity_notes: str | None = None

    @model_validator(mode="after")
    def validate_usage_hours(self) -> "EquipmentUsageLogCreate":
        start = datetime.strptime(self.start_time, "%H:%M")
        end = datetime.strptime(self.end_time, "%H:%M")

        if end <= start:
            raise ValueError("End time must be later than start time.")

        shift_hours = Decimal(str((end - start).total_seconds() / 3600))
        if self.idle_hours + self.breakdown_hours > shift_hours:
            raise ValueError("Idle and breakdown hours cannot exceed shift hours.")

        if self.status == "Breakdown" and not (self.breakdown_note or "").strip():
            raise ValueError("Add a breakdown note when status is Breakdown.")

        return self


class EquipmentUsageLogRead(BaseModel):
    """Usage details safe to show to the booking owner."""

    id: int
    booking_id: int
    customer_name: str
    equipment_name: str
    work_date: date
    operator_name: str | None
    site: str | None
    start_time: str
    end_time: str
    shift_hours: Decimal
    idle_hours: Decimal
    breakdown_hours: Decimal
    working_hours: Decimal
    fuel_liters: Decimal
    status: Literal["Working", "Idle", "Breakdown", "Completed"]
    breakdown_note: str | None
    activity_notes: str | None
    created_at: datetime


class AdminProfileUpdate(BaseModel):
    """Editable fields for the authenticated administrator."""

    model_config = ConfigDict(extra="forbid")

    full_name: str = Field(min_length=1, max_length=150)
    phone: str | None = Field(default=None, max_length=30)

    @field_validator("full_name")
    @classmethod
    def validate_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Full name is required.")
        return value

    @field_validator("phone")
    @classmethod
    def validate_phone(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            return None
        if not all(c in "0123456789+()- " for c in value):
            raise ValueError("Enter a valid phone number.")
        if not 7 <= sum(c.isdigit() for c in value) <= 15:
            raise ValueError("Enter a valid phone number.")
        return value


class AdminPasswordChange(BaseModel):
    """Authenticated password change request."""

    model_config = ConfigDict(extra="forbid")

    current_password: SecretStr = Field(min_length=1, max_length=128)
    new_password: SecretStr = Field(min_length=8, max_length=128)
    confirm_password: SecretStr = Field(min_length=8, max_length=128)

    @model_validator(mode="after")
    def validate_passwords(self) -> "AdminPasswordChange":
        current = self.current_password.get_secret_value()
        new = self.new_password.get_secret_value()
        confirm = self.confirm_password.get_secret_value()

        if new != confirm:
            raise ValueError("New passwords do not match.")
        if current == new:
            raise ValueError("Choose a different new password.")
        return self

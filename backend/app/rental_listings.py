"""Customer rental listings, real-unit links, and no-stock rental inquiries."""

from datetime import date, datetime, timedelta, timezone
from decimal import Decimal, InvalidOperation

from fastapi import APIRouter, Depends, HTTPException, Path, status
from sqlalchemy import select, update
from sqlalchemy.exc import IntegrityError, SQLAlchemyError
from sqlalchemy.orm import Session, joinedload, selectinload

from app.auth import get_current_user, get_db
from app.bookings import ACTIVE_BOOKING_STATUSES, _booking_response, _load_booking_statement
from app.equipment_catalogue_constants import (
    normalize_approved_equipment_category,
    normalize_approved_equipment_name,
)
from app.equipment_availability import (
    calculated_availability_status,
    currently_rented_equipment_ids,
)
from app.models import (
    AdminNotification as AdminNotificationModel,
    Booking as BookingModel,
    Document as DocumentModel,
    Equipment as EquipmentModel,
    Notification as NotificationModel,
    Quotation as QuotationModel,
    RentalListing as RentalListingModel,
    RentalListingEquipment as RentalListingEquipmentModel,
    RentalRequest as RentalRequestModel,
    User as UserModel,
)
from app.schemas import (
    RentalListingEquipmentLinkCreate,
    RentalListingPhysicalUnitRead,
    RentalListingRead,
    RentalListingUpdate,
    RentalRequestAdminRead,
    RentalRequestCreate,
    RentalRequestStatusUpdate,
    RentalRequestSubmissionRead,
    CustomerRentalRequestRead,
    BookingRead,
)

router = APIRouter(prefix="/rental-listings", tags=["Rental Listings"])


def _require_admin(user: UserModel) -> None:
    if user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only an admin can manage rental listings and requests.",
        )


def _listing_statement(*, include_inactive: bool):
    statement = select(RentalListingModel).options(
        joinedload(RentalListingModel.catalogue_entry),
        selectinload(RentalListingModel.physical_units).joinedload(
            RentalListingEquipmentModel.equipment
        ),
    )
    if not include_inactive:
        statement = statement.where(RentalListingModel.is_active.is_(True))
    return statement.order_by(
        RentalListingModel.catalogue_entry_id,
        RentalListingModel.id,
    )


def _currently_rented_ids(db: Session, as_of: date) -> set[int]:
    equipment_ids = set(db.scalars(select(EquipmentModel.id)).all())
    return currently_rented_equipment_ids(db, equipment_ids, as_of)


def _currently_booked_equipment_ids(
    db: Session,
    start_date: date,
    end_date: date,
) -> set[int]:
    return set(db.scalars(
        select(BookingModel.equipment_id).where(
            BookingModel.booking_status.in_(ACTIVE_BOOKING_STATUSES),
            BookingModel.start_date < end_date,
            BookingModel.end_date > start_date,
        )
    ).all())


def _current_listing_unavailable_ids(db: Session, as_of: date) -> set[int]:
    # A current date-overlap can reserve a unit for a pending/approved request,
    # but only the shared equipment calculation labels an actual rental Rented.
    return _currently_rented_ids(db, as_of) | _currently_booked_equipment_ids(
        db,
        as_of,
        as_of + timedelta(days=1),
    )


def _listing_read(
    listing: RentalListingModel,
    unavailable_equipment_ids: set[int],
    *,
    include_units: bool,
    currently_rented_ids: set[int] | None = None,
) -> RentalListingRead:
    rented_ids = currently_rented_ids if currently_rented_ids is not None else unavailable_equipment_ids
    units = sorted(
        (link.equipment for link in listing.physical_units), key=lambda unit: unit.id
    )
    unit_statuses = {
        unit.id: calculated_availability_status(
            unit.availability_status,
            unit.id in rented_ids,
        )
        for unit in units
    }
    available_stock = sum(
        unit_statuses[unit.id] == "available"
        and unit.id not in unavailable_equipment_ids
        for unit in units
    )
    if listing.daily_rate is None:
        availability_state = "price_pending"
    elif not listing.is_active:
        availability_state = "temporarily_unavailable"
    elif available_stock:
        availability_state = "available"
    elif not units:
        availability_state = "request_only"
    else:
        availability_state = "temporarily_unavailable"

    image_url = listing.image_url or next(
        (unit.image_url for unit in units if unit.image_url), None
    )
    return RentalListingRead(
        id=listing.id,
        catalogue_entry_id=listing.catalogue_entry_id,
        name=listing.catalogue_entry.name,
        category=listing.catalogue_entry.category,
        equipment_size=listing.catalogue_entry.equipment_size,
        description=listing.catalogue_entry.description,
        daily_rate=listing.daily_rate,
        image_url=image_url,
        is_active=listing.is_active,
        physical_stock=len(units),
        available_stock=available_stock,
        availability_state=availability_state,
        can_book=listing.is_active and listing.daily_rate is not None and available_stock > 0,
        physical_units=(
            [
                RentalListingPhysicalUnitRead(
                    id=unit.id,
                    name=unit.name,
                    availability_status=unit_statuses[unit.id],
                    image_url=unit.image_url,
                    location=unit.location,
                )
                for unit in units
            ]
            if include_units
            else []
        ),
    )


@router.get("", response_model=list[RentalListingRead])
def list_rental_listings(
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> list[RentalListingRead]:
    """Return all rental types, including inactive, unpriced, and unstocked types."""
    try:
        listings = list(db.scalars(_listing_statement(include_inactive=True)).unique().all())
        rented_ids = _currently_rented_ids(db, date.today())
        unavailable_ids = _current_listing_unavailable_ids(db, date.today())
        return [
            _listing_read(
                item,
                unavailable_ids,
                include_units=False,
                currently_rented_ids=rented_ids,
            )
            for item in listings
        ]
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Rental listings could not be loaded. Check the database connection.",
        ) from None


def list_rental_listings_for_dates(
    db: Session,
    start_date: date,
    end_date: date,
) -> list[RentalListingRead]:
    """Return listing stock that has no real booking overlap for the requested span."""
    try:
        listings = list(db.scalars(_listing_statement(include_inactive=True)).unique().all())
        rented_ids = _currently_rented_ids(db, date.today())
        booked_ids = _currently_booked_equipment_ids(db, start_date, end_date)
        unavailable_ids = rented_ids | booked_ids
        return [
            _listing_read(
                item,
                unavailable_ids,
                include_units=False,
                currently_rented_ids=rented_ids,
            )
            for item in listings
        ]
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Rental availability could not be checked. Please try again shortly.",
        ) from None


def _admin_listing_update_statement(listing_id: int):
    """Lock only the listing row while eager-loading its nullable relationships."""
    return (
        select(RentalListingModel)
        .where(RentalListingModel.id == listing_id)
        .options(
            joinedload(RentalListingModel.catalogue_entry),
            selectinload(RentalListingModel.physical_units).joinedload(
                RentalListingEquipmentModel.equipment
            ),
        )
        .with_for_update(of=RentalListingModel)
    )


@router.get("/admin", response_model=list[RentalListingRead])
def list_rental_listings_for_admin(
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> list[RentalListingRead]:
    """Return active and inactive listings with their linked real equipment."""
    _require_admin(current_user)
    try:
        listings = list(db.scalars(_listing_statement(include_inactive=True)).unique().all())
        rented_ids = _currently_rented_ids(db, date.today())
        unavailable_ids = _current_listing_unavailable_ids(db, date.today())
        return [
            _listing_read(
                item,
                unavailable_ids,
                include_units=True,
                currently_rented_ids=rented_ids,
            )
            for item in listings
        ]
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Rental listings could not be loaded. Check the database connection.",
        ) from None


@router.patch("/admin/{listing_id}", response_model=RentalListingRead)
def update_rental_listing(
    listing_data: RentalListingUpdate,
    listing_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> RentalListingRead:
    """Set or clear admin-managed rental price, photo URL, and listing status."""
    _require_admin(current_user)
    listing = db.scalar(_admin_listing_update_statement(listing_id))
    if listing is None:
        raise HTTPException(status_code=404, detail="Rental listing was not found.")

    for field, value in listing_data.model_dump(exclude_unset=True).items():
        setattr(listing, field, value)
    try:
        db.commit()
        db.refresh(listing)
        db.refresh(listing, attribute_names=["catalogue_entry", "physical_units"])
        rented_ids = _currently_rented_ids(db, date.today())
        unavailable_ids = _current_listing_unavailable_ids(db, date.today())
        return _listing_read(
            listing,
            unavailable_ids,
            include_units=True,
            currently_rented_ids=rented_ids,
        )
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=422, detail="The rental listing values are invalid.") from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(
            status_code=503,
            detail="The rental listing could not be saved. Check the database connection.",
        ) from None


@router.post("/admin/{listing_id}/physical-units", response_model=RentalListingRead)
def link_physical_unit(
    link_data: RentalListingEquipmentLinkCreate,
    listing_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> RentalListingRead:
    """Explicitly associate one existing unit with its exact catalogue type."""
    _require_admin(current_user)
    listing = db.scalar(
        select(RentalListingModel)
        .where(RentalListingModel.id == listing_id)
        .options(joinedload(RentalListingModel.catalogue_entry))
        .with_for_update(of=RentalListingModel)
    )
    equipment = db.scalar(
        select(EquipmentModel)
        .where(EquipmentModel.id == link_data.equipment_id)
        .with_for_update()
    )
    if listing is None or equipment is None:
        raise HTTPException(status_code=404, detail="The listing or physical unit was not found.")
    listing_category = normalize_approved_equipment_category(listing.catalogue_entry.category)
    equipment_category = normalize_approved_equipment_category(equipment.category)
    listing_name = normalize_approved_equipment_name(listing.catalogue_entry.name)
    equipment_name = normalize_approved_equipment_name(equipment.name)
    size_mismatch = equipment.equipment_size != listing.catalogue_entry.equipment_size
    if (
        listing_category is None
        or equipment_category != listing_category
        or listing_name is None
        or equipment_name != listing_name
        or size_mismatch
    ):
        raise HTTPException(
            status_code=422,
            detail="The physical unit equipment type, category, or size does not match this rental type.",
        )
    existing = db.get(RentalListingEquipmentModel, equipment.id)
    if existing and existing.rental_listing_id != listing.id:
        raise HTTPException(
            status_code=409,
            detail="This physical unit is already linked to another rental listing.",
        )
    if existing is None:
        db.add(
            RentalListingEquipmentModel(
                equipment_id=equipment.id,
                rental_listing_id=listing.id,
            )
        )
    try:
        db.commit()
        updated = db.scalar(
            select(RentalListingModel)
            .where(RentalListingModel.id == listing.id)
            .options(
                joinedload(RentalListingModel.catalogue_entry),
                selectinload(RentalListingModel.physical_units).joinedload(
                    RentalListingEquipmentModel.equipment
                ),
            )
        )
        assert updated is not None
        rented_ids = _currently_rented_ids(db, date.today())
        unavailable_ids = _current_listing_unavailable_ids(db, date.today())
        return _listing_read(
            updated,
            unavailable_ids,
            include_units=True,
            currently_rented_ids=rented_ids,
        )
    except IntegrityError:
        db.rollback()
        raise HTTPException(status_code=409, detail="The physical unit could not be linked.") from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(status_code=503, detail="The physical unit could not be linked.") from None


@router.delete("/admin/{listing_id}/physical-units/{equipment_id}", status_code=204)
def unlink_physical_unit(
    listing_id: int = Path(gt=0),
    equipment_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> None:
    """Remove only the association; the physical equipment row remains untouched."""
    _require_admin(current_user)
    link = db.get(RentalListingEquipmentModel, equipment_id)
    if link is None or link.rental_listing_id != listing_id:
        raise HTTPException(status_code=404, detail="The physical-unit link was not found.")
    db.delete(link)
    try:
        db.commit()
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(status_code=503, detail="The physical-unit link could not be removed.") from None


@router.post(
    "/{listing_id}/requests",
    response_model=RentalRequestSubmissionRead,
    status_code=status.HTTP_201_CREATED,
)
def submit_rental_listing_request(
    request_data: RentalRequestCreate,
    listing_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> RentalRequestSubmissionRead:
    """Create a pending request; physical stock is assigned only after confirmation."""
    if current_user.role != "customer":
        raise HTTPException(status_code=403, detail="Only customer accounts can submit rental requests.")
    if request_data.start_date < date.today():
        raise HTTPException(status_code=422, detail="The rental start date cannot be in the past.")

    def submission_response(request: RentalRequestModel) -> RentalRequestSubmissionRead:
        listing = request.rental_listing
        catalogue = listing.catalogue_entry
        days = (request.end_date - request.start_date).days
        return RentalRequestSubmissionRead(
            kind="rental_request",
            id=request.id,
            rental_listing_id=listing.id,
            name=catalogue.name,
            start_date=request.start_date,
            end_date=request.end_date,
            daily_rate=request.daily_rate_at_request,
            total_amount=request.daily_rate_at_request * days if request.daily_rate_at_request is not None else None,
            status=request.status,
            image_url=listing.image_url,
            message="Your equipment request was submitted for Admin review.",
        )

    if request_data.request_key:
        previous = db.scalar(
            select(RentalRequestModel)
            .where(
                RentalRequestModel.customer_id == current_user.id,
                RentalRequestModel.request_key == request_data.request_key,
            )
            .options(joinedload(RentalRequestModel.rental_listing).joinedload(
                RentalListingModel.catalogue_entry
            ))
        )
        if previous is not None:
            return submission_response(previous)

    listing = db.scalar(
        select(RentalListingModel)
        .where(RentalListingModel.id == listing_id)
        .options(joinedload(RentalListingModel.catalogue_entry))
        .with_for_update(of=RentalListingModel)
    )
    if listing is None:
        raise HTTPException(status_code=404, detail="Rental listing was not found.")

    try:
        inquiry = RentalRequestModel(
            customer_id=current_user.id,
            rental_listing_id=listing.id,
            start_date=request_data.start_date,
            end_date=request_data.end_date,
            delivery_address=request_data.delivery_address,
            notes=request_data.notes,
            daily_rate_at_request=listing.daily_rate,
            status="pending",
            request_key=request_data.request_key,
        )
        db.add(inquiry)
        db.commit()
        db.refresh(inquiry)
        return submission_response(inquiry)
    except IntegrityError:
        db.rollback()
        if request_data.request_key:
            previous = db.scalar(
                select(RentalRequestModel)
                .where(
                    RentalRequestModel.customer_id == current_user.id,
                    RentalRequestModel.request_key == request_data.request_key,
                )
                .options(joinedload(RentalRequestModel.rental_listing).joinedload(
                    RentalListingModel.catalogue_entry
                ))
            )
            if previous is not None:
                return submission_response(previous)
        raise HTTPException(status_code=409, detail="The rental request conflicts with existing records.") from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(status_code=503, detail="The rental request could not be saved.") from None


@router.get("/my-requests", response_model=list[CustomerRentalRequestRead])
def list_customer_rental_requests(
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> list[CustomerRentalRequestRead]:
    if current_user.role != "customer":
        raise HTTPException(status_code=403, detail="Only customers can view rental requests.")
    requests = db.scalars(
        select(RentalRequestModel)
        .where(
            RentalRequestModel.customer_id == current_user.id,
            RentalRequestModel.status != "confirmed",
        )
        .options(joinedload(RentalRequestModel.rental_listing).joinedload(
            RentalListingModel.catalogue_entry
        ))
        .order_by(RentalRequestModel.created_at.desc(), RentalRequestModel.id.desc())
    ).unique().all()
    return [
        CustomerRentalRequestRead(
            id=request.id,
            rental_listing_id=request.rental_listing_id,
            equipment_name=request.rental_listing.catalogue_entry.name,
            category=request.rental_listing.catalogue_entry.category,
            equipment_size=request.rental_listing.catalogue_entry.equipment_size,
            image_url=request.rental_listing.image_url,
            start_date=request.start_date,
            end_date=request.end_date,
            delivery_address=request.delivery_address,
            notes=request.notes,
            daily_rate_at_request=request.daily_rate_at_request,
            status=request.status,
            customer_confirmed_at=request.customer_confirmed_at,
            created_at=request.created_at,
        )
        for request in requests
    ]


@router.post("/requests/{request_id}/confirm", response_model=BookingRead)
def confirm_customer_rental_request(
    request_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> BookingRead:
    if current_user.role != "customer":
        raise HTTPException(status_code=403, detail="Only customers can confirm rental requests.")
    try:
        request = db.scalar(
            select(RentalRequestModel)
            .where(
                RentalRequestModel.id == request_id,
                RentalRequestModel.customer_id == current_user.id,
            )
            .options(joinedload(RentalRequestModel.rental_listing).joinedload(
                RentalListingModel.catalogue_entry
            ))
            .with_for_update(of=RentalRequestModel)
        )
        if request is None:
            raise HTTPException(status_code=404, detail="Rental request was not found.")

        existing_booking = db.scalar(
            _load_booking_statement().where(BookingModel.rental_request_id == request.id)
        )
        if existing_booking is not None:
            return _booking_response(existing_booking)
        if request.status != "quotation_sent":
            raise HTTPException(
                status_code=409,
                detail="A Rental Request can be confirmed after its quotation has been sent.",
            )
        quotation = db.scalar(
            select(QuotationModel)
            .where(
                QuotationModel.rental_request_id == request.id,
                QuotationModel.status == "Sent",
            )
            .with_for_update(of=QuotationModel)
        )
        if (
            quotation is None
            or quotation.rental_start_date != request.start_date
            or quotation.rental_end_date != request.end_date
            or quotation.customer_id != request.customer_id
        ):
            raise HTTPException(
                status_code=409,
                detail="A current sent quotation is required before confirming this request.",
            )

        listing = db.scalar(
            select(RentalListingModel)
            .where(RentalListingModel.id == request.rental_listing_id)
            .options(joinedload(RentalListingModel.catalogue_entry))
            .with_for_update(of=RentalListingModel)
        )
        if listing is None or not listing.is_active:
            raise HTTPException(status_code=409, detail="This equipment listing is no longer available to book.")

        units = db.scalars(
            select(EquipmentModel)
            .join(RentalListingEquipmentModel, RentalListingEquipmentModel.equipment_id == EquipmentModel.id)
            .where(
                RentalListingEquipmentModel.rental_listing_id == listing.id,
                EquipmentModel.availability_status == "available",
            )
            .order_by(EquipmentModel.id)
            .with_for_update(of=EquipmentModel)
        ).all()
        unit = None
        for candidate in units:
            conflict = db.scalar(
                select(BookingModel.id).where(
                    BookingModel.equipment_id == candidate.id,
                    BookingModel.booking_status.in_(ACTIVE_BOOKING_STATUSES),
                    BookingModel.start_date < request.end_date,
                    BookingModel.end_date > request.start_date,
                ).limit(1)
            )
            if conflict is None:
                unit = candidate
                break
        if unit is None:
            raise HTTPException(status_code=409, detail="No physical unit is available for these dates. No booking was created.")

        now = datetime.now(timezone.utc)
        booking = BookingModel(
            customer_id=request.customer_id,
            equipment_id=unit.id,
            rental_listing_id=listing.id,
            rental_request_id=request.id,
            daily_rate=quotation.daily_rate,
            start_date=request.start_date,
            end_date=request.end_date,
            delivery_address=request.delivery_address,
            notes=request.notes,
            total_amount=quotation.total_amount,
            booking_status="approved",
            customer_confirmation_required=True,
            customer_confirmed_at=now,
            customer=request.customer,
            equipment=unit,
            rental_listing=listing,
        )
        request.status = "confirmed"
        request.customer_confirmed_at = now
        db.add(booking)
        db.flush()
        quotation.booking = booking
        quotation.equipment = unit
        quotation.status = "Accepted"
        quotation.updated_at = now
        admin_ids = db.scalars(
            select(UserModel.id).where(UserModel.role == "admin")
        ).all()
        for admin_id in admin_ids:
            db.add(AdminNotificationModel(
                admin_id=admin_id,
                booking_id=booking.id,
                event_type="rental_request_confirmed",
                title="Customer confirmed a rental request",
                message=(
                    f"{request.customer.full_name} confirmed the approved quotation "
                    f"for {unit.name}. Booking BK-{booking.id} is ready for "
                    "mobilization and payment."
                ),
            ))
        db.execute(
            update(DocumentModel)
            .where(
                DocumentModel.rental_request_id == request.id,
                DocumentModel.booking_id.is_(None),
            )
            .values(booking_id=booking.id)
        )
        db.commit()
        saved_booking = db.scalar(
            _load_booking_statement().where(BookingModel.id == booking.id)
        )
        if saved_booking is None:
            raise HTTPException(status_code=503, detail="The confirmed booking could not be reloaded.")
        return _booking_response(saved_booking)
    except HTTPException:
        db.rollback()
        raise
    except IntegrityError:
        db.rollback()
        existing_booking = db.scalar(
            _load_booking_statement().where(BookingModel.rental_request_id == request_id)
        )
        if existing_booking is not None:
            return _booking_response(existing_booking)
        raise HTTPException(status_code=409, detail="This rental request is already being confirmed.") from None
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(status_code=503, detail="The rental request confirmation could not be saved.") from None


@router.get("/admin/requests", response_model=list[RentalRequestAdminRead])
def list_rental_requests(
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> list[RentalRequestAdminRead]:
    """List customer inquiries which have not created a booking."""
    _require_admin(current_user)
    requests = db.scalars(
        select(RentalRequestModel)
        .options(
            joinedload(RentalRequestModel.customer),
            joinedload(RentalRequestModel.rental_listing).joinedload(
                RentalListingModel.catalogue_entry
            ),
        )
        .order_by(RentalRequestModel.created_at.desc())
    ).unique().all()
    return [
        RentalRequestAdminRead(
            id=request.id,
            customer_id=request.customer_id,
            customer_name=request.customer.full_name,
            customer_email=request.customer.email,
            customer_phone=request.customer.phone,
            rental_listing_id=request.rental_listing_id,
            equipment_name=request.rental_listing.catalogue_entry.name,
            category=request.rental_listing.catalogue_entry.category,
            equipment_size=request.rental_listing.catalogue_entry.equipment_size,
            start_date=request.start_date,
            end_date=request.end_date,
            delivery_address=request.delivery_address,
            daily_rate_at_request=request.daily_rate_at_request,
            notes=request.notes,
            status=request.status,
            created_at=request.created_at,
        )
        for request in requests
    ]


@router.patch("/admin/requests/{request_id}", response_model=RentalRequestAdminRead)
def update_rental_request_status(
    status_data: RentalRequestStatusUpdate,
    request_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(get_current_user),
) -> RentalRequestAdminRead:
    """Update inquiry handling only; fulfillment never creates a booking."""
    _require_admin(current_user)
    request = db.scalar(
        select(RentalRequestModel)
        .where(RentalRequestModel.id == request_id)
        .options(
            joinedload(RentalRequestModel.customer),
            joinedload(RentalRequestModel.rental_listing).joinedload(
                RentalListingModel.catalogue_entry
            ),
        )
        .with_for_update(of=RentalRequestModel)
    )
    if request is None:
        raise HTTPException(status_code=404, detail="Rental request was not found.")
    if status_data.status in {"approved", "rejected"}:
        if request.status == status_data.status:
            pass
        elif request.status not in {"pending", "in_review"}:
            raise HTTPException(status_code=409, detail="Only a pending request can be approved or rejected.")
        else:
            if status_data.status == "approved":
                quotation = db.scalar(
                    select(QuotationModel)
                    .where(QuotationModel.rental_request_id == request.id)
                    .with_for_update(of=QuotationModel)
                )
                if quotation is None or quotation.status != "Draft":
                    raise HTTPException(
                        status_code=409,
                        detail="Save a valid draft quotation before approving this request.",
                    )
                expected_days = (request.end_date - request.start_date).days
                try:
                    rental_subtotal = (
                        quotation.daily_rate * expected_days
                    ).quantize(Decimal("0.01"))
                    before_discount = (
                        rental_subtotal
                        + quotation.transportation_charge
                        + quotation.mobilization_charge
                        + quotation.other_charges
                    )
                    expected_total = (
                        before_discount - quotation.discount
                    ).quantize(Decimal("0.01"))
                except (InvalidOperation, TypeError):
                    raise HTTPException(
                        status_code=409,
                        detail="The saved draft quotation contains invalid amounts.",
                    ) from None
                if (
                    quotation.daily_rate <= 0
                    or quotation.estimated_delivery_date is None
                    or quotation.estimated_delivery_date > request.end_date
                    or expected_days <= 0
                    or quotation.rental_days != expected_days
                    or quotation.rental_subtotal != rental_subtotal
                    or min(
                        quotation.transportation_charge,
                        quotation.mobilization_charge,
                        quotation.other_charges,
                    ) < 0
                    or quotation.discount < 0
                    or quotation.discount > before_discount
                    or quotation.total_amount < 0
                    or quotation.total_amount != expected_total
                ):
                    raise HTTPException(
                        status_code=409,
                        detail="The saved draft quotation is incomplete or invalid.",
                    )
            request.status = status_data.status
            notification_status = f"rental_request_{status_data.status}"
            review_message = (
                f"Your request for {request.rental_listing.catalogue_entry.name} "
                f"(request RR-{request.id}) was {status_data.status}."
            )
            if status_data.reason:
                reason_label = (
                    "Approval note"
                    if status_data.status == "approved"
                    else "Rejection reason"
                )
                review_message = f"{review_message} {reason_label}: {status_data.reason}"
            db.add(NotificationModel(
                customer_id=request.customer_id,
                rental_request_id=request.id,
                booking_status=notification_status,
                title=f"Equipment request {status_data.status}",
                message=review_message,
            ))
    else:
        if request.status in {"confirmed", "rejected", "closed", "declined", "cancelled"}:
            raise HTTPException(status_code=409, detail="This rental request can no longer be updated.")
        request.status = status_data.status
    try:
        db.commit()
        db.refresh(request)
    except SQLAlchemyError:
        db.rollback()
        raise HTTPException(status_code=503, detail="The rental request could not be updated.") from None
    return RentalRequestAdminRead(
        id=request.id,
        customer_id=request.customer_id,
        customer_name=request.customer.full_name,
        customer_email=request.customer.email,
        customer_phone=request.customer.phone,
        rental_listing_id=request.rental_listing_id,
        equipment_name=request.rental_listing.catalogue_entry.name,
        category=request.rental_listing.catalogue_entry.category,
        equipment_size=request.rental_listing.catalogue_entry.equipment_size,
        start_date=request.start_date,
        end_date=request.end_date,
        delivery_address=request.delivery_address,
        daily_rate_at_request=request.daily_rate_at_request,
        notes=request.notes,
        status=request.status,
        created_at=request.created_at,
    )

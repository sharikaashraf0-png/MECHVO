
from datetime import date, datetime, timedelta, timezone
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, model_validator
from sqlalchemy import (
    Table, Column, Integer, String, Text, Date,
    DateTime, ForeignKey, CheckConstraint,
    select, insert, update, delete, func,
)
from sqlalchemy.orm import Session

from app.auth import get_current_user, get_db
from app.models import Base, User
from app.customer_assistant import _enforce_assistant_rate_limit
from app.rental_listings import (
    list_rental_listings,
    list_rental_listings_for_dates,
)


router = APIRouter(
    prefix="/customer-assistant/workspace",
    tags=["Customer AI Workspace"],
)


items = Table(
    "customer_ai_workspace_items",
    Base.metadata,

    Column("id", Integer, primary_key=True),

    Column(
        "customer_id",
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    ),

    Column("kind", String(20), nullable=False),
    Column("title", String(150), nullable=False),
    Column("notes", Text, nullable=False),

    Column("listing_id", Integer, nullable=True),

    Column("start_date", Date, nullable=True),
    Column("end_date", Date, nullable=True),

    Column("last_status", String(30), nullable=True),

    Column(
        "last_checked_at",
        DateTime(timezone=True),
        nullable=True,
    ),

    Column(
        "created_at",
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    ),

    CheckConstraint(
        "kind IN ('project', 'watch')",
        name="ck_customer_ai_workspace_kind",
    ),
)


class DateSearch(BaseModel):
    listing_id: int = Field(gt=0)

    start_date: date
    end_date: date

    @model_validator(mode="after")
    def validate_dates(self):
        validate_window(self.start_date, self.end_date)
        return self


def validate_window(start, end):

    if start < date.today():
        raise ValueError("Choose a current or future start date.")

    if not 1 <= (end - start).days <= 90:
        raise ValueError("Choose a rental duration of 1 to 90 days.")

    if start > date.today() + timedelta(days=365):
        raise ValueError("Choose a start date within the next year.")


class WorkspaceCreate(BaseModel):

    kind: Literal["project", "watch"]

    title: str = Field(min_length=1, max_length=150)
    notes: str = Field(default="", max_length=2000)

    listing_id: int | None = Field(default=None, gt=0)

    start_date: date | None = None
    end_date: date | None = None

    @model_validator(mode="after")
    def validate_item(self):

        self.title = self.title.strip()

        if not self.title:
            raise ValueError("Enter a project or watch name.")

        if self.kind == "watch":

            if (
                self.listing_id is None or
                self.start_date is None or
                self.end_date is None
            ):
                raise ValueError("Choose equipment and rental dates.")

            validate_window(self.start_date, self.end_date)

        elif any(
            value is not None
            for value in (
                self.listing_id,
                self.start_date,
                self.end_date,
            )
        ):
            raise ValueError("Use project notes for general project plans.")

        return self


def customer_only(
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "customer":
        raise HTTPException(403, "Customer access only.")

    return current_user


def public_item(row):
    result = dict(row)
    result.pop("customer_id", None)
    return result


def find_listing(db, current_user, listing_id):

    for listing in list_rental_listings(db, current_user):

        if listing.id == listing_id and listing.is_active:
            return listing

    raise HTTPException(404, "Active equipment listing not found.")


def check_dates(db, listing_id, start, end):

    listings = list_rental_listings_for_dates(
        db,
        start,
        end,
    )

    for listing in listings:

        if listing.id != listing_id:
            continue

        if (
            listing.is_active and
            listing.can_book and
            listing.available_stock > 0 and
            listing.daily_rate is not None
        ):
            return {
                "available": True,
                "start_date": start,
                "end_date": end,
                "available_stock": listing.available_stock,
                "daily_rate": str(listing.daily_rate),
                "estimated_rent": str(
                    listing.daily_rate * (end - start).days
                ),
            }

    return {
        "available": False,
        "start_date": start,
        "end_date": end,
    }


def alternative_dates(db, data):

    results = []

    for offset in range(8):

        start = data.start_date + timedelta(days=offset)
        end = data.end_date + timedelta(days=offset)

        result = check_dates(
            db,
            data.listing_id,
            start,
            end,
        )

        if result["available"]:
            results.append(result)

        if len(results) >= 3:
            break

    return results


@router.get("")
def get_workspace(
    db: Session = Depends(get_db),
    current_user: User = Depends(customer_only),
):
    rows = db.execute(
        select(items)
        .where(items.c.customer_id == current_user.id)
        .order_by(items.c.created_at.desc(), items.c.id.desc())
        .limit(30)
    ).mappings().all()

    return [public_item(row) for row in rows]


@router.post("")
def create_workspace_item(
    data: WorkspaceCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(customer_only),
):

    title = data.title

    if data.kind == "watch":
        listing = find_listing(
            db, current_user, data.listing_id
        )
        title = listing.name

    db.execute(
        select(User.id)
        .where(User.id == current_user.id)
        .with_for_update()
    ).scalar_one()

    count = db.execute(
        select(func.count())
        .select_from(items)
        .where(items.c.customer_id == current_user.id)
    ).scalar_one()

    if count >= 30:
        raise HTTPException(
            409,
            "Workspace limit reached. Remove an old project or watch.",
        )

    values = data.model_dump()
    values["title"] = title
    values["customer_id"] = current_user.id

    row = db.execute(
        insert(items)
        .values(**values)
        .returning(items)
    ).mappings().one()

    response = public_item(row)

    db.commit()

    return response


@router.post("/find-dates")
def find_alternative_dates(
    data: DateSearch,
    db: Session = Depends(get_db),
    current_user: User = Depends(customer_only),
):
    _enforce_assistant_rate_limit(current_user.id)

    listing = find_listing(
        db, current_user, data.listing_id
    )

    return {
        "listing_id": listing.id,
        "name": listing.name,
        "options": alternative_dates(db, data),
        "reservation_created": False,
    }


@router.post("/{item_id}/check")
def refresh_watch(
    item_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(customer_only),
):
    _enforce_assistant_rate_limit(current_user.id)

    row = db.execute(
        select(items)
        .where(
            items.c.id == item_id,
            items.c.customer_id == current_user.id,
            items.c.kind == "watch",
        )
        .with_for_update()
    ).mappings().first()

    if row is None:
        raise HTTPException(404, "Availability watch not found.")

    previous = row["last_status"]

    details = None

    if row["start_date"] < date.today():
        status = "expired"
    else:
        details = check_dates(
            db,
            row["listing_id"],
            row["start_date"],
            row["end_date"],
        )

        status = (
            "available"
            if details["available"]
            else "unavailable"
        )

    updated = db.execute(
        update(items)
        .where(
            items.c.id == item_id,
            items.c.customer_id == current_user.id,
        )
        .values(
            last_status=status,
            last_checked_at=datetime.now(timezone.utc),
        )
        .returning(items)
    ).mappings().one()

    response = public_item(updated)

    db.commit()

    return {
        "item": response,
        "status_changed": (
            previous is not None and previous != status
        ),
        "details": details,
    }


@router.delete("/{item_id}")
def remove_workspace_item(
    item_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(customer_only),
):
    result = db.execute(
        delete(items)
        .where(
            items.c.id == item_id,
            items.c.customer_id == current_user.id,
        )
    )

    if result.rowcount != 1:
        raise HTTPException(404, "Workspace item not found.")

    db.commit()

    return {"removed": True}

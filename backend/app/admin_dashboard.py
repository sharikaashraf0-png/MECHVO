"""Admin-only summary data for the MECHVO dashboard."""

import calendar
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import and_, case, func, or_, select
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.auth import get_current_user, get_db
from app.equipment_availability import (
    calculated_availability_status,
    currently_rented_equipment_ids,
)
from app.models import (
    AdminNotification as AdminNotificationModel,
    Booking as BookingModel,
    EquipmentCatalogue as EquipmentCatalogueModel,
    Equipment as EquipmentModel,
    Maintenance as MaintenanceModel,
    Payment as PaymentModel,
    Quotation as QuotationModel,
    RentalListing as RentalListingModel,
    RentalRequest as RentalRequestModel,
    User as UserModel,
)
from app.schemas import AdminDashboardRead

router = APIRouter(prefix="/admin/dashboard", tags=["Admin Dashboard"])
DashboardPeriod = Literal["today", "this_week", "this_month"]
BOOKING_STATUSES = (
    "pending",
    "approved",
    "rejected",
    "active",
    "completed",
    "cancellation_requested",
    "cancelled",
)
EQUIPMENT_STATUSES = ("available", "rented", "maintenance", "unavailable")
PAYMENT_STATUSES = ("paid", "pending", "failed", "refunded")
ZERO = Decimal("0.00")
BUSINESS_TIMEZONE = ZoneInfo("Asia/Kolkata")


def require_dashboard_admin(
    current_user: UserModel = Depends(get_current_user),
) -> UserModel:
    """Restrict dashboard aggregates to authenticated Admin accounts."""
    if current_user.role != "admin":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Only Admin accounts can view dashboard data.",
        )
    return current_user


def _period_buckets(
    period: DashboardPeriod, now: datetime
) -> tuple[datetime, datetime, list[tuple[datetime, datetime, str]]]:
    local_now = now.astimezone(BUSINESS_TIMEZONE)
    today = local_now.date()
    if period == "today":
        start = datetime.combine(today, time.min, tzinfo=BUSINESS_TIMEZONE)
        buckets = [
            (
                start + timedelta(hours=4 * index),
                start + timedelta(hours=4 * (index + 1)),
                f"{index * 4:02d}:00",
            )
            for index in range(6)
        ]
        return start, start + timedelta(days=1), buckets

    if period == "this_week":
        week_start = today - timedelta(days=today.weekday())
        start = datetime.combine(week_start, time.min, tzinfo=BUSINESS_TIMEZONE)
        buckets = [
            (
                start + timedelta(days=index),
                start + timedelta(days=index + 1),
                (week_start + timedelta(days=index)).strftime("%a"),
            )
            for index in range(7)
        ]
        return start, start + timedelta(days=7), buckets

    month_start_date = today.replace(day=1)
    days_in_month = calendar.monthrange(today.year, today.month)[1]
    month_end_date = month_start_date + timedelta(days=days_in_month)
    start = datetime.combine(month_start_date, time.min, tzinfo=BUSINESS_TIMEZONE)
    month_end = datetime.combine(month_end_date, time.min, tzinfo=BUSINESS_TIMEZONE)
    buckets = []
    for index in range(6):
        first_day = (days_in_month * index) // 6
        last_day = (days_in_month * (index + 1)) // 6
        bucket_start = start + timedelta(days=first_day)
        bucket_end = start + timedelta(days=last_day)
        buckets.append(
            (bucket_start, bucket_end, f"{first_day + 1}-{last_day}")
        )
    return start, month_end, buckets


def _count_by_status(statement, status_column, statuses):
    rows = statement.group_by(status_column).all()
    counts = {value: 0 for value in statuses}
    for value, count in rows:
        counts[str(value)] = int(count)
    return counts


@router.get("", response_model=AdminDashboardRead)
def read_admin_dashboard(
    period: DashboardPeriod = Query(default="this_month"),
    db: Session = Depends(get_db),
    current_user: UserModel = Depends(require_dashboard_admin),
) -> AdminDashboardRead:
    """Return safe aggregate and recent-record data for the current Admin."""
    now = datetime.now(timezone.utc)
    period_start, period_end, buckets = _period_buckets(period, now)

    period_start = period_start.astimezone(timezone.utc)
    period_end = period_end.astimezone(timezone.utc)
    buckets = [
        (
            start.astimezone(timezone.utc),
            end.astimezone(timezone.utc),
            label,
        )
        for start, end, label in buckets
    ]
    today = now.astimezone(BUSINESS_TIMEZONE).date()
    due_soon_limit = today + timedelta(days=7)

    try:
        equipment_rows = db.execute(
            select(EquipmentModel.id, EquipmentModel.availability_status)
        ).all()
        rented_equipment_ids = currently_rented_equipment_ids(
            db,
            {equipment_id for equipment_id, _ in equipment_rows},
            date.today(),
        )
        equipment_counts = {value: 0 for value in EQUIPMENT_STATUSES}
        for equipment_id, stored_status in equipment_rows:
            effective_status = calculated_availability_status(
                stored_status,
                equipment_id in rented_equipment_ids,
            )
            equipment_counts[effective_status] = (
                equipment_counts.get(effective_status, 0) + 1
            )
        customer_count = int(
            db.scalar(
                select(func.count(UserModel.id)).where(UserModel.role == "customer")
            )
            or 0
        )
        booking_counts = _count_by_status(
            db.query(BookingModel.booking_status, func.count(BookingModel.id)),
            BookingModel.booking_status,
            BOOKING_STATUSES,
        )
        accepted_quotation_total = (
            select(QuotationModel.total_amount)
            .where(
                QuotationModel.booking_id == BookingModel.id,
                QuotationModel.status == "Accepted",
            )
            .correlate(BookingModel)
            .scalar_subquery()
        )
        booking_value_total = db.scalar(
            select(
                func.coalesce(
                    func.sum(
                        func.coalesce(
                            accepted_quotation_total,
                            BookingModel.total_amount,
                        )
                    ),
                    ZERO,
                )
            ).where(
                BookingModel.booking_status.in_(("approved", "active", "completed")),
                or_(
                    BookingModel.customer_confirmation_required.is_(False),
                    BookingModel.customer_confirmed_at.is_not(None),
                ),
            )
        ) or ZERO
        recent_bookings = db.execute(
            select(
                BookingModel.id,
                BookingModel.rental_request_id,
                UserModel.full_name,
                EquipmentModel.name,
                BookingModel.start_date,
                BookingModel.end_date,
                BookingModel.total_amount,
                BookingModel.booking_status,
                BookingModel.created_at,
            )
            .join(UserModel, BookingModel.customer_id == UserModel.id)
            .join(EquipmentModel, BookingModel.equipment_id == EquipmentModel.id)
            .order_by(BookingModel.created_at.desc(), BookingModel.id.desc())
            .limit(5)
        ).all()
        linked_booking_exists = select(BookingModel.id).where(
            BookingModel.rental_request_id == RentalRequestModel.id
        ).exists()
        recent_rental_requests = db.execute(
            select(
                RentalRequestModel.id,
                UserModel.full_name,
                EquipmentCatalogueModel.name,
                RentalRequestModel.start_date,
                RentalRequestModel.end_date,
                RentalRequestModel.status,
                RentalRequestModel.created_at,
            )
            .join(UserModel, RentalRequestModel.customer_id == UserModel.id)
            .join(
                RentalListingModel,
                RentalRequestModel.rental_listing_id == RentalListingModel.id,
            )
            .join(
                EquipmentCatalogueModel,
                RentalListingModel.catalogue_entry_id == EquipmentCatalogueModel.id,
            )
            .where(~linked_booking_exists)
            .order_by(
                RentalRequestModel.created_at.desc(),
                RentalRequestModel.id.desc(),
            )
            .limit(5)
        ).all()

        payment_rows = db.query(
            PaymentModel.payment_status,
            func.count(PaymentModel.id),
            func.coalesce(func.sum(PaymentModel.amount), ZERO),
        ).group_by(PaymentModel.payment_status).all()
        payment_statuses = {
            value: {"count": 0, "amount": ZERO} for value in PAYMENT_STATUSES
        }
        for payment_status, count, amount in payment_rows:
            payment_statuses[str(payment_status)] = {
                "count": int(count),
                "amount": amount,
            }
        completed_transaction_count = db.scalar(
            select(func.count(func.distinct(PaymentModel.booking_id))).where(
                PaymentModel.payment_status == "paid"
            )
        ) or 0

        bounded_end = min(period_end, now + timedelta(microseconds=1))
        bucket_case = case(
            *(
                (
                    and_(
                        PaymentModel.paid_at >= bucket_start,
                        PaymentModel.paid_at < bucket_end,
                    ),
                    index,
                )
                for index, (bucket_start, bucket_end, _) in enumerate(buckets)
            ),
            else_=None,
        )
        revenue_rows = db.execute(
            select(
                bucket_case.label("bucket_index"),
                EquipmentModel.category,
                func.sum(PaymentModel.amount),
            )
            .join(BookingModel, PaymentModel.booking_id == BookingModel.id)
            .join(EquipmentModel, BookingModel.equipment_id == EquipmentModel.id)
            .where(
                PaymentModel.payment_status == "paid",
                PaymentModel.paid_at >= period_start,
                PaymentModel.paid_at < bounded_end,
            )
            .group_by(bucket_case, EquipmentModel.category)
        ).all()

        bucket_totals = [ZERO for _ in buckets]
        category_totals: dict[str, Decimal] = {}
        for bucket_index, category, amount in revenue_rows:
            if bucket_index is None:
                continue
            bucket_totals[int(bucket_index)] += amount
            category_totals[str(category)] = (
                category_totals.get(str(category), ZERO) + amount
            )

        maintenance_rows = db.execute(
            select(
                EquipmentModel.name,
                MaintenanceModel.maintenance_type,
                MaintenanceModel.description,
                MaintenanceModel.maintenance_date,
            )
            .join(
                EquipmentModel,
                MaintenanceModel.equipment_id == EquipmentModel.id,
            )
            .where(
                func.lower(MaintenanceModel.maintenance_status) == "scheduled",
                MaintenanceModel.maintenance_date <= due_soon_limit,
            )
            .order_by(MaintenanceModel.maintenance_date.asc())
            .limit(5)
        ).all()
        maintenance_alerts = [
            {
                "equipment_name": equipment_name,
                "maintenance_type": maintenance_type,
                "description": description,
                "maintenance_date": maintenance_date,
                "urgency": "overdue" if maintenance_date < today else "due_soon",
            }
            for equipment_name, maintenance_type, description, maintenance_date
            in maintenance_rows
        ]

        notification_rows = db.execute(
            select(
                AdminNotificationModel.id,
                AdminNotificationModel.title,
                AdminNotificationModel.message,
                AdminNotificationModel.is_read,
                AdminNotificationModel.created_at,
            )
            .where(AdminNotificationModel.admin_id == current_user.id)
            .order_by(
                AdminNotificationModel.created_at.desc(),
                AdminNotificationModel.id.desc(),
            )
            .limit(5)
        ).all()
    except SQLAlchemyError:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Dashboard data could not be loaded. Check the database connection and schema.",
        ) from None

    return AdminDashboardRead(
        period=period,
        equipment_counts=equipment_counts,
        customer_count=customer_count,
        booking_counts=booking_counts,
        booking_value_total=booking_value_total,
        completed_transaction_count=int(completed_transaction_count),
        recent_bookings=[
            {
                "id": booking_id,
                "rental_request_id": rental_request_id,
                "customer_name": customer_name,
                "equipment_name": equipment_name,
                "start_date": start_date,
                "end_date": end_date,
                "total_amount": total_amount,
                "booking_status": booking_status,
                "created_at": created_at,
            }
            for (
                booking_id,
                rental_request_id,
                customer_name,
                equipment_name,
                start_date,
                end_date,
                total_amount,
                booking_status,
                created_at,
            ) in recent_bookings
        ],
        recent_rental_requests=[
            {
                "id": request_id,
                "customer_name": customer_name,
                "equipment_name": equipment_name,
                "start_date": start_date,
                "end_date": end_date,
                "status": request_status,
                "created_at": created_at,
            }
            for (
                request_id,
                customer_name,
                equipment_name,
                start_date,
                end_date,
                request_status,
                created_at,
            ) in recent_rental_requests
        ],
        payment_statuses=payment_statuses,
        collected_total=sum(bucket_totals, ZERO),
        revenue_buckets=[
            {"label": label, "amount": bucket_totals[index]}
            for index, (_, _, label) in enumerate(buckets)
        ],
        equipment_revenue=[
            {"category": category, "amount": amount}
            for category, amount in sorted(
                category_totals.items(), key=lambda item: item[1], reverse=True
            )
        ],
        maintenance_alerts=maintenance_alerts,
        admin_notifications=[
            {
                "id": notification_id,
                "title": title,
                "message": message,
                "is_read": is_read,
                "created_at": created_at,
            }
            for notification_id, title, message, is_read, created_at in notification_rows
        ],
    )

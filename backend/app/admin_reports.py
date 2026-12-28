"""Database-backed MECHVO reporting and analytics."""

from datetime import datetime, timedelta
from typing import Literal
from zoneinfo import ZoneInfo

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from app.auth import get_db, get_current_user
from app.models import User

router = APIRouter(
    prefix="/admin/reports",
    tags=["Admin Reports"]
)

ReportPeriod = Literal[
    "last_7_days",
    "last_30_days",
    "this_quarter",
    "year_to_date"
]

TIMEZONE = ZoneInfo("Asia/Kolkata")

ELIGIBLE = """
    b.booking_status IN ('approved', 'active', 'completed')
    AND (
        NOT COALESCE(b.customer_confirmation_required, FALSE)
        OR b.customer_confirmed_at IS NOT NULL
    )
"""


def require_reports_admin(
    user: User = Depends(get_current_user)
):
    if user.role != "admin":
        raise HTTPException(
            status_code=403,
            detail="Only administrators can access reports."
        )

    return user


def report_dates(period):
    today = datetime.now(TIMEZONE).date()

    if period == "last_7_days":
        start = today - timedelta(days=6)

    elif period == "last_30_days":
        start = today - timedelta(days=29)

    elif period == "this_quarter":
        month = ((today.month - 1) // 3) * 3 + 1
        start = today.replace(month=month, day=1)

    else:
        start = today.replace(month=1, day=1)

    return start, today


@router.get("")
def read_admin_reports(
    period: ReportPeriod = "last_30_days",
    db: Session = Depends(get_db),
    current_user: User = Depends(require_reports_admin)
):
    start, end = report_dates(period)

    params = {
        "start": start,
        "end": end
    }

    def rows(sql):
        return [
            dict(row)
            for row in db.execute(
                text(sql), params
            ).mappings().all()
        ]

    def one(sql):
        return rows(sql)[0]

    try:

        booking_summary = one(f"""
            SELECT
                COUNT(*) AS total_bookings,

                COUNT(*) FILTER (
                    WHERE {ELIGIBLE}
                ) AS confirmed_bookings,

                COALESCE(
                    SUM(b.total_amount) FILTER (
                        WHERE {ELIGIBLE}
                    ), 0
                ) AS confirmed_booking_value

            FROM bookings b

            WHERE
                (b.created_at AT TIME ZONE
                'Asia/Kolkata')::date
                BETWEEN :start AND :end
        """)

        payment_summary = one("""
            SELECT
                COUNT(*) AS payment_count,
                COALESCE(SUM(amount), 0)
                    AS recorded_income

            FROM payments

            WHERE payment_status = 'paid'

            AND
                (paid_at AT TIME ZONE
                'Asia/Kolkata')::date
                BETWEEN :start AND :end
        """)

        maintenance_summary = one("""
            SELECT
                COUNT(*) AS completed_services,

                COUNT(*) FILTER (
                    WHERE cost IS NULL
                ) AS missing_cost_records,

                COALESCE(SUM(cost), 0)
                    AS maintenance_cost

            FROM maintenance

            WHERE LOWER(TRIM(maintenance_status))
                = 'completed'

            AND maintenance_date
                BETWEEN :start AND :end
        """)

        fleet = one("""
            SELECT COUNT(*) AS total_equipment
            FROM equipment
        """)

        # Count distinct booked asset-days.
        # Overlapping bookings are not counted twice.
        # This is booking-based utilization, not meter usage.

        utilization = one(f"""
            WITH asset_days AS (
                SELECT DISTINCT
                    b.equipment_id,
                    day.value::date AS rental_day

                FROM bookings b

                CROSS JOIN LATERAL generate_series(
                    GREATEST(b.start_date, :start),
                    LEAST(b.end_date, :end),
                    INTERVAL '1 day'
                ) AS day(value)

                WHERE {ELIGIBLE}

                AND b.start_date <= :end
                AND b.end_date >= :start
            )

            SELECT COUNT(*) AS booked_asset_days
            FROM asset_days
        """)

        fleet_days = (
            fleet["total_equipment"]
            * ((end - start).days + 1)
        )

        utilization_percent = (
            round(
                utilization["booked_asset_days"]
                / fleet_days * 100,
                2
            )
            if fleet_days else None
        )

        # Actual booking activity by asset.

        equipment_performance = rows(f"""
            WITH selected_bookings AS (
                SELECT b.*
                FROM bookings b

                WHERE {ELIGIBLE}

                AND
                    (b.created_at AT TIME ZONE
                    'Asia/Kolkata')::date
                    BETWEEN :start AND :end
            ),

            paid AS (
                SELECT
                    booking_id,
                    SUM(amount) AS paid_amount

                FROM payments

                WHERE payment_status = 'paid'
                GROUP BY booking_id
            )

            SELECT
                e.id AS equipment_id,
                e.name AS equipment_name,
                e.category,
                COUNT(b.id) AS bookings,
                SUM(b.total_amount) AS booking_value,
                COALESCE(SUM(p.paid_amount), 0)
                    AS recorded_paid

            FROM selected_bookings b

            JOIN equipment e
                ON e.id = b.equipment_id

            LEFT JOIN paid p
                ON p.booking_id = b.id

            GROUP BY e.id, e.name, e.category

            ORDER BY bookings DESC, e.id
        """)

        customer_activity = one(f"""
            SELECT
                COUNT(*) AS active_customers,

                COUNT(*) FILTER (
                    WHERE booking_count > 1
                ) AS repeat_customers,

                COALESCE(SUM(booking_count), 0)
                    AS confirmed_bookings

            FROM (
                SELECT
                    b.customer_id,
                    COUNT(*) AS booking_count

                FROM bookings b

                WHERE {ELIGIBLE}

                AND
                    (b.created_at AT TIME ZONE
                    'Asia/Kolkata')::date
                    BETWEEN :start AND :end

                GROUP BY b.customer_id
            ) customer_counts
        """)

        # Current ledger, deliberately independent
        # of the selected historical reporting period.

        ledger = one(f"""
            WITH paid AS (
                SELECT
                    booking_id,
                    SUM(amount) AS paid_amount

                FROM payments

                WHERE payment_status = 'paid'

                GROUP BY booking_id
            )

            SELECT
                COUNT(*) AS payable_bookings,

                COALESCE(SUM(b.total_amount), 0)
                    AS booking_total,

                COALESCE(SUM(p.paid_amount), 0)
                    AS paid_total,

                COALESCE(
                    SUM(
                        GREATEST(
                            b.total_amount -
                            COALESCE(p.paid_amount, 0),
                            0
                        )
                    ), 0
                ) AS outstanding,

                COALESCE(
                    SUM(
                        GREATEST(
                            COALESCE(p.paid_amount, 0)
                            - b.total_amount,
                            0
                        )
                    ), 0
                ) AS overpaid

            FROM bookings b

            LEFT JOIN paid p
                ON p.booking_id = b.id

            WHERE {ELIGIBLE}
        """)

        ledger["collection_percent"] = (
            round(
                float(
                    (
                        ledger["booking_total"]
                        - ledger["outstanding"]
                    ) / ledger["booking_total"]
                ) * 100,
                2
            )
            if ledger["booking_total"] > 0
            else None
        )

        # Monthly charts use the selected date range.

        monthly_trends = rows("""
            WITH months AS (
                SELECT generate_series(
                    date_trunc(
                        'month',
                        CAST(:start AS timestamp)
                    ),
                    date_trunc(
                        'month',
                        CAST(:end AS timestamp)
                    ),
                    INTERVAL '1 month'
                )::date AS month
            ),

            revenue AS (
                SELECT
                    date_trunc(
                        'month',
                        paid_at AT TIME ZONE
                        'Asia/Kolkata'
                    )::date AS month,

                    SUM(amount) AS income

                FROM payments

                WHERE payment_status = 'paid'

                AND
                    (paid_at AT TIME ZONE
                    'Asia/Kolkata')::date
                    BETWEEN :start AND :end

                GROUP BY 1
            ),

            booking_counts AS (
                SELECT
                    date_trunc(
                        'month',
                        created_at AT TIME ZONE
                        'Asia/Kolkata'
                    )::date AS month,

                    COUNT(*) AS bookings

                FROM bookings

                WHERE
                    (created_at AT TIME ZONE
                    'Asia/Kolkata')::date
                    BETWEEN :start AND :end

                GROUP BY 1
            )

            SELECT
                TO_CHAR(m.month, 'YYYY-MM') AS month,

                COALESCE(r.income, 0)
                    AS recorded_income,

                COALESCE(b.bookings, 0)
                    AS bookings

            FROM months m

            LEFT JOIN revenue r
                ON r.month = m.month

            LEFT JOIN booking_counts b
                ON b.month = m.month

            ORDER BY m.month
        """)

        maintenance_details = rows("""
            SELECT
                m.id AS maintenance_id,
                e.name AS equipment_name,
                m.maintenance_type,
                m.maintenance_date,
                m.cost

            FROM maintenance m

            JOIN equipment e
                ON e.id = m.equipment_id

            WHERE LOWER(TRIM(m.maintenance_status))
                = 'completed'

            AND m.maintenance_date
                BETWEEN :start AND :end

            ORDER BY m.maintenance_date DESC, m.id
        """)

        booking_statuses = rows("""
            SELECT
                booking_status AS status,
                COUNT(*) AS bookings

            FROM bookings

            WHERE
                (created_at AT TIME ZONE
                'Asia/Kolkata')::date
                BETWEEN :start AND :end

            GROUP BY booking_status
            ORDER BY booking_status
        """)

        return {
            "source": "database",
            "currency": "INR",
            "period": period,
            "start_date": start,
            "end_date": end,
            "generated_at": datetime.now(TIMEZONE),

            "summary": {
                **booking_summary,
                **payment_summary,
                **maintenance_summary,
                **fleet,

                "booked_asset_days":
                    utilization["booked_asset_days"],

                "fleet_calendar_days": fleet_days,

                "booking_utilization_percent":
                    utilization_percent,

                "most_rented_equipment": (
                    equipment_performance[0]
                    if equipment_performance
                    else None
                ),

                "income_less_maintenance": (
                    payment_summary["recorded_income"]
                    - maintenance_summary["maintenance_cost"]
                )
            },

            "monthly_trends": monthly_trends,
            "equipment_performance": equipment_performance,
            "customer_activity": customer_activity,
            "current_ledger": ledger,
            "maintenance_details": maintenance_details,
            "booking_statuses": booking_statuses,

            "limitations": [
                "Payments are manually recorded ledger entries.",
                "Refunded payments are excluded from recorded income.",
                "Utilization measures booked calendar days, not actual operating hours.",
                "Current fleet size is used for historical utilization.",
                "Current outstanding balance is independent of the selected date filter.",
                "Equipment payment totals cover selected bookings across all payment dates.",
                "Income less maintenance is not net profit.",
                "Database reports contain recorded historical data. Experimental ML forecasts are provided separately using synthetic training data and scenario assumptions."
            ]
        }

    except SQLAlchemyError as exc:
        db.rollback()

        raise HTTPException(
            status_code=503,
            detail="Reports could not be loaded from the database."
        ) from exc


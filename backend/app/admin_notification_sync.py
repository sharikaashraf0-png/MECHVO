
"""Synchronize administrator alerts from recorded MECHVO activities."""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from sqlalchemy import Date, bindparam, text


EVENT_QUERIES = [

    """
    SELECT
        'booking_created:' || id AS event_key,
        id AS booking_id,
        'booking_created' AS event_type,
        'New booking BK-' || id AS title,
        'A booking record was created. Review the booking details.' AS message,
        created_at AS occurred_at
    FROM bookings
    WHERE created_at IS NOT NULL
    """,

    """
    SELECT
        'support_created:' || id,
        CAST(NULL AS INTEGER),
        'support_created',
        'Customer support request',
        'Support request ' || request_number || ' was submitted. Review the support inbox.',
        created_at
    FROM support_requests
    WHERE created_at IS NOT NULL
    """,

    """
    SELECT
        'payment_paid:' || id,
        booking_id,
        'payment_recorded',
        'Payment recorded for BK-' || booking_id,
        'A payment of INR ' || CAST(amount AS TEXT) || ' was recorded as paid.',
        COALESCE(paid_at, created_at)
    FROM payments
    WHERE LOWER(payment_status) = 'paid'
    """,

    """
    SELECT
        'maintenance_created:' || id,
        CAST(NULL AS INTEGER),
        'maintenance_created',
        'Maintenance record created',
        'A maintenance record was created for equipment #' || equipment_id || '.',
        created_at
    FROM maintenance
    WHERE created_at IS NOT NULL
    """,

    """
    SELECT
        'breakdown_reported:' || id,
        CAST(NULL AS INTEGER),
        'breakdown_reported',
        'Equipment breakdown reported',
        'Review the breakdown report for equipment #' || equipment_id || '.',
        COALESCE(reported_at, created_at)
    FROM equipment_breakdown_reports
    """,

    """
    SELECT
        'return_tomorrow:' || id || ':' || CAST(end_date AS TEXT),
        id,
        'return_tomorrow',
        'Upcoming equipment return',
        'Booking BK-' || id || ' is scheduled to end tomorrow.',
        CURRENT_TIMESTAMP
    FROM bookings
    WHERE LOWER(booking_status) = 'active'
      AND end_date =
          :tomorrow
    """,

    """
    SELECT
        'return_today:' || id || ':' || CAST(end_date AS TEXT),
        id,
        'return_due_today',
        'Equipment return due today',
        'Booking BK-' || id || ' is scheduled to end today.',
        CURRENT_TIMESTAMP
    FROM bookings
    WHERE LOWER(booking_status) = 'active'
      AND end_date =
          :today
    """,

    """
    SELECT
        'return_overdue:' || id || ':' || CAST(end_date AS TEXT),
        id,
        'return_overdue',
        'Overdue equipment return',
        'Booking BK-' || id || ' remains active after its scheduled end date. Verify the return status.',
        CURRENT_TIMESTAMP
    FROM bookings
    WHERE LOWER(booking_status) = 'active'
      AND end_date <
          :today
    """,

    """
    SELECT
        'service_due:' || id || ':' || CAST(next_service_date AS TEXT),
        CAST(NULL AS INTEGER),
        'maintenance_service_due',
        'Scheduled equipment service',
        'The recorded service date for equipment #' || equipment_id || ' has been reached. Verify the current maintenance schedule.',
        CURRENT_TIMESTAMP
    FROM maintenance
    WHERE next_service_date IS NOT NULL
      AND next_service_date <=
          :today
      AND NOT EXISTS (
          SELECT 1
          FROM maintenance newer
          WHERE newer.equipment_id = maintenance.equipment_id
            AND LOWER(newer.maintenance_status) = 'completed'
            AND newer.maintenance_date >= maintenance.next_service_date
            AND newer.id <> maintenance.id
      )
    """

]



def sync_admin_notifications(db, admin_id):
    """Insert missing alerts without duplicating existing notifications."""

    today = datetime.now(ZoneInfo("Asia/Kolkata")).date()
    tomorrow = today + timedelta(days=1)
    inserted = 0

    for query in EVENT_QUERIES:
        statement = text(
            """
            WITH source (
                event_key,
                booking_id,
                event_type,
                title,
                message,
                occurred_at
            ) AS (
            """ + query + """
            )
            INSERT INTO admin_notifications (
                admin_id,
                event_key,
                booking_id,
                event_type,
                title,
                message,
                is_read,
                created_at
            )
            SELECT
                :admin_id,
                source.event_key,
                source.booking_id,
                source.event_type,
                source.title,
                source.message,
                FALSE,
                COALESCE(source.occurred_at, CURRENT_TIMESTAMP)
            FROM source
            WHERE 1 = 1
            ON CONFLICT (admin_id, event_key) DO NOTHING
            """
        )

        params = {"admin_id": admin_id}

        if ":today" in query:
            statement = statement.bindparams(
                bindparam("today", type_=Date)
            )
            params["today"] = today

        if ":tomorrow" in query:
            statement = statement.bindparams(
                bindparam("tomorrow", type_=Date)
            )
            params["tomorrow"] = tomorrow

        result = db.execute(statement, params)

        if (
            db.get_bind().dialect.name == "sqlite"
            and result.rowcount < 0
        ):
            inserted += int(db.scalar(text("SELECT changes()")) or 0)
        else:
            inserted += max(result.rowcount or 0, 0)

    return inserted

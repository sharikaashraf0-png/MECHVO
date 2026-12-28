from pathlib import Path
from sqlalchemy import text
from app.auth import get_db
import json
import os
import ast

root = Path.cwd()
app = root / "app"

model_path = app / "models.py"
schema_path = app / "schemas.py"
route_path = app / "admin_notifications.py"
sync_path = app / "admin_notification_sync.py"

model_original = model_path.read_text(encoding="utf-8-sig")
schema_original = schema_path.read_text(encoding="utf-8-sig")
route_original = route_path.read_text(encoding="utf-8-sig")

model = model_original
schema = schema_original
route = route_original

# Update only AdminNotification model.

start = model.index("class AdminNotification(Base):")
before = model[:start]
section = model[start:]

old = '''booking_id: Mapped[int] = mapped_column(
        ForeignKey("bookings.id"), nullable=False
    )'''

new = '''booking_id: Mapped[int | None] = mapped_column(
        ForeignKey("bookings.id"), nullable=True
    )'''

if old not in section and new not in section:
    raise RuntimeError("Unexpected notification model structure.")

section = section.replace(old, new, 1)
model = before + section

# Allow existing and new event types in API responses.

start = schema.index("class AdminNotificationRead(BaseModel):")
end = schema.index("\nclass ", start + 1)

section = schema[start:end]

section = section.replace(
    "booking_id: int",
    "booking_id: int | None",
    1
)

section = section.replace(
    'event_type: Literal["cancellation_requested", "rental_request_confirmed"]',
    "event_type: str",
    1
)

if "event_type: str" not in section:
    raise RuntimeError("Unexpected notification schema.")

schema = schema[:start] + section + schema[end:]

# Generate notifications from actual recorded activities.
# Each event is inserted once per administrator.

sync_source = '''
"""Synchronize administrator alerts from recorded MECHVO activities."""

from sqlalchemy import text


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
        NULL::integer,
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
        'A payment of INR ' || amount::text || ' was recorded as paid.',
        COALESCE(paid_at, created_at)
    FROM payments
    WHERE LOWER(payment_status) = 'paid'
    """,

    """
    SELECT
        'maintenance_created:' || id,
        NULL::integer,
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
        NULL::integer,
        'breakdown_reported',
        'Equipment breakdown reported',
        'Review the breakdown report for equipment #' || equipment_id || '.',
        COALESCE(reported_at, created_at)
    FROM equipment_breakdown_reports
    """,

    """
    SELECT
        'return_tomorrow:' || id || ':' || end_date::text,
        id,
        'return_tomorrow',
        'Upcoming equipment return',
        'Booking BK-' || id || ' is scheduled to end tomorrow.',
        CURRENT_TIMESTAMP
    FROM bookings
    WHERE LOWER(booking_status) = 'active'
      AND end_date::date =
          (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date + 1
    """,

    """
    SELECT
        'return_today:' || id || ':' || end_date::text,
        id,
        'return_due_today',
        'Equipment return due today',
        'Booking BK-' || id || ' is scheduled to end today.',
        CURRENT_TIMESTAMP
    FROM bookings
    WHERE LOWER(booking_status) = 'active'
      AND end_date::date =
          (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date
    """,

    """
    SELECT
        'return_overdue:' || id || ':' || end_date::text,
        id,
        'return_overdue',
        'Overdue equipment return',
        'Booking BK-' || id || ' remains active after its scheduled end date. Verify the return status.',
        CURRENT_TIMESTAMP
    FROM bookings
    WHERE LOWER(booking_status) = 'active'
      AND end_date::date <
          (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date
    """,

    """
    SELECT
        'service_due:' || id || ':' || next_service_date::text,
        NULL::integer,
        'maintenance_service_due',
        'Scheduled equipment service',
        'The recorded service date for equipment #' || equipment_id || ' has been reached. Verify the current maintenance schedule.',
        CURRENT_TIMESTAMP
    FROM maintenance
    WHERE next_service_date IS NOT NULL
      AND next_service_date::date <=
          (CURRENT_TIMESTAMP AT TIME ZONE 'Asia/Kolkata')::date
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
    """Insert missing alerts for the authenticated administrator."""

    inserted = 0

    for query in EVENT_QUERIES:
        statement = text(
            """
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
            FROM (
            """ + query + """
            ) AS source (
                event_key,
                booking_id,
                event_type,
                title,
                message,
                occurred_at
            )
            ON CONFLICT (admin_id, event_key) DO NOTHING
            """
        )

        result = db.execute(statement, {"admin_id": admin_id})
        inserted += max(result.rowcount or 0, 0)

    return inserted
'''

# Connect synchronization to the existing authenticated API.

import_line = (
    "from app.admin_notification_sync import "
    "sync_admin_notifications"
)

if import_line not in route:
    anchor = "from app.auth import get_current_user, get_db"

    if anchor not in route:
        raise RuntimeError("Notification API import anchor missing.")

    route = route.replace(
        anchor,
        anchor + "\n" + import_line,
        1
    )

old = """    try:
        return list(db.scalars(statement).all())
    except SQLAlchemyError:"""

new = """    try:
        sync_admin_notifications(db, current_user.id)
        db.commit()
        return list(db.scalars(statement).all())
    except SQLAlchemyError:
        db.rollback()"""

if "sync_admin_notifications(db, current_user.id)" not in route:
    if old not in route:
        raise RuntimeError("Notification API structure changed.")

    route = route.replace(old, new, 1)

# Validate Python syntax before changing files or database.

for name, source in [
    ("models.py", model),
    ("schemas.py", schema),
    ("admin_notifications.py", route),
    ("admin_notification_sync.py", sync_source),
]:
    ast.parse(source)
    print("PASS: Syntax", name)

db = next(get_db())

try:
    # Save original notification records privately.

    rows = db.execute(text(
        "SELECT * FROM admin_notifications ORDER BY id"
    )).mappings().all()

    backup = Path(os.environ["MECHVO_NOTICE_BACKUP"])

    (backup / "admin_notifications_before.json").write_text(
        json.dumps(
            [dict(row) for row in rows],
            default=str,
            indent=2
        ),
        encoding="utf-8"
    )

    print("Original notifications:", len(rows))

    # Non-destructive migration.

    migration = [
        """
        ALTER TABLE admin_notifications
        ALTER COLUMN booking_id DROP NOT NULL
        """,
        """
        ALTER TABLE admin_notifications
        ADD COLUMN IF NOT EXISTS event_key VARCHAR(200)
        """,
        """
        CREATE UNIQUE INDEX IF NOT EXISTS
        ux_admin_notifications_admin_event
        ON admin_notifications (admin_id, event_key)
        """
    ]

    for statement in migration:
        db.execute(text(statement))

    # Test event generation and duplicate protection
    # inside a savepoint. Roll back test records.

    namespace = {}
    exec(sync_source, namespace)

    sync = namespace["sync_admin_notifications"]

    admins = db.execute(text(
        "SELECT id FROM users WHERE role = 'admin'"
    )).scalars().all()

    if not admins:
        raise RuntimeError("No administrator accounts found.")

    with db.begin_nested() as test_transaction:
        for admin_id in admins:
            first = sync(db, admin_id)
            second = sync(db, admin_id)

            print(
                "Admin:", admin_id,
                "Generated:", first,
                "Duplicate run:", second
            )

            if second != 0:
                raise RuntimeError("Duplicate prevention failed.")

        test_transaction.rollback()

    remaining = db.execute(text(
        "SELECT COUNT(*) FROM admin_notifications"
    )).scalar_one()

    if remaining != len(rows):
        raise RuntimeError("Original notification count changed.")

    # Save validated application source.

    model_path.write_text(model, encoding="utf-8")
    schema_path.write_text(schema, encoding="utf-8")
    route_path.write_text(route, encoding="utf-8")
    sync_path.write_text(sync_source, encoding="utf-8")

    db.commit()

    print("PASS: Database migration")
    print("PASS: Optional booking ID")
    print("PASS: Event schema correction")
    print("PASS: Duplicate prevention")
    print("PASS: Original notifications preserved")
    print("PASS: Automatic notification synchronization")
    print("PASS: Test notification records rolled back")

except Exception:
    db.rollback()

    model_path.write_text(model_original, encoding="utf-8")
    schema_path.write_text(schema_original, encoding="utf-8")
    route_path.write_text(route_original, encoding="utf-8")

    print("FAILED: Original application files restored.")
    raise

finally:
    db.close()

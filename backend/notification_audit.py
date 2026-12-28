from sqlalchemy import inspect, text
from app.auth import get_db
from app.models import AdminNotification

db = next(get_db())

try:
    inspector = inspect(db.get_bind())
    table = AdminNotification.__tablename__

    print("\n===== NOTIFICATION TABLE =====")
    print(table)

    for column in inspector.get_columns(table):
        print(
            column["name"],
            column["type"],
            "nullable:", column["nullable"]
        )

    print("\n===== FOREIGN KEYS =====")
    print(inspector.get_foreign_keys(table))

    print("\n===== UNIQUE CONSTRAINTS =====")
    print(inspector.get_unique_constraints(table))

    print("\n===== CHECK CONSTRAINTS =====")
    print(inspector.get_check_constraints(table))

    print("\n===== INDEXES =====")
    print(inspector.get_indexes(table))

    print("\n===== EXISTING NOTIFICATION COUNTS =====")
    for row in db.execute(text(
        f"SELECT event_type, COUNT(*) FROM {table} GROUP BY event_type"
    )):
        print(row)

    print("\n===== RELATED TABLE STRUCTURES =====")

    for name in inspector.get_table_names():
        if any(word in name for word in (
            "booking", "support", "payment", "maintenance",
            "breakdown", "mobilization", "owner", "listing"
        )):
            print("\nTABLE:", name)
            print(", ".join(
                c["name"] for c in inspector.get_columns(name)
            ))

    print("\nPASS: DATABASE INSPECTION")

finally:
    db.rollback()
    db.close()

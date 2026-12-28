from pathlib import Path
from dotenv import load_dotenv
from sqlalchemy import create_engine, text
import os

load_dotenv(Path("backend/.env"))

database_url = os.getenv("DATABASE_URL")
if not database_url:
    raise SystemExit("ERROR: DATABASE_URL was not loaded.")

engine = create_engine(database_url)

with engine.connect() as connection:
    rows = connection.execute(text("""
        SELECT id, booking_id, work_date, start_time, end_time,
               idle_hours, breakdown_hours, fuel_liters, status
        FROM equipment_usage_logs
        WHERE work_date = DATE '2027-01-01'
        ORDER BY id DESC
    """)).mappings().all()

    print("\n--- USAGE RECORD VERIFICATION ---")
    if rows:
        for row in rows:
            print(dict(row))
        print(f"\nRecords found: {len(rows)}")
    else:
        print("No usage records found for 2027-01-01.")

engine.dispose()

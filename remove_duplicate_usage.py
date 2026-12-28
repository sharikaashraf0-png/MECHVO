from pathlib import Path
from dotenv import load_dotenv
from sqlalchemy import create_engine, text
import os

load_dotenv(Path("backend/.env"))
engine = create_engine(os.getenv("DATABASE_URL"))

try:
    with engine.begin() as connection:
        result = connection.execute(text("""
            DELETE FROM equipment_usage_logs
            WHERE id = 6
              AND booking_id = 15
              AND work_date = DATE '2027-01-01'
        """))

        if result.rowcount != 1:
            raise RuntimeError(f"Expected 1 deletion; got {result.rowcount}. Transaction cancelled.")

        print("Duplicate record ID 6 deleted.")
finally:
    engine.dispose()

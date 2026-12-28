"""Create any missing MECHVO model tables in the configured database.

This script is safe to rerun: SQLAlchemy's create_all() creates missing tables
but does not drop tables or replace existing table data.
"""

import sys

from sqlalchemy.exc import OperationalError, SQLAlchemyError

from app.database import engine
from app.models import Base


def create_tables() -> None:
    """Create the tables described by the models, if they are not present."""
    if engine is None:
        print(
            "Database setup is missing. Check that DATABASE_URL is set in backend/.env."
        )
        sys.exit(1)

    try:
        # The imported models register their tables on this shared Base.
        # create_all() only creates missing tables; it does not erase data.
        Base.metadata.create_all(bind=engine)
    except OperationalError:
        # Keep connection details and passwords out of the error message.
        print(
            "Could not connect to PostgreSQL. Check that the server is running, "
            "the database exists, and the local DATABASE_URL settings are correct."
        )
        sys.exit(1)
    except SQLAlchemyError as error:
        # Show the error category without printing connection URLs or secrets.
        print(
            "SQLAlchemy could not create the tables. "
            f"Error type: {type(error).__name__}. Check the model definitions and database permissions."
        )
        sys.exit(1)
    finally:
        engine.dispose()

    print(
        "Success: MECHVO tables are ready. Existing tables and their data were not deleted."
    )


if __name__ == "__main__":
    create_tables()

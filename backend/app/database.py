"""Database configuration for connecting the backend to PostgreSQL."""

import os
from pathlib import Path

from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker

# Find the backend folder based on this file's location. This lets the app find
# backend/.env even if Uvicorn is started from a different working directory.
BACKEND_FOLDER = Path(__file__).resolve().parent.parent
ENV_FILE = BACKEND_FOLDER / ".env"

# Load settings from the local .env file into the process environment.
load_dotenv(ENV_FILE)

# The URL includes the psycopg driver, PostgreSQL username, host, port, and DB.
# The password is read from .env and should never be written in application code.
DATABASE_URL = os.getenv("DATABASE_URL")

# SQLAlchemy manages the connection pool. It opens a real connection only when
# the application asks the engine to connect (for example, in /db-health).
engine: Engine | None = (
    create_engine(DATABASE_URL, pool_pre_ping=True) if DATABASE_URL else None
)

# Create one reusable SQLAlchemy session factory from the existing engine.
# Each API request will open its own short-lived session and then close it.
SessionLocal = (
    sessionmaker(bind=engine, autoflush=False, autocommit=False, expire_on_commit=False)
    if engine is not None
    else None
)

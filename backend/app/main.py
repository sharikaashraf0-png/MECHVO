"""Entry point for the beginner-friendly MECHVO FastAPI application."""

from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError

from app.auth import router as auth_router
from app.admin_customers import router as admin_customers_router
from app.admin_dashboard import router as admin_dashboard_router
from app.admin_reports import router as admin_reports_router
from app.admin_ai import router as admin_ai_router
from app.admin_notifications import router as admin_notifications_router
from app.bookings import router as bookings_router
from app.equipment_usage import router as equipment_usage_router
from app.database import engine
from app.catalogue import router as catalogue_router
from app.contracts import router as contracts_router
from app.customer_assistant import router as customer_assistant_router
from app.documents import router as documents_router
from app.equipment import router as equipment_router
from app.equipment_documents import router as equipment_documents_router
from app.maintenance import router as maintenance_router
from app.predictive_maintenance import router as predictive_maintenance_router
from app.mobilizations import customer_router as customer_mobilizations_router
from app.mobilizations import router as mobilizations_router
from app.notifications import router as notifications_router
from app.payments import router as payments_router
from app.quotations import customer_router as customer_quotations_router
from app.quotations import customer_request_router as customer_request_quotations_router
from app.quotations import router as quotations_router
from app.rental_listings import router as rental_listings_router
from app.reminder_scheduler import smart_rental_reminder_scheduler
from app.support_requests import admin_router as admin_support_requests_router
from app.support_requests import router as support_requests_router

# Create the FastAPI application object. Uvicorn will use this object to run
# the backend when the project is started later.
@asynccontextmanager
async def lifespan(_app: FastAPI):
    smart_rental_reminder_scheduler.start()
    try:
        yield
    finally:
        smart_rental_reminder_scheduler.stop()


app = FastAPI(
    title="MECHVO Backend",
    description="Starter API for the MECHVO equipment rental project.",
    version="0.1.0",
    lifespan=lifespan,
)

# Keep authentication routes grouped under /auth while preserving other routes.
app.include_router(auth_router)
app.include_router(admin_customers_router)
app.include_router(admin_dashboard_router)
from app.business_forecasting import router as business_forecasting_router
app.include_router(admin_reports_router)
app.include_router(admin_ai_router)
app.include_router(business_forecasting_router)
app.include_router(admin_notifications_router)
app.include_router(contracts_router)
from app.customer_ai_workspace import router as customer_ai_workspace_router
from app.customer_project_visualization import router as customer_visualization_router
app.include_router(customer_visualization_router)
app.include_router(customer_ai_workspace_router)
app.include_router(customer_assistant_router)
app.include_router(documents_router)
app.include_router(equipment_router)
app.include_router(equipment_documents_router)
app.include_router(catalogue_router)
app.include_router(maintenance_router)
app.include_router(predictive_maintenance_router)
app.include_router(bookings_router)
app.include_router(equipment_usage_router)
app.include_router(rental_listings_router)
app.include_router(mobilizations_router)
app.include_router(customer_mobilizations_router)
app.include_router(notifications_router)
app.include_router(payments_router)
app.include_router(quotations_router)
app.include_router(customer_quotations_router)
app.include_router(customer_request_quotations_router)
app.include_router(support_requests_router)
app.include_router(admin_support_requests_router)


@app.get("/")
def read_root():
    """Return a welcome message from the backend's home endpoint."""
    return {"message": "MECHVO Backend is running"}


@app.get("/health")
def read_health():
    """Report that the application is available to receive requests."""
    return {"status": "healthy"}


@app.get("/db-health")
def read_database_health():
    """Run a tiny query to check whether PostgreSQL can be reached."""
    if engine is None:
        raise HTTPException(
            status_code=503,
            detail="DATABASE_URL is not configured. Add it to backend/.env.",
        )

    try:
        # SELECT 1 checks the connection without reading or changing any data.
        with engine.connect() as connection:
            connection.execute(text("SELECT 1"))
    except SQLAlchemyError as error:
        # Give a helpful message without exposing connection details/passwords.
        raise HTTPException(
            status_code=503,
            detail="PostgreSQL connection failed. Check PostgreSQL and DATABASE_URL.",
        ) from error

    return {"status": "success", "message": "PostgreSQL connection successful"}


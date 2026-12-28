import math
from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.auth import get_db
from app.maintenance import require_maintenance_admin

from app.predictive_maintenance_service import (
    model_status,
    demo_predictions,
    equipment_assessments
)

router = APIRouter(
    prefix="/admin/predictive-maintenance",
    tags=["AI Predictive Maintenance"],
    dependencies=[Depends(require_maintenance_admin)]
)


@router.get("/status")
def get_model_status():
    return model_status()


@router.get("/demo")
def get_demo_predictions(
    limit: int = Query(default=10, ge=1, le=100)
):
    return {
        "mode": "synthetic_demo",
        "production_approved": False,
        "predictions": demo_predictions(limit)
    }


@router.get("/equipment")
def get_equipment_assessments(
    db: Session = Depends(get_db)
):
    results = equipment_assessments(db)

    return {
        "total_equipment": len(results),
        "production_approved": False,
        "assessments": results
    }


from datetime import date
from typing import Literal
from pydantic import BaseModel, Field
from fastapi import HTTPException
from sqlalchemy import text
from app.predictive_maintenance_inference import predict_equipment


class PredictionProfileInput(BaseModel):
    manufactured_date: date
    cumulative_operating_hours: float = Field(ge=0, le=1000000)
    meter_reading_date: date
    operating_hours_last_30d: float = Field(ge=0, le=720)
    idle_hours_last_30d: float = Field(ge=0, le=720)
    breakdown_hours_last_90d: float = Field(ge=0, le=2160)
    fuel_liters_last_30d: float = Field(ge=0, le=10000000)
    last_completed_maintenance_date: date
    maintenance_count_last_365d: int = Field(ge=0, le=10000)
    breakdown_count_last_365d: int = Field(ge=0, le=10000)
    previous_fault_type: Literal[
        "Battery failure", "Belt wear", "Blade wear",
        "Brake system", "Brake wear", "Component wear",
        "Conveyor issue", "Cooling system", "Electrical issue",
        "Engine issue", "Engine overheating", "Engine wear",
        "Filter blockage", "Fuel system", "Hydraulic system",
        "Motor failure", "Motor issue", "None", "Overheating",
        "Roller wear", "Track wear", "Transmission issue",
        "Tyre wear", "Vibration system", "Wire rope wear"
    ]
    observation_date: date
    verified: Literal[True]


@router.get("/equipment/{equipment_id}/prediction")
def get_equipment_prediction(
    equipment_id: int,
    db: Session = Depends(get_db)
):
    prediction = predict_equipment(db, equipment_id)

    if prediction["prediction_status"] == "equipment_not_found":
        raise HTTPException(404, "Equipment not found")

    profile = db.execute(text("""
        SELECT *
        FROM equipment_prediction_profiles
        WHERE equipment_id = :equipment_id
    """), {"equipment_id": equipment_id}).mappings().first()

    return {
        "profile": dict(profile) if profile else None,
        "prediction": prediction
    }


@router.put("/equipment/{equipment_id}/prediction")
def save_equipment_prediction(
    equipment_id: int,
    payload: PredictionProfileInput,
    db: Session = Depends(get_db)
):
    exists = db.execute(text("""
        SELECT id FROM equipment WHERE id = :equipment_id
    """), {"equipment_id": equipment_id}).scalar()

    if exists is None:
        raise HTTPException(404, "Equipment not found")

    values = payload.model_dump()
    values["equipment_id"] = equipment_id

    columns = list(values)
    names = ", ".join(columns)
    placeholders = ", ".join(":" + name for name in columns)

    updates = ", ".join(
        name + " = EXCLUDED." + name
        for name in columns
        if name != "equipment_id"
    )

    try:
        db.execute(text(f"""
            INSERT INTO equipment_prediction_profiles ({names})
            VALUES ({placeholders})
            ON CONFLICT (equipment_id)
            DO UPDATE SET {updates}, updated_at = NOW()
        """), values)

        prediction = predict_equipment(db, equipment_id)

        if prediction["prediction_status"] != "experimental_available":
            raise HTTPException(
                422,
                "Invalid, incomplete or outdated equipment profile."
            )

        db.commit()

        return {
            "profile": values,
            "prediction": prediction
        }

    except Exception:
        db.rollback()
        raise


@router.get("/equipment/{equipment_id}/prediction-inputs")
def get_prediction_inputs(
    equipment_id: int,
    db: Session = Depends(get_db)
):
    exists = db.execute(text("""
        SELECT id FROM equipment WHERE id = :id
    """), {"id": equipment_id}).scalar()

    if exists is None:
        raise HTTPException(404, "Equipment not found")

    today = db.execute(
        text("SELECT CURRENT_DATE")
    ).scalar()

    maintenance = db.execute(text("""
        SELECT
            MAX(maintenance_date) AS last_service,
            COUNT(*) FILTER (
                WHERE maintenance_date > CURRENT_DATE - 365
            ) AS service_count
        FROM maintenance
        WHERE equipment_id = :id
          AND maintenance_status = 'completed'
          AND maintenance_date <= CURRENT_DATE
    """), {"id": equipment_id}).mappings().one()

    breakdowns = db.execute(text("""
        SELECT COUNT(*) AS breakdown_count
        FROM equipment_breakdown_reports
        WHERE equipment_id = :id
          AND LOWER(TRIM(status)) NOT IN ('cancelled', 'canceled')
          AND reported_at > CURRENT_DATE - 365
          AND reported_at <= CURRENT_TIMESTAMP
    """), {"id": equipment_id}).mappings().one()

    usage = db.execute(text("""
        SELECT u.work_date, u.start_time, u.end_time,
               u.idle_hours, u.breakdown_hours, u.fuel_liters
        FROM equipment_usage_logs u
        JOIN bookings b ON b.id = u.booking_id
        WHERE b.equipment_id = :id
          AND u.work_date > CURRENT_DATE - 90
          AND u.work_date <= CURRENT_DATE
    """), {"id": equipment_id}).mappings().all()

    from datetime import datetime, timedelta

    operating = []
    idle = []
    fuel = []
    downtime = []
    invalid_usage = False

    for row in usage:
        try:
            start = datetime.strptime(row["start_time"], "%H:%M")
            end = datetime.strptime(row["end_time"], "%H:%M")

            if end < start:
                end += timedelta(days=1)

            shift = (end - start).total_seconds() / 3600

            idle_hours = float(row["idle_hours"])
            breakdown_hours = float(row["breakdown_hours"])
            fuel_liters = float(row["fuel_liters"])

            working = shift - idle_hours - breakdown_hours

            if not all(math.isfinite(value) and value >= 0 for value in (working, idle_hours, breakdown_hours, fuel_liters)):
                raise ValueError("Invalid usage hours")

            downtime.append(breakdown_hours)

            if row["work_date"] > today - timedelta(days=30):
                operating.append(working)
                idle.append(idle_hours)
                fuel.append(fuel_liters)

        except (ValueError, TypeError):
            invalid_usage = True

    values = {
        "observation_date": str(today),
        "last_completed_maintenance_date": (
            str(maintenance["last_service"])
            if maintenance["last_service"] else None
        ),
        "maintenance_count_last_365d":
            int(maintenance["service_count"]),
        "breakdown_count_last_365d":
            int(breakdowns["breakdown_count"]),
        "operating_hours_last_30d":
            round(sum(operating), 2)
            if operating and not invalid_usage else None,
        "idle_hours_last_30d":
            round(sum(idle), 2)
            if idle and not invalid_usage else None,
        "fuel_liters_last_30d":
            round(sum(fuel), 2)
            if fuel and not invalid_usage else None,
        "breakdown_hours_last_90d":
            round(sum(downtime), 2)
            if downtime and not invalid_usage else None
    }

    return {
        "inputs": values,
        "usage_records_last_90d": len(usage),
        "invalid_usage_records": invalid_usage,
        "verified": False,
        "message": (
            "Recorded database totals only. Confirm completeness "
            "and correct missing history before generating a score."
        )
    }

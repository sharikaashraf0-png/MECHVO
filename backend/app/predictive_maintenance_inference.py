
import math
import pandas as pd

from sqlalchemy import text
from app.predictive_maintenance_service import load_model


def predict_equipment(db, equipment_id):
    row = db.execute(text("""
        SELECT
            e.id,
            e.name,
            e.category,
            p.*,
            CURRENT_DATE AS today
        FROM equipment e
        LEFT JOIN equipment_prediction_profiles p
            ON p.equipment_id = e.id
        WHERE e.id = :equipment_id
    """), {"equipment_id": equipment_id}).mappings().first()

    if row is None:
        return {
            "prediction_status": "equipment_not_found",
            "risk_percent": None
        }

    result = {
        "equipment_id": equipment_id,
        "equipment_name": row["name"],
        "prediction_status": "insufficient_verified_data",
        "risk_percent": None,
        "experimental": True,
        "production_approved": False,
        "prediction_horizon_days": 30
    }

    required = [
        "manufactured_date",
        "cumulative_operating_hours",
        "meter_reading_date",
        "operating_hours_last_30d",
        "idle_hours_last_30d",
        "breakdown_hours_last_90d",
        "fuel_liters_last_30d",
        "last_completed_maintenance_date",
        "maintenance_count_last_365d",
        "breakdown_count_last_365d",
        "previous_fault_type",
        "observation_date"
    ]

    missing = [
        key for key in required
        if row[key] is None or row[key] == ""
    ]

    if not row["verified"]:
        missing.append("profile_verification")

    if missing:
        result["missing_fields"] = missing
        return result

    today = row["today"]

    if (
        row["observation_date"] != today
        or row["meter_reading_date"] != today
        or row["manufactured_date"] > today
        or row["last_completed_maintenance_date"] > today
        or row["last_completed_maintenance_date"]
            < row["manufactured_date"]
    ):
        result["prediction_status"] = "invalid_or_stale_profile"
        return result

    age_months = (
        (today.year - row["manufactured_date"].year) * 12
        + today.month - row["manufactured_date"].month
        - int(today.day < row["manufactured_date"].day)
    )

    features = {
        "equipment_age_months": age_months,
        "cumulative_operating_hours":
            float(row["cumulative_operating_hours"]),
        "operating_hours_last_30d":
            float(row["operating_hours_last_30d"]),
        "idle_hours_last_30d":
            float(row["idle_hours_last_30d"]),
        "breakdown_hours_last_90d":
            float(row["breakdown_hours_last_90d"]),
        "days_since_last_maintenance":
            (today - row["last_completed_maintenance_date"]).days,
        "maintenance_count_last_365d":
            int(row["maintenance_count_last_365d"]),
        "breakdown_count_last_365d":
            int(row["breakdown_count_last_365d"]),
        "fuel_liters_last_30d":
            float(row["fuel_liters_last_30d"]),
        "equipment_category": row["category"],
        "previous_fault_type": row["previous_fault_type"]
    }

    if any(
        not math.isfinite(value) or value < 0
        for value in features.values()
        if isinstance(value, (int, float))
    ):
        result["prediction_status"] = "invalid_profile"
        return result

    if (
        features["operating_hours_last_30d"]
        > features["cumulative_operating_hours"]
        or features["operating_hours_last_30d"]
        + features["idle_hours_last_30d"] > 720
        or features["breakdown_hours_last_90d"] > 2160
    ):
        result["prediction_status"] = "invalid_profile"
        return result

    try:
        artifact = load_model()
        frame = pd.DataFrame(
            [features],
            columns=artifact["features"]
        )
        probability = float(
            artifact["pipeline"].predict_proba(frame)[0, 1]
        )
        if not math.isfinite(probability) or not 0 <= probability <= 1:
            raise ValueError("Invalid model probability")
    except Exception:
        import logging
        logging.getLogger(__name__).exception(
            "Equipment prediction failed"
        )
        result["prediction_status"] = "model_unavailable"
        return result

    result.update({
        "prediction_status": "experimental_available",
        "risk_percent": round(probability * 100, 2),
        "model_alert": probability >= artifact["threshold"],
        "algorithm": artifact["algorithm"],
        "input_features": features,
        "source": "verified_equipment_profile",
        "message": (
            "Experimental model estimate. "
            "Not validated against real failure outcomes."
        )
    })

    return result

from pathlib import Path
from functools import lru_cache

import joblib
import pandas as pd

from sqlalchemy import text

ROOT = Path(__file__).resolve().parents[1]

MODEL_PATH = ROOT / "models" / "predictive_maintenance_advanced.joblib"
DATA_PATH = ROOT / "data" / "predictive_maintenance_synthetic_v4.csv"


@lru_cache(maxsize=1)
def load_model():
    return joblib.load(MODEL_PATH)


def model_status():
    artifact = load_model()

    return {
        "model_available": True,
        "algorithm": artifact["algorithm"],
        "threshold": artifact["threshold"],
        "production_approved": artifact["production_approved"],
        "prediction_horizon_days": 30,
        "training_source": "synthetic",
        "mode": "experimental",
        "message": "Not validated on real equipment failure history."
    }


def demo_predictions(limit=10):
    artifact = load_model()

    data = pd.read_csv(
        DATA_PATH,
        keep_default_na=False
    )

    data = data[
        pd.to_datetime(data["sample_date"]).dt.year == 2026
    ]

    samples = data.sample(
        min(limit, len(data)),
        random_state=42
    ).copy()

    probabilities = artifact["pipeline"].predict_proba(
        samples[artifact["features"]]
    )[:, 1]

    results = []

    for (_, row), probability in zip(
        samples.iterrows(), probabilities
    ):
        probability = float(probability)
        alert = probability >= artifact["threshold"]

        results.append({
            "equipment_id": int(row["equipment_id"]),
            "equipment_name": str(row["equipment_name"]),
            "sample_date": str(row["sample_date"]),
            "risk_percent": round(probability * 100, 2),
            "model_alert": bool(alert),
            "recommendation": (
                "Review maintenance history and inspect equipment."
                if alert else
                "Continue scheduled maintenance."
            ),
            "source": "synthetic_demo",
            "experimental": True
        })

    return sorted(
        results,
        key=lambda item: item["risk_percent"],
        reverse=True
    )


def _base_equipment_assessments(db):
    equipment = db.execute(text("""
        SELECT id, name, category
        FROM equipment
        ORDER BY id
    """)).mappings().all()

    maintenance = db.execute(text("""
        SELECT equipment_id,
               COUNT(*) AS record_count,
               MAX(maintenance_date) AS last_record_date
        FROM maintenance
        WHERE maintenance_date <= CURRENT_DATE
          AND LOWER(TRIM(maintenance_status)) = 'completed'
        GROUP BY equipment_id
    """)).mappings().all()

    breakdowns = db.execute(text("""
        SELECT equipment_id,
               COUNT(*) AS record_count
        FROM equipment_breakdown_reports
        WHERE reported_at <= CURRENT_TIMESTAMP
          AND LOWER(TRIM(status)) NOT IN ('cancelled', 'canceled')
        GROUP BY equipment_id
    """)).mappings().all()

    usage = db.execute(text("""
        SELECT b.equipment_id,
               COUNT(*) AS record_count,
               SUM(u.breakdown_hours) AS breakdown_hours,
               SUM(u.idle_hours) AS idle_hours,
               SUM(u.fuel_liters) AS fuel_liters
        FROM equipment_usage_logs u
        JOIN bookings b ON b.id = u.booking_id
        WHERE u.work_date <= CURRENT_DATE
        GROUP BY b.equipment_id
    """)).mappings().all()

    maintenance_map = {
        r["equipment_id"]: r for r in maintenance
    }

    breakdown_map = {
        r["equipment_id"]: r for r in breakdowns
    }

    usage_map = {
        r["equipment_id"]: r for r in usage
    }

    results = []

    for item in equipment:
        equipment_id = item["id"]

        m = maintenance_map.get(equipment_id, {})
        b = breakdown_map.get(equipment_id, {})
        u = usage_map.get(equipment_id, {})

        maintenance_count = int(m.get("record_count", 0))
        breakdown_count = int(b.get("record_count", 0))
        usage_count = int(u.get("record_count", 0))

        breakdown_hours = (
            float(u["breakdown_hours"])
            if u.get("breakdown_hours") is not None
            else None
        )

        indicators = []
        recommendations = []

        if breakdown_count > 0:
            indicators.append("Recorded breakdown history")
            recommendations.append(
                "Review breakdown reports and repair status."
            )

        if breakdown_hours is not None and breakdown_hours > 0:
            indicators.append("Breakdown hours recorded in usage logs")
            recommendations.append(
                "Inspect recorded downtime and recurring faults."
            )

        if maintenance_count == 0:
            indicators.append("No completed service records")
            recommendations.append(
                "Record verified service history."
            )

        if usage_count == 0:
            indicators.append("No historical usage logs")
            recommendations.append(
                "Start recording equipment operating hours."
            )

        recommendations.append(
            "Collect verified equipment age and cumulative operating hours."
        )

        results.append({
            "equipment_id": equipment_id,
            "equipment_name": item["name"],
            "equipment_category": item["category"],
            "maintenance_records": maintenance_count,
            "breakdown_reports": breakdown_count,
            "usage_records": usage_count,
            "recorded_breakdown_hours": breakdown_hours,
            "last_maintenance_record_date": (
                str(m["last_record_date"])
                if m.get("last_record_date")
                else None
            ),
            "risk_percent": None,
            "prediction_status": "insufficient_verified_data",
            "assessment_status": (
                "review_required"
                if breakdown_count > 0 or (
                    breakdown_hours is not None
                    and breakdown_hours > 0
                )
                else "history_review"
            ),
            "risk_factors": indicators,
            "recommendations": recommendations,
            "source": "database"
        })

    return results


def equipment_assessments(db):
    results = _base_equipment_assessments(db)

    incidents = db.execute(text("""
        SELECT equipment_id, COUNT(*) AS active_count
        FROM equipment_breakdown_reports
        WHERE reported_at <= CURRENT_TIMESTAMP
          AND LOWER(TRIM(status)) IN (
              'reported', 'assigned', 'in_progress',
              'in progress', 'in-progress', 'open', 'pending'
          )
        GROUP BY equipment_id
    """)).mappings().all()

    service_dates = db.execute(text("""
        SELECT DISTINCT ON (equipment_id)
            equipment_id,
            next_service_date,
            next_service_date - CURRENT_DATE AS days_until_service
        FROM maintenance
        WHERE LOWER(TRIM(maintenance_status)) = 'completed'
          AND maintenance_date <= CURRENT_DATE
        ORDER BY equipment_id, maintenance_date DESC, id DESC
    """)).mappings().all()

    incident_map = {
        row["equipment_id"]: int(row["active_count"])
        for row in incidents
    }

    service_map = {
        row["equipment_id"]: row
        for row in service_dates
    }

    for item in results:
        equipment_id = item["equipment_id"]
        active = incident_map.get(equipment_id, 0)
        service = service_map.get(equipment_id, {})
        days = service.get("days_until_service")

        if hasattr(days, "days"):
            days = days.days

        item["active_breakdowns"] = active
        item["next_service_date"] = (
            str(service["next_service_date"])
            if service.get("next_service_date") else None
        )
        item["days_until_service"] = days

        factors = item["risk_factors"]
        actions = item["recommendations"]

        if active > 0:
            status = "immediate_attention"
            factors.insert(0, "Unresolved breakdown reported")
            actions.insert(
                0, "Arrange inspection and review repair requirements."
            )

        elif days is not None and days < 0:
            status = "service_overdue"
            factors.insert(0, "Recorded next service date has passed")
            actions.insert(0, "Review and schedule overdue maintenance.")

        elif days is not None and days <= 7:
            status = "service_due_soon"
            factors.insert(0, "Service due within seven days")
            actions.insert(0, "Prepare the upcoming service appointment.")

        elif (
            item["breakdown_reports"] > 0
            or (item["recorded_breakdown_hours"] or 0) > 0
        ):
            status = "history_review"

        elif (
            item["maintenance_records"] == 0
            or item["usage_records"] == 0
        ):
            status = "insufficient_data"

        else:
            status = "routine_monitoring"

        item["assessment_status"] = status

        item["requires_attention"] = status in {
            "immediate_attention",
            "service_overdue",
            "service_due_soon",
        }

        item["risk_percent"] = None
        item["prediction_status"] = "insufficient_verified_data"

    return results

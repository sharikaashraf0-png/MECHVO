import math
import logging
from datetime import datetime
from pathlib import Path
from zoneinfo import ZoneInfo
from functools import lru_cache

import joblib
import numpy as np
import pandas as pd
import xgboost as xgb

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import text
from sqlalchemy.orm import Session

from app.auth import get_db
from app.admin_reports import require_reports_admin

router = APIRouter(
    prefix="/admin/forecasting",
    tags=["AI Business Forecasting"]
)

logger = logging.getLogger(__name__)

ROOT = Path(__file__).resolve().parents[1]

TARGETS = [
    "rental_demand",
    "revenue",
    "profit"
]


@lru_cache(maxsize=1)
def load_artifacts():

    artifacts = {}

    for target in TARGETS:

        artifact = joblib.load(
            ROOT / "models" / f"business_{target}.joblib"
        )

        if artifact["metadata"]["training_source"] != "synthetic":
            raise ValueError("Unexpected training source")

        artifacts[target] = artifact

    return artifacts


@lru_cache(maxsize=1)
def load_dataset():

    frame = pd.read_csv(
        ROOT / "data/business_forecasting_synthetic.csv"
    )

    if not frame["data_source"].eq("synthetic").all():
        raise ValueError("Unexpected dataset source")

    return frame


def next_month():

    today = datetime.now(
        ZoneInfo("Asia/Kolkata")
    ).date()

    year = today.year + int(today.month == 12)
    month = today.month % 12 + 1

    return year, month


@router.get("")
def forecast_business(
    market_index: float = Query(1.0, ge=0.75, le=1.25),
    available_ratio: float = Query(0.85, ge=0.72, le=0.98),
    average_rental_days: float = Query(4.0, ge=2, le=6),
    collection_ratio: float = Query(0.80, ge=0.65, le=0.95),
    operating_cost_ratio: float = Query(0.65, ge=0.45, le=0.85),
    db: Session = Depends(get_db),
    current_user=Depends(require_reports_admin)
):

    assumptions = {
        "market_index": market_index,
        "available_ratio": available_ratio,
        "average_rental_days": average_rental_days,
        "collection_ratio": collection_ratio,
        "operating_cost_ratio": operating_cost_ratio
    }

    if not all(
        math.isfinite(value)
        for value in assumptions.values()
    ):
        raise HTTPException(
            status_code=422,
            detail="Invalid scenario assumptions"
        )

    try:

        artifacts = load_artifacts()
        history = load_dataset()

        fleet = [
            dict(row)
            for row in db.execute(text("""
                SELECT
                    category,
                    COUNT(*) AS fleet_count,
                    AVG(daily_rate) AS average_rate
                FROM equipment
                WHERE daily_rate > 0
                AND category IS NOT NULL
                GROUP BY category
                ORDER BY category
            """)).mappings()
        ]

        trained_categories = [
            item["category"]
            for item in artifacts["rental_demand"]["fleet"]
        ]

        year, month = next_month()

        angle = 2 * math.pi * (month - 1) / 12

        rows = []
        excluded = []

        for item in fleet:

            category = item["category"]

            if category not in trained_categories:
                excluded.append(category)
                continue

            count = int(item["fleet_count"])
            rate = float(item["average_rate"])

            category_history = history[
                history["category"] == category
            ].sort_values("month")

            # Synthetic reference values, not actual
            # previous-month business performance.

            reference = category_history[
                category_history["month"].str.endswith(
                    f"-{(month - 2) % 12 + 1:02d}"
                )
            ]

            if reference.empty:
                reference = category_history

            row = {
                "category": category,
                "fleet_count": count,
                "average_rate": rate,
                "season_sin": math.sin(angle),
                "season_cos": math.cos(angle),

                **assumptions,

                "maintenance_budget": count * rate * 0.09,

                "previous_demand": float(
                    reference["rental_demand"].median()
                ),

                "previous_revenue": float(
                    reference["revenue"].median()
                ),

                "previous_profit": float(
                    reference["profit"].median()
                )
            }

            for index, name in enumerate(trained_categories):

                row[f"category_{index}"] = int(
                    category == name
                )

            rows.append(row)

        if not rows:
            raise HTTPException(
                status_code=503,
                detail="No supported equipment categories"
            )

        frame = pd.DataFrame(rows)

        predictions = {}

        for target in TARGETS:

            artifact = artifacts[target]

            features = artifact["features"]

            matrix = xgb.DMatrix(
                frame[features].to_numpy(dtype=float),
                feature_names=features,
                nthread=2
            )

            values = artifact["pipeline"].predict(matrix)

            if not np.isfinite(values).all():
                raise ValueError("Non-finite prediction")

            if target != "profit":
                values = np.maximum(values, 0)

            predictions[target] = values

        categories = []

        for index, row in enumerate(rows):

            demand = round(
                float(predictions["rental_demand"][index]),
                2
            )

            revenue = round(
                float(predictions["revenue"][index]),
                2
            )

            raw_profit = round(
                float(predictions["profit"][index]),
                2
            )

            # Independent models may produce inconsistent
            # results. Keep implied expenses nonnegative.
            # Negative profit (loss) remains possible.

            profit = min(raw_profit, revenue)

            categories.append({
                "category": row["category"],
                "fleet_count": row["fleet_count"],
                "average_rate": round(row["average_rate"], 2),

                "predicted_bookings": demand,
                "predicted_revenue": revenue,
                "predicted_profit": profit,

                "raw_model_profit": raw_profit,

                "profit_adjusted": profit != raw_profit,

                "implied_operating_expenses": round(
                    revenue - profit, 2
                )
            })

        categories.sort(
            key=lambda item: item["predicted_bookings"],
            reverse=True
        )

        totals = {}

        for key in [
            "predicted_bookings",
            "predicted_revenue",
            "predicted_profit",
            "implied_operating_expenses"
        ]:

            totals[key] = round(
                sum(item[key] for item in categories),
                2
            )

        return {
            "status": "available",
            "mode": "experimental",
            "training_source": "synthetic",
            "production_approved": False,
            "currency": "INR",

            "forecast_month": f"{year:04d}-{month:02d}",
            "horizon_months": 1,

            "assumptions": {
                **assumptions,
                "maintenance_budget_rate": 0.09,
                "historical_reference": "synthetic seasonal medians"
            },

            "totals": totals,
            "categories": categories,

            "excluded_categories": excluded,

            "profit_adjustment_count": sum(
                item["profit_adjusted"]
                for item in categories
            ),

            "models": {
                target: artifacts[target]["metadata"]
                for target in TARGETS
            },

            "limitations": [
                "Models are trained on synthetic data.",
                "Current fleet counts and rental rates come from the database.",
                "Previous performance inputs use synthetic seasonal reference values.",
                "Market conditions and operating expenses are scenario assumptions.",
                "Profit estimates represent simulated operating profit before tax.",
                "Profit is capped at predicted revenue when independent models disagree.",
                "Synthetic test metrics are not real-world accuracy.",
                "This scenario is not approved for financial or operational decisions."
            ]
        }

    except HTTPException:
        raise

    except Exception:
        db.rollback()

        logger.exception("Business forecasting failed")

        raise HTTPException(
            status_code=503,
            detail="AI forecasting is temporarily unavailable"
        )


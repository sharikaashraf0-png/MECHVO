import sys
import json
import math
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))

import numpy as np
import pandas as pd
import joblib

from sqlalchemy import text
import xgboost as xgb

from app.auth import get_db

DATA = ROOT / "data"
MODELS = ROOT / "models"

DATA.mkdir(exist_ok=True)
MODELS.mkdir(exist_ok=True)

rng = np.random.default_rng(42)

# ==========================================
# 1. READ ACTUAL FLEET CONFIGURATION
# ==========================================

source = get_db()
db = next(source)

try:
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
finally:
    db.rollback()
    source.close()

assert fleet, "No equipment categories found"

for item in fleet:
    item["fleet_count"] = int(item["fleet_count"])
    item["average_rate"] = float(item["average_rate"])

print("\n===== ACTUAL FLEET CONFIGURATION =====")

for item in fleet:
    print(item)

# ==========================================
# 2. SYNTHETIC MONTHLY DATA GENERATION
# ==========================================

records = []

months = pd.date_range(
    "2021-01-01",
    "2026-12-01",
    freq="MS"
)

for category_index, asset in enumerate(fleet):

    count = asset["fleet_count"]
    rate = asset["average_rate"]

    category_factor = rng.uniform(0.75, 1.25)
    season_offset = rng.uniform(-0.6, 0.6)

    previous_demand = max(
        1, int(count * 0.7)
    )

    previous_revenue = (
        previous_demand * rate * 3 * 0.8
    )

    previous_profit = previous_revenue * 0.2

    for month in months:

        angle = (
            2 * np.pi * (month.month - 1) / 12
        )

        season_sin = np.sin(angle)
        season_cos = np.cos(angle)

        seasonality = (
            1 + 0.25 * np.cos(
                angle + season_offset
            )
        )

        available_ratio = rng.uniform(0.72, 0.98)

        market_index = rng.uniform(0.75, 1.25)

        average_rental_days = rng.uniform(2, 6)

        collection_ratio = rng.uniform(0.65, 0.95)

        operating_cost_ratio = rng.uniform(0.45, 0.85)

        maintenance_budget = (
            count * rate * rng.uniform(0.03, 0.15)
        )

        expected_demand = max(
            0.1,
            (
                0.30 * previous_demand
                + count
                * category_factor
                * seasonality
                * available_ratio
                * market_index
                * 0.8
            )
        )

        demand = int(
            rng.poisson(expected_demand)
        )

        billed_revenue = (
            demand
            * rate
            * average_rental_days
        )

        revenue = round(
            billed_revenue
            * collection_ratio
            * rng.uniform(0.85, 1.15),
            2
        )

        operating_expenses = round(
            revenue * operating_cost_ratio
            + maintenance_budget
            + count * rate * 0.025,
            2
        )

        profit = round(
            revenue - operating_expenses,
            2
        )

        records.append({
            "month": month.strftime("%Y-%m"),
            "category": asset["category"],
            "category_index": category_index,

            "fleet_count": count,
            "average_rate": rate,

            "season_sin": season_sin,
            "season_cos": season_cos,

            "available_ratio": available_ratio,
            "market_index": market_index,

            "average_rental_days":
                average_rental_days,

            "collection_ratio":
                collection_ratio,

            "operating_cost_ratio":
                operating_cost_ratio,

            "maintenance_budget":
                maintenance_budget,

            "previous_demand":
                previous_demand,

            "previous_revenue":
                previous_revenue,

            "previous_profit":
                previous_profit,

            "rental_demand": demand,
            "revenue": revenue,
            "operating_expenses": operating_expenses,
            "profit": profit,

            "data_source": "synthetic"
        })

        previous_demand = demand
        previous_revenue = revenue
        previous_profit = profit

df = pd.DataFrame(records)

df = df.sort_values(
    ["month", "category"]
).reset_index(drop=True)

dataset_path = (
    DATA / "business_forecasting_synthetic.csv"
)

df.to_csv(dataset_path, index=False)

print("\n===== DATASET GENERATED =====")
print("Rows:", len(df))
print("Categories:", df["category"].nunique())
print("Months:", df["month"].nunique())
print("Source: Synthetic simulation")
print("Saved:", dataset_path)

assert len(df) == len(fleet) * 72

# ==========================================
# 3. CHRONOLOGICAL DATA SPLIT
# ==========================================

train = df[df["month"] <= "2024-12"].copy()

validation = df[
    (df["month"] >= "2025-01")
    & (df["month"] <= "2025-12")
].copy()

test = df[
    df["month"] >= "2026-01"
].copy()

assert train["month"].max() < validation["month"].min()
assert validation["month"].max() < test["month"].min()

print("\n===== CHRONOLOGICAL SPLIT =====")

for name, frame in [
    ("Training", train),
    ("Validation", validation),
    ("Testing", test)
]:
    print(
        name,
        len(frame),
        frame["month"].min(),
        frame["month"].max()
    )

# ==========================================
# 4. MODEL FEATURES
# ==========================================

features = [
    "fleet_count",
    "average_rate",
    "season_sin",
    "season_cos",
    "available_ratio",
    "market_index",
    "average_rental_days",
    "collection_ratio",
    "operating_cost_ratio",
    "maintenance_budget",
    "previous_demand",
    "previous_revenue",
    "previous_profit"
]

# One-hot encode equipment categories.

category_columns = []

for index, asset in enumerate(fleet):

    column = f"category_{index}"

    category_columns.append(column)

    for frame in [df, train, validation, test]:

        frame[column] = (
            frame["category"] == asset["category"]
        ).astype(int)

features += category_columns

# No current-month actual demand, revenue or
# profit is included as a model input.

for target in [
    "rental_demand",
    "revenue",
    "profit",
    "operating_expenses"
]:
    assert target not in features

# ==========================================
# 5. MODEL TRAINING AND EVALUATION
# ==========================================


def evaluate(actual, predicted):

    actual = np.asarray(actual, dtype=float)
    predicted = np.asarray(predicted, dtype=float)

    errors = actual - predicted

    mae = np.mean(np.abs(errors))
    rmse = np.sqrt(np.mean(errors ** 2))

    ss_res = np.sum(errors ** 2)

    ss_total = np.sum(
        (actual - np.mean(actual)) ** 2
    )

    r2 = (
        1 - ss_res / ss_total
        if ss_total > 0
        else 0.0
    )

    return {
        "mae": round(float(mae), 4),
        "rmse": round(float(rmse), 4),
        "r2": round(float(r2), 4)
    }

def predict_values(model, X, target):

    matrix = xgb.DMatrix(
        X.to_numpy(dtype=float),
        feature_names=list(X.columns)
    )

    values = model.predict(matrix)

    if target in ["rental_demand", "revenue"]:
        values = np.maximum(values, 0)

    assert np.isfinite(values).all()

    return values

def fit_model(target, alpha, X, y):

    objective = (
        "count:poisson"
        if target == "rental_demand"
        else "reg:squarederror"
    )

    matrix = xgb.DMatrix(
        X.to_numpy(dtype=float),
        label=y.to_numpy(dtype=float),
        feature_names=list(X.columns)
    )

    params = {
        "objective": objective,
        "max_depth": 3,
        "eta": 0.05,
        "subsample": 0.85,
        "colsample_bytree": 0.85,
        "reg_lambda": alpha,
        "min_child_weight": 3,
        "tree_method": "hist",
        "seed": 42,
        "nthread": 2,
        "verbosity": 0
    }

    return xgb.train(
        params,
        matrix,
        num_boost_round=200
    )

def train_model(target, previous_column):

    print("\n===== TRAINING:", target, "=====")

    candidates = []

    for alpha in [0.01, 0.1, 1.0, 10.0, 100.0]:

        model = fit_model(
            target,
            alpha,
            train[features],
            train[target]
        )

        predicted = predict_values(
            model,
            validation[features],
            target
        )

        score = evaluate(
            validation[target],
            predicted
        )

        candidates.append({
            "alpha": alpha,
            "validation_mae": score["mae"]
        })

        print(
            "Alpha:", alpha,
            "Validation MAE:", score["mae"]
        )

    best = min(
        candidates,
        key=lambda item: item["validation_mae"]
    )

    development = pd.concat(
        [train, validation],
        ignore_index=True
    )

    final_model = fit_model(
        target,
        best["alpha"],
        development[features],
        development[target]
    )

    predictions = predict_values(
        final_model,
        test[features],
        target
    )

    metrics = evaluate(
        test[target],
        predictions
    )

    baseline = evaluate(
        test[target],
        test[previous_column]
    )

    algorithm = (
        "XGBoost Poisson Regression"
        if target == "rental_demand"
        else "XGBoost Gradient Boosted Regression"
    )

    result = {
        "target": target,
        "algorithm": algorithm,
        "selected_reg_lambda": best["alpha"],
        "test_metrics": metrics,
        "baseline_metrics": baseline,

        "beats_baseline_mae": (
            metrics["mae"] < baseline["mae"]
        ),

        "training_source": "synthetic",
        "production_approved": False,

        "training_rows": len(train),
        "validation_rows": len(validation),
        "test_rows": len(test),

        "evaluation_type":
            "One-month-ahead synthetic scenario test",

        "validation_candidates": candidates
    }

    artifact = {
        "pipeline": final_model,
        "features": features,
        "fleet": fleet,
        "metadata": result
    }

    path = MODELS / f"business_{target}.joblib"

    joblib.dump(artifact, path)

    print("Algorithm:", algorithm)
    print("Test metrics:", metrics)
    print("Baseline metrics:", baseline)
    print("Beats baseline:", result["beats_baseline_mae"])
    print("Saved:", path)

    return result

evaluations = {}

for target, previous in [
    ("rental_demand", "previous_demand"),
    ("revenue", "previous_revenue"),
    ("profit", "previous_profit")
]:

    evaluations[target] = train_model(
        target,
        previous
    )

# ==========================================
# 6. SAVE MODEL EVALUATION REPORT
# ==========================================

evaluation_path = (
    MODELS / "business_forecasting_evaluation.json"
)

metadata = {
    "training_source": "synthetic",
    "production_approved": False,

    "dataset_rows": len(df),
    "categories": len(fleet),
    "months": 72,

    "train_period": [
        "2021-01", "2024-12"
    ],

    "validation_period": [
        "2025-01", "2025-12"
    ],

    "test_period": [
        "2026-01", "2026-12"
    ],

    "models": evaluations,

    "limitations": [
        "Training targets are simulated.",
        "Actual fleet counts and rates seed the simulation.",
        "Future market and expense inputs are assumptions.",
        "Synthetic test metrics are not real-world accuracy.",
        "Profit represents simulated operating profit before tax.",
        "Not approved for business decisions."
    ]
}

evaluation_path.write_text(
    json.dumps(metadata, indent=2),
    encoding="utf-8"
)

# ==========================================
# 7. SAVED MODEL INFERENCE TEST
# ==========================================

print("\n===== SAVED MODEL INFERENCE TEST =====")

sample = test.tail(1)

for target in [
    "rental_demand",
    "revenue",
    "profit"
]:

    path = MODELS / f"business_{target}.joblib"

    artifact = joblib.load(path)

    result = predict_values(
        artifact["pipeline"],
        sample[artifact["features"]],
        target
    )

    assert math.isfinite(float(result[0]))

    assert (
        artifact["metadata"]["production_approved"]
        is False
    )

    print(
        "PASS:",
        target,
        "prediction:",
        round(float(result[0]), 2)
    )

print("\n===== ALL THREE ML MODELS TRAINED =====")
print("Evaluation:", evaluation_path)
print("Database records unchanged.")
print("Mode: EXPERIMENTAL SYNTHETIC ML")


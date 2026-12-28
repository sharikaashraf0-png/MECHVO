
import json
import joblib
import numpy as np
import pandas as pd

from pathlib import Path
from sklearn.compose import ColumnTransformer
from sklearn.preprocessing import OneHotEncoder, StandardScaler
from sklearn.pipeline import Pipeline
from sklearn.linear_model import LogisticRegression

from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    precision_score,
    recall_score,
    f1_score,
    roc_auc_score,
    average_precision_score,
    confusion_matrix,
    brier_score_loss
)
from xgboost import XGBClassifier

BASE = Path(__file__).resolve().parents[1]
DATA = BASE / "data" / "predictive_maintenance_synthetic_v4.csv"
OUT = BASE / "models"
OUT.mkdir(exist_ok=True)

SEED = 42
TARGET = "failure_next_30d"

NUMERIC = [
    "equipment_age_months",
    "cumulative_operating_hours",
    "operating_hours_last_30d",
    "idle_hours_last_30d",
    "breakdown_hours_last_90d",
    "days_since_last_maintenance",
    "maintenance_count_last_365d",
    "breakdown_count_last_365d",
    "fuel_liters_last_30d"
]

CATEGORICAL = [
    "equipment_category",
    "previous_fault_type"
]

FEATURES = NUMERIC + CATEGORICAL

df = pd.read_csv(DATA, keep_default_na=False)
df["sample_date"] = pd.to_datetime(df["sample_date"])

assert not df[FEATURES + [TARGET]].isna().any().any()
assert not df.duplicated(["equipment_id", "sample_date"]).any()
assert set(df[TARGET].unique()) == {0, 1}

horizon = pd.Timedelta(days=30)

train = df[
    df["sample_date"] + horizon < pd.Timestamp("2025-07-01")
].copy()

val = df[
    (df["sample_date"] >= "2025-07-01") &
    (df["sample_date"] <= "2025-11-30")
].copy()

test = df[
    df["sample_date"] >= "2026-01-01"
].copy()

X_train, y_train = train[FEATURES], train[TARGET]
X_val, y_val = val[FEATURES], val[TARGET]
X_test, y_test = test[FEATURES], test[TARGET]

print("\n========== DATA SPLIT ==========")
for name, part in [
    ("Train", train),
    ("Validation", val),
    ("Historical test", test)
]:
    print(name, "rows:", len(part),
          "failures:", int(part[TARGET].sum()))

def preprocessing():
    return ColumnTransformer([
        ("numeric", StandardScaler(), NUMERIC),
        ("category", OneHotEncoder(
            handle_unknown="ignore",
            sparse_output=False
        ), CATEGORICAL)
    ])

models = {
    "Logistic Regression": LogisticRegression(
        max_iter=2000,
        random_state=SEED
    ),
    "XGBoost": XGBClassifier(
        n_estimators=200,
        max_depth=3,
        learning_rate=0.03,
        subsample=0.8,
        colsample_bytree=0.8,
        reg_lambda=5,
        eval_metric="logloss",
        random_state=SEED,
        n_jobs=4
    )
}

def evaluate(y, probabilities, threshold):
    pred = (probabilities >= threshold).astype(int)

    return {
        "accuracy": float(accuracy_score(y, pred)),
        "balanced_accuracy": float(
            balanced_accuracy_score(y, pred)
        ),
        "precision": float(
            precision_score(y, pred, zero_division=0)
        ),
        "recall": float(
            recall_score(y, pred, zero_division=0)
        ),
        "f1": float(
            f1_score(y, pred, zero_division=0)
        ),
        "roc_auc": float(roc_auc_score(y, probabilities)),
        "pr_auc": float(
            average_precision_score(y, probabilities)
        ),
        "brier_score": float(
            brier_score_loss(y, probabilities)
        ),
        "confusion_matrix": confusion_matrix(
            y, pred, labels=[0, 1]
        ).tolist()
    }

results = {}
trained = {}

print("\n========== ADVANCED MODEL TRAINING ==========")

for name, estimator in models.items():
    print("\nTraining:", name, flush=True)

    pipeline = Pipeline([
        ("preprocess", preprocessing()),
        ("model", estimator)
    ])

    pipeline.fit(X_train, y_train)
    probabilities = pipeline.predict_proba(X_val)[:, 1]

    candidates = []

    for threshold in np.arange(0.05, 0.96, 0.01):
        threshold = round(float(threshold), 2)
        metrics = evaluate(y_val, probabilities, threshold)

        candidates.append((threshold, metrics))

    threshold, metrics = max(
        candidates,
        key=lambda x: (
            x[1]["balanced_accuracy"],
            x[1]["f1"]
        )
    )

    results[name] = {
        "threshold": threshold,
        "validation": metrics
    }

    trained[name] = pipeline

    print("Threshold:", threshold)
    print(json.dumps(metrics, indent=2))

best_name = max(
    results,
    key=lambda name: (
        results[name]["validation"]["pr_auc"],
        results[name]["validation"]["balanced_accuracy"]
    )
)

best = trained[best_name]
threshold = results[best_name]["threshold"]

test_probabilities = best.predict_proba(X_test)[:, 1]
test_metrics = evaluate(y_test, test_probabilities, threshold)

baseline_probabilities = np.full(
    len(y_test), float(y_train.mean())
)

baseline = evaluate(y_test, baseline_probabilities, 0.5)

report = {
    "project": "MECHVO Advanced Predictive Maintenance",
    "dataset": DATA.name,
    "data_source": "Synthetic academic dataset",
    "selected_model": best_name,
    "selected_threshold": threshold,
    "validation_results": results,
    "historical_test": test_metrics,
    "baseline": baseline,
    "production_approved": False,
    "limitations": [
        "Historical test period was previously examined.",
        "Fresh independent evaluation is required.",
        "Real-world predictive accuracy is not established."
    ]
}

joblib.dump({
    "pipeline": best,
    "threshold": threshold,
    "features": FEATURES,
    "algorithm": best_name,
    "production_approved": False
}, OUT / "predictive_maintenance_advanced.joblib")

(OUT / "predictive_maintenance_advanced_evaluation.json").write_text(
    json.dumps(report, indent=4),
    encoding="utf-8"
)

print("\n========== BEST MODEL ==========")
print("Algorithm:", best_name)
print("Threshold:", threshold)

print("\n========== HISTORICAL TEST RESULTS ==========")
print(json.dumps(test_metrics, indent=2))

print("\n========== BASELINE ==========")
print(json.dumps(baseline, indent=2))

print("\nADVANCED TRAINING COMPLETED")
print("Model and evaluation report saved.")
print("Production predictions remain disabled.")

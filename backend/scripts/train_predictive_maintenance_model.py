
import csv
import json
import math
import random
from pathlib import Path
from datetime import date
from collections import Counter

BASE_DIR = Path(__file__).resolve().parents[1]
DATASET_PATH = BASE_DIR / "data" / "predictive_maintenance_synthetic_v1.csv"
MODEL_DIR = BASE_DIR / "models"

MODEL_PATH = MODEL_DIR / "predictive_maintenance_model_v1.json"
REPORT_PATH = MODEL_DIR / "predictive_maintenance_evaluation_v1.json"

TARGET = "failure_next_30d"

NUMERIC_FEATURES = [
    "equipment_age_months",
    "cumulative_operating_hours",
    "operating_hours_last_30d",
    "idle_hours_last_30d",
    "breakdown_hours_last_90d",
    "days_since_last_maintenance",
    "maintenance_count_last_365d",
    "breakdown_count_last_365d",
    "fuel_liters_last_30d",
]

CATEGORICAL_FEATURES = [
    "equipment_category",
    "previous_fault_type",
]

LEARNING_RATE = 0.01
ITERATIONS = 2500
L2_STRENGTH = 0.01
RANDOM_SEED = 42

def load_dataset():
    with DATASET_PATH.open(
        "r", encoding="utf-8-sig", newline=""
    ) as file:
        rows = list(csv.DictReader(file))

    if not rows:
        raise ValueError("Dataset is empty.")

    return rows

def sigmoid(value):
    value = max(-30.0, min(30.0, value))
    return 1.0 / (1.0 + math.exp(-value))

def prepare_training_data(train_rows, test_rows):
    categories = {}

    for column in CATEGORICAL_FEATURES:
        categories[column] = sorted({
            row[column] for row in train_rows
        })

    feature_names = list(NUMERIC_FEATURES)

    for column in CATEGORICAL_FEATURES:
        for category in categories[column]:
            feature_names.append(f"{column}={category}")

    means = {}
    scales = {}

    for column in NUMERIC_FEATURES:
        values = [float(row[column]) for row in train_rows]
        mean = sum(values) / len(values)

        variance = sum(
            (value - mean) ** 2 for value in values
        ) / len(values)

        scale = math.sqrt(variance)

        means[column] = mean
        scales[column] = scale if scale > 0 else 1.0

    def transform(rows):
        matrix = []

        for row in rows:
            values = []

            for column in NUMERIC_FEATURES:
                value = float(row[column])
                normalized = (
                    value - means[column]
                ) / scales[column]

                values.append(normalized)

            for column in CATEGORICAL_FEATURES:
                for category in categories[column]:
                    values.append(
                        1.0 if row[column] == category else 0.0
                    )

            matrix.append(values)

        return matrix

    x_train = transform(train_rows)
    x_test = transform(test_rows)

    y_train = [int(row[TARGET]) for row in train_rows]
    y_test = [int(row[TARGET]) for row in test_rows]

    return (
        x_train,
        y_train,
        x_test,
        y_test,
        feature_names,
        means,
        scales,
        categories,
    )

def train_logistic_regression(x_train, y_train):
    feature_count = len(x_train[0])
    weights = [0.0] * feature_count
    bias = 0.0

    if len(set(y_train)) < 2:
        raise ValueError("Training data must contain both classes.")

    for iteration in range(ITERATIONS):
        weight_gradients = [0.0] * feature_count
        bias_gradient = 0.0

        for features, actual in zip(x_train, y_train):
            score = bias + sum(
                weight * value
                for weight, value in zip(weights, features)
            )

            probability = sigmoid(score)
            error = probability - actual

            bias_gradient += error

            for index, value in enumerate(features):
                weight_gradients[index] += error * value

        count = len(y_train)

        bias -= LEARNING_RATE * bias_gradient / count

        for index in range(feature_count):
            gradient = (
                weight_gradients[index] / count
                + L2_STRENGTH * weights[index]
            )

            weights[index] -= LEARNING_RATE * gradient

    return weights, bias


def evaluate(y_true, probabilities, threshold=0.5):
    predictions = [
        1 if probability >= threshold else 0
        for probability in probabilities
    ]

    true_positive = sum(
        actual == 1 and predicted == 1
        for actual, predicted in zip(y_true, predictions)
    )

    true_negative = sum(
        actual == 0 and predicted == 0
        for actual, predicted in zip(y_true, predictions)
    )

    false_positive = sum(
        actual == 0 and predicted == 1
        for actual, predicted in zip(y_true, predictions)
    )

    false_negative = sum(
        actual == 1 and predicted == 0
        for actual, predicted in zip(y_true, predictions)
    )

    total = len(y_true)

    accuracy = (
        (true_positive + true_negative) / total
    )

    precision = (
        true_positive / (true_positive + false_positive)
        if true_positive + false_positive else 0.0
    )

    recall = (
        true_positive / (true_positive + false_negative)
        if true_positive + false_negative else 0.0
    )

    f1 = (
        2 * precision * recall / (precision + recall)
        if precision + recall else 0.0
    )

    sensitivity = recall

    specificity = (
        true_negative / (true_negative + false_positive)
        if true_negative + false_positive else 0.0
    )

    balanced_accuracy = (sensitivity + specificity) / 2

    return {
        "accuracy": round(accuracy, 4),
        "balanced_accuracy": round(balanced_accuracy, 4),
        "precision": round(precision, 4),
        "recall": round(recall, 4),
        "f1_score": round(f1, 4),
        "confusion_matrix": [
            [true_negative, false_positive],
            [false_negative, true_positive],
        ],
        "test_positive_records": sum(y_true),
        "test_negative_records": total - sum(y_true),
    }


def select_threshold(y_true, probabilities):
    best_threshold = 0.5
    best_results = None
    best_score = (-1.0, -1.0)

    for step in range(10, 91):
        threshold = step / 100
        results = evaluate(y_true, probabilities, threshold)

        score = (
            results["balanced_accuracy"],
            results["f1_score"],
        )

        if score > best_score:
            best_score = score
            best_threshold = threshold
            best_results = results

    return best_threshold, best_results


def predict_probabilities(matrix, weights, bias):
    results = []

    for features in matrix:
        score = bias + sum(
            weight * value
            for weight, value in zip(weights, features)
        )

        results.append(sigmoid(score))

    return results

def main():
    MODEL_DIR.mkdir(parents=True, exist_ok=True)

    rows = load_dataset()

    train_rows = []
    validation_rows = []
    test_rows = []

    for row in rows:
        sample_date = date.fromisoformat(row["sample_date"])

        if sample_date <= date(2025, 6, 30):
            train_rows.append(row)

        elif date(2025, 7, 1) <= sample_date <= date(2025, 11, 30):
            validation_rows.append(row)

        elif sample_date >= date(2026, 1, 1):
            test_rows.append(row)

    if not train_rows or not validation_rows or not test_rows:
        raise ValueError("Training, validation, or testing data is empty.")

    remaining_rows = validation_rows + test_rows

    (
        x_train,
        y_train,
        x_remaining,
        y_remaining,
        feature_names,
        means,
        scales,
        categories,
    ) = prepare_training_data(train_rows, remaining_rows)

    validation_count = len(validation_rows)

    x_validation = x_remaining[:validation_count]
    y_validation = y_remaining[:validation_count]

    x_test = x_remaining[validation_count:]
    y_test = y_remaining[validation_count:]

    for name, labels in [
        ("Training", y_train),
        ("Validation", y_validation),
        ("Testing", y_test),
    ]:
        if len(set(labels)) < 2:
            raise ValueError(
                f"{name} data must contain both failure classes."
            )

    print("\\nDATA SPLIT")
    print("-" * 40)
    print("Training records:", len(x_train))
    print("Validation records:", len(x_validation))
    print("Testing records:", len(x_test))
    print("Training failures:", sum(y_train))
    print("Validation failures:", sum(y_validation))
    print("Testing failures:", sum(y_test))
    print("Training period: Jan 2024 - Jun 2025")
    print("Validation period: Jul 2025 - Nov 2025")
    print("Excluded period: Dec 2025")
    print("Testing period: Jan 2026 - Dec 2026")

    print("\\nTRAINING LOGISTIC REGRESSION")
    print("-" * 40)

    weights, bias = train_logistic_regression(x_train, y_train)

    print("Training completed.")
    print("Iterations:", ITERATIONS)
    print("Features:", len(feature_names))

    validation_probabilities = predict_probabilities(
        x_validation, weights, bias
    )

    selected_threshold, validation_results = select_threshold(
        y_validation, validation_probabilities
    )

    print("\\nVALIDATION RESULTS")
    print("-" * 40)
    print("Selected threshold:", selected_threshold)
    print("Balanced accuracy:", validation_results["balanced_accuracy"])
    print("Precision:", validation_results["precision"])
    print("Recall:", validation_results["recall"])
    print("F1-score:", validation_results["f1_score"])
    print("Confusion matrix:", validation_results["confusion_matrix"])

    # The final test data is evaluated only after threshold selection.
    test_probabilities = predict_probabilities(
        x_test, weights, bias
    )

    model_results = evaluate(
        y_test, test_probabilities, selected_threshold
    )

    majority_prediction = (
        1 if sum(y_train) > len(y_train) / 2 else 0
    )

    baseline_probabilities = [
        float(majority_prediction) for _ in y_test
    ]

    baseline_results = evaluate(
        y_test, baseline_probabilities
    )

    print("\\nFINAL TEST RESULTS")
    print("-" * 40)

    for name, results in [
        ("Majority baseline", baseline_results),
        ("Logistic Regression", model_results),
    ]:
        print("\\n" + name)
        print("Accuracy:", results["accuracy"])
        print("Balanced accuracy:", results["balanced_accuracy"])
        print("Precision:", results["precision"])
        print("Recall:", results["recall"])
        print("F1-score:", results["f1_score"])
        print("Confusion matrix:", results["confusion_matrix"])

    model_data = {
        "algorithm": "Logistic Regression",
        "target": TARGET,
        "prediction_horizon": "30 days",
        "weights": weights,
        "bias": bias,
        "feature_names": feature_names,
        "numeric_features": NUMERIC_FEATURES,
        "categorical_features": CATEGORICAL_FEATURES,
        "means": means,
        "scales": scales,
        "categories": categories,
        "threshold": selected_threshold,
        "data_source": "Synthetic academic dataset",
    }

    MODEL_PATH.write_text(
        json.dumps(model_data, indent=4),
        encoding="utf-8",
    )

    report = {
        "project": "MECHVO Predictive Maintenance",
        "dataset": DATASET_PATH.name,
        "data_source": "Synthetic academic dataset",
        "target": TARGET,
        "prediction_horizon": "30 days",
        "training_period": "2024-01 to 2025-06",
        "validation_period": "2025-07 to 2025-11",
        "excluded_period": "2025-12",
        "testing_period": "2026-01 to 2026-12",
        "training_records": len(x_train),
        "validation_records": len(x_validation),
        "testing_records": len(x_test),
        "selected_threshold": selected_threshold,
        "features": feature_names,
        "algorithm": "Logistic Regression",
        "iterations": ITERATIONS,
        "validation": validation_results,
        "baseline": baseline_results,
        "model": model_results,
        "model_file": str(MODEL_PATH),
        "limitations": [
            "Dataset is synthetically generated for academic research.",
            "Evaluation does not establish real-world predictive accuracy.",
            "Predictions are prototype estimates based on generated data.",
            "Real operational data is required for field validation.",
        ],
    }

    REPORT_PATH.write_text(
        json.dumps(report, indent=4),
        encoding="utf-8",
    )

    print("\\nSAVED FILES")
    print("-" * 40)
    print("Model:", MODEL_PATH)
    print("Evaluation:", REPORT_PATH)
    print("\\nTraining and evaluation completed.")


if __name__ == "__main__":
    main()
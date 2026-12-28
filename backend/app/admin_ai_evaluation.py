
import json
import math
from pathlib import Path


def maintenance_evaluation():

    path = (
        Path(__file__).resolve().parents[1]
        / "models"
        / "predictive_maintenance_advanced_evaluation.json"
    )

    data = json.loads(
        path.read_text(encoding="utf-8-sig")
    )

    test = data["historical_test"]
    baseline = data["baseline"]

    def pct(record, key):
        value = float(record[key])

        if not math.isfinite(value) or not 0 <= value <= 1:
            raise ValueError("Invalid metric: " + key)

        return round(value * 100, 2)

    def card(label, value, unit=""):
        return {
            "label": label,
            "value": value,
            "unit": unit
        }

    def table(columns, rows):
        return {
            "columns": columns,
            "rows": rows,
            "row_count": len(rows)
        }

    keys = [
        ("Accuracy", "accuracy"),
        ("Balanced accuracy", "balanced_accuracy"),
        ("Precision", "precision"),
        ("Recall", "recall"),
        ("F1", "f1"),
        ("ROC-AUC x100", "roc_auc"),
        ("PR-AUC x100", "pr_auc")
    ]

    comparison = [
        [name, pct(test, key), pct(baseline, key)]
        for name, key in keys
    ]

    validation = []

    for name, model in data["validation_results"].items():

        result = model["validation"]

        validation.append([
            name,
            float(model["threshold"]),
            pct(result, "balanced_accuracy"),
            pct(result, "precision"),
            pct(result, "recall"),
            pct(result, "roc_auc")
        ])

    matrix = test["confusion_matrix"]

    if (
        len(matrix) != 2
        or any(len(row) != 2 for row in matrix)
        or any(
            type(v) is not int or v < 0
            for row in matrix for v in row
        )
    ):
        raise ValueError("Invalid confusion matrix")

    return {
        "source": "Experimental ML evaluation / synthetic data",

        "reply": (
            "Stored predictive maintenance evaluation, "
            "including baseline comparison and confusion matrix. "
            "These results do not establish real-world accuracy."
        ),

        "cards": [
            card("Selected model", data["selected_model"]),
            card("Threshold", data["selected_threshold"]),
            card("Accuracy", pct(test, "accuracy"), "%"),
            card(
                "Balanced accuracy",
                pct(test, "balanced_accuracy"),
                "%"
            ),
            card("Precision", pct(test, "precision"), "%"),
            card("Recall", pct(test, "recall"), "%"),
            card("F1 score", pct(test, "f1"), "%"),
            card("ROC-AUC", format(float(test["roc_auc"]), ".4f")),
            card(
                "Production approved",
                "Yes" if data["production_approved"] is True
                else "No"
            )
        ],

        "tables": [
            table(
                [
                    "Metric",
                    "Selected model (%)",
                    "Baseline (%)"
                ],
                comparison
            ),

            table(
                [
                    "Validation model",
                    "Threshold",
                    "Balanced accuracy (%)",
                    "Precision (%)",
                    "Recall (%)",
                    "ROC-AUC x100"
                ],
                validation
            ),

            table(
                [
                    "Actual class",
                    "Predicted negative",
                    "Predicted positive"
                ],
                [
                    ["Negative", matrix[0][0], matrix[0][1]],
                    ["Positive", matrix[1][0], matrix[1][1]]
                ]
            )
        ],

        "chart": [
            {
                "label": data["selected_model"],
                "value": pct(test, "balanced_accuracy")
            },
            {
                "label": "Majority baseline",
                "value": pct(baseline, "balanced_accuracy")
            }
        ],

        "chart_label": "Historical test balanced accuracy (%)",

        "notes": [
            "Source file: " + path.name,
            "Dataset: " + data["dataset"],
            "Validation and historical test are separate splits.",
            "ROC-AUC and PR-AUC x100 are not accuracy percentages.",
            "Equipment safety decisions require verified inspections.",
            *data["limitations"]
        ]
    }


def business_evaluation():

    from app.business_forecasting import load_artifacts

    artifacts = load_artifacts()

    targets = [
        ("rental_demand", "Rental demand", "Bookings"),
        ("revenue", "Revenue", "INR"),
        ("profit", "Profit", "INR")
    ]

    rows = []
    cards = []
    chart = []

    for key, label, unit in targets:

        metadata = artifacts[key]["metadata"]

        if metadata["training_source"] != "synthetic":
            raise ValueError("Unexpected training source")

        test = metadata["test_metrics"]
        baseline = metadata["baseline_metrics"]

        r2 = float(test["r2"])
        mae = float(test["mae"])
        rmse = float(test["rmse"])
        baseline_mae = float(baseline["mae"])

        if not all(
            math.isfinite(v)
            for v in (r2, mae, rmse, baseline_mae)
        ):
            raise ValueError("Invalid evaluation metrics")

        if r2 > 1 or min(mae, rmse, baseline_mae) < 0:
            raise ValueError("Invalid evaluation metrics")

        improvement = (
            round((baseline_mae - mae) / baseline_mae * 100, 2)
            if baseline_mae > 0
            else "Not available"
        )

        rows.append([
            label,
            metadata["algorithm"],
            f"{r2:.4f}",
            round(mae, 2),
            round(rmse, 2),
            round(baseline_mae, 2),
            unit,
            improvement
        ])

        cards.append({
            "label": label + " R-squared",
            "value": f"{r2:.4f}",
            "unit": ""
        })

        cards.append({
            "label": label + " MAE",
            "value": round(mae, 2),
            "unit": "INR" if unit == "INR" else ""
        })

        chart.append({
            "label": label,
            "value": r2
        })

    cards.append({
        "label": "Production approved",
        "value": "No",
        "unit": ""
    })

    return {
        "source": "Experimental XGBoost / synthetic evaluation",

        "reply": (
            "Stored evaluation metrics for rental demand, "
            "revenue and profit forecasting models."
        ),

        "cards": cards,

        "chart": chart,

        "chart_label": "Forecasting model R-squared",

        "tables": [{
            "columns": [
                "Model",
                "Algorithm",
                "R-squared",
                "MAE",
                "RMSE",
                "Baseline MAE",
                "Units",
                "MAE reduction (%)"
            ],
            "rows": rows,
            "row_count": len(rows)
        }],

        "notes": [
            "Source: metadata stored in the existing model artifacts.",
            "Evaluation uses synthetic held-out test data.",
            "R-squared is not an accuracy percentage.",
            "R-squared may be negative for a poor model.",
            "MAE is mean absolute error.",
            "RMSE is root mean squared error.",
            "Lower MAE and RMSE indicate smaller test errors.",
            "Compare errors within the same target and unit.",
            "MAE reduction compares the model against its recorded baseline.",
            "Real-world forecasting accuracy is not established.",
            "Individual actual-versus-predicted observations are not supplied here."
        ]
    }

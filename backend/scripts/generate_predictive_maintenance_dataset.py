
"""
MECHVO - Synthetic Predictive Maintenance Dataset Generator

Academic research prototype only.
All generated observations and failure labels are synthetic.
This script READS the equipment table and writes CSV/README files.
It never modifies database records.
"""

import csv
import math
import random
from collections import Counter
from datetime import date, timedelta
from pathlib import Path

import sys
from sqlalchemy import text

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from app.database import engine


# ---------------------------------------------------------
# Configuration
# ---------------------------------------------------------

RANDOM_SEED = 42
random.seed(RANDOM_SEED)

START_DATE = date(2024, 1, 1)
END_DATE = date(2026, 12, 1)

OUTPUT_DIR = Path(__file__).resolve().parent.parent / "data"
CSV_FILE = OUTPUT_DIR / "predictive_maintenance_synthetic_v1.csv"
README_FILE = OUTPUT_DIR / "predictive_maintenance_dataset_README.md"

OBSERVATION_COLUMNS = [
    "sample_date",
    "equipment_id",
    "equipment_name",
    "equipment_category",
    "equipment_age_months",
    "cumulative_operating_hours",
    "operating_hours_last_30d",
    "idle_hours_last_30d",
    "breakdown_hours_last_90d",
    "days_since_last_maintenance",
    "maintenance_count_last_365d",
    "breakdown_count_last_365d",
    "fuel_liters_last_30d",
    "previous_fault_type",
    "failure_next_30d",
]

# Equipment-specific simulated failure modes.
FAULT_PATTERNS = {
    "excavator": [
        "Hydraulic system",
        "Engine overheating",
        "Track wear",
        "Filter blockage",
    ],
    "loader": [
        "Hydraulic system",
        "Engine wear",
        "Tyre wear",
        "Transmission issue",
    ],
    "crane": [
        "Brake system",
        "Wire rope wear",
        "Hydraulic system",
        "Motor issue",
    ],
    "generator": [
        "Battery failure",
        "Engine issue",
        "Cooling system",
        "Fuel system",
    ],
    "road": [
        "Vibration system",
        "Hydraulic system",
        "Roller wear",
        "Conveyor issue",
    ],
    "small": [
        "Motor failure",
        "Blade wear",
        "Overheating",
        "Electrical issue",
    ],
    "garden": [
        "Blade wear",
        "Motor issue",
        "Belt wear",
        "Fuel system",
    ],
    "transport": [
        "Engine issue",
        "Brake wear",
        "Tyre wear",
        "Transmission issue",
    ],
    "industrial": [
        "Motor issue",
        "Cooling system",
        "Electrical issue",
        "Hydraulic system",
    ],
    "general": [
        "Engine issue",
        "Hydraulic system",
        "Electrical issue",
        "Component wear",
    ],
}


def get_equipment_type(name, category):
    """Choose a failure-pattern group from equipment name/category."""

    name = (name or "").lower()
    category = (category or "").lower()

    if any(word in name for word in ["excavator", "dozer"]):
        return "excavator"

    if any(word in name for word in ["loader", "backhoe", "skid steer"]):
        return "loader"

    if "crane" in name or "lifting" in category or "forklift" in name:
        return "crane"

    if "generator" in name:
        return "generator"

    if any(word in name for word in [
        "roller", "paver", "grader", "compactor",
        "milling", "planer", "spreader", "patcher",
    ]):
        return "road"

    if "gardening" in category or any(word in name for word in [
        "grass", "trimmer", "mower", "blower", "chipper",
        "stump", "lawn", "sod cutter", "hedge", "log splitter",
    ]):
        return "garden"

    if "small equipment" in category:
        return "small"

    if "transport" in category or "truck" in name or "trailer" in name:
        return "transport"

    if "industrial" in category or "industrial" in name:
        return "industrial"

    return "general"


def get_months():
    """Return first day of each month in the simulation period."""

    current = START_DATE
    months = []

    while current <= END_DATE:
        months.append(current)

        if current.month == 12:
            current = date(current.year + 1, 1, 1)
        else:
            current = date(current.year, current.month + 1, 1)

    return months


def get_equipment():
    """Read existing equipment without changing the database."""

    if engine is None:
        raise RuntimeError("Database engine is not configured.")

    query = text("""
        SELECT id, name, category
        FROM equipment
        ORDER BY id
    """)

    with engine.connect() as connection:
        return connection.execute(query).mappings().all()


def generate_equipment_history(equipment):
    """Generate chronological observations for one equipment item."""

    equipment_id = equipment["id"]
    name = equipment["name"] or "Unknown equipment"
    category = equipment["category"] or "Unknown category"

    equipment_type = get_equipment_type(name, category)
    fault_options = FAULT_PATTERNS[equipment_type]

    # Different machines have different simulated usage intensity.
    usage_factor = random.uniform(0.55, 1.45)
    wear_sensitivity = random.uniform(0.75, 1.35)

    cumulative_hours = random.uniform(100, 900)
    last_maintenance = START_DATE - timedelta(
        days=random.randint(10, 180)
    )

    maintenance_dates = []
    breakdown_dates = []
    failure_events = []
    previous_fault = "None"

    records = []

    for sample_date in get_months():

        # Simulate monthly activity.
        operating_hours = max(
            0,
            random.gauss(105 * usage_factor, 25)
        )

        idle_hours = max(
            0,
            random.gauss(35, 12)
        )

        cumulative_hours += operating_hours

        # Simulate maintenance events.
        if (
            (sample_date - last_maintenance).days
            > random.randint(100, 190)
        ):
            maintenance_dates.append(sample_date)
            last_maintenance = sample_date

        # Historical breakdowns before this sample date.
        days_since_maintenance = (
            sample_date - last_maintenance
        ).days

        maintenance_count = sum(
            1 for d in maintenance_dates
            if 0 <= (sample_date - d).days <= 365
        )

        breakdown_count = sum(
            1 for d in breakdown_dates
            if 0 <= (sample_date - d).days <= 365
        )

        breakdown_hours_90d = random.uniform(0, 1.5)

        for breakdown_date in breakdown_dates:
            if 0 <= (sample_date - breakdown_date).days <= 90:
                breakdown_hours_90d += random.uniform(1, 5)

        # Stronger synthetic risk relationship for academic model testing.
        # These are simulated probabilities, not measured field risks.
        wear_risk = min(
            0.22,
            (cumulative_hours / 12000) * wear_sensitivity * 0.22
        )

        overdue_risk = min(
            0.22,
            max(0, days_since_maintenance - 90) / 365 * 0.22
        )

        usage_risk = min(
            0.12,
            operating_hours / 250 * 0.12
        )

        history_risk = min(
            0.25,
            breakdown_count * 0.12
        )

        recent_breakdown_risk = min(
            0.18,
            breakdown_hours_90d / 12 * 0.18
        )

        simulated_risk = (
            0.02
            + wear_risk
            + overdue_risk
            + usage_risk
            + history_risk
            + recent_breakdown_risk
        )

        simulated_risk = min(0.75, simulated_risk)

        # Future label: whether a failure occurs in the next 30 days.
        failure_probability = simulated_risk
        failure_next_30d = int(
            random.random() < failure_probability
        )

        if failure_next_30d:
            future_failure_date = sample_date + timedelta(
                days=random.randint(1, 30)
            )
            failure_events.append(future_failure_date)

        previous_fault = (
            random.choice(fault_options)
            if breakdown_count > 0
            else "None"
        )

        fuel_factor = {
            "small": 1.5,
            "garden": 2.0,
            "generator": 8.0,
            "crane": 12.0,
            "excavator": 15.0,
            "loader": 12.0,
            "road": 13.0,
            "transport": 14.0,
            "industrial": 7.0,
            "general": 6.0,
        }[equipment_type]

        fuel_liters = max(
            0,
            operating_hours * fuel_factor
            + random.gauss(0, fuel_factor * 3)
        )

        records.append({
            "sample_date": sample_date.isoformat(),
            "equipment_id": equipment_id,
            "equipment_name": name,
            "equipment_category": category,
            "equipment_age_months": (
                (sample_date.year - START_DATE.year) * 12
                + sample_date.month - START_DATE.month
            ),
            "cumulative_operating_hours": round(
                cumulative_hours, 1
            ),
            "operating_hours_last_30d": round(
                operating_hours, 1
            ),
            "idle_hours_last_30d": round(idle_hours, 1),
            "breakdown_hours_last_90d": round(
                breakdown_hours_90d, 1
            ),
            "days_since_last_maintenance": days_since_maintenance,
            "maintenance_count_last_365d": maintenance_count,
            "breakdown_count_last_365d": breakdown_count,
            "fuel_liters_last_30d": round(fuel_liters, 1),
            "previous_fault_type": previous_fault,
            "failure_next_30d": failure_next_30d,
        })

        # Future failure is recorded only after the current
        # observation has been created.
        if failure_next_30d:
            breakdown_dates.append(future_failure_date)

    return records


def write_readme(total_rows, total_equipment, positives):
    """Document dataset source and limitations."""

    positive_percentage = (
        positives / total_rows * 100 if total_rows else 0
    )

    content = f"""# MECHVO Predictive Maintenance Dataset

## Dataset type
Synthetic academic research dataset. All observations, maintenance
patterns, breakdown events and target labels are generated by simulation.
They are not actual field measurements or verified real-world events.

## Dataset details
- Equipment records: {total_equipment}
- Observation rows: {total_rows}
- Simulation period: January 2024 to December 2026
- Monthly observations per equipment: 36
- Random seed: {RANDOM_SEED}
- Positive failure labels: {positives}
- Positive label percentage: {positive_percentage:.2f}%

## Target
`failure_next_30d` indicates whether a simulated failure event occurs
within 30 days after the sample date.

- 0 = No simulated failure
- 1 = Simulated failure

## Important limitations
This dataset is generated for an academic proof-of-concept.
Model evaluation on this dataset does not demonstrate real-world
predictive accuracy. Real operational validation requires actual
equipment history and field observations.

## Output
`predictive_maintenance_synthetic_v1.csv`
"""

    README_FILE.write_text(content, encoding="utf-8")


def main():
    OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    equipment_rows = get_equipment()

    if not equipment_rows:
        raise RuntimeError("No equipment records found.")

    all_records = []

    for equipment in equipment_rows:
        all_records.extend(
            generate_equipment_history(equipment)
        )

    # Basic dataset validation.
    expected_rows = len(equipment_rows) * 36

    if len(all_records) != expected_rows:
        raise RuntimeError(
            f"Expected {expected_rows} rows, got {len(all_records)}"
        )

    unique_pairs = {
        (row["equipment_id"], row["sample_date"])
        for row in all_records
    }

    if len(unique_pairs) != len(all_records):
        raise RuntimeError("Duplicate equipment/date pairs found.")

    if any(
        value is None
        for row in all_records
        for value in row.values()
    ):
        raise RuntimeError("Missing values found.")

    labels = Counter(
        row["failure_next_30d"]
        for row in all_records
    )

    if not set(labels).issubset({0, 1}):
        raise RuntimeError("Invalid target labels found.")

    with CSV_FILE.open(
        "w",
        newline="",
        encoding="utf-8-sig"
    ) as csv_file:
        writer = csv.DictWriter(
            csv_file,
            fieldnames=OBSERVATION_COLUMNS
        )
        writer.writeheader()
        writer.writerows(all_records)

    write_readme(
        len(all_records),
        len(equipment_rows),
        labels[1]
    )

    print("\nDATASET GENERATED SUCCESSFULLY")
    print("--------------------------------")
    print("Equipment:", len(equipment_rows))
    print("Rows:", len(all_records))
    print("Expected rows:", expected_rows)
    print("Positive labels:", labels[1])
    print("Negative labels:", labels[0])
    print(
        "Positive percentage:",
        round(labels[1] / len(all_records) * 100, 2),
        "%"
    )
    print("CSV:", CSV_FILE)
    print("README:", README_FILE)
    print("\nDatabase records were not modified.")


if __name__ == "__main__":
    main()

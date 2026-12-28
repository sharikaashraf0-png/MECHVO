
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
CSV_FILE = OUTPUT_DIR / "predictive_maintenance_synthetic_v4.csv"
README_FILE = OUTPUT_DIR / "predictive_maintenance_dataset_v4_README.md"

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
    """Generate chronological synthetic equipment health history."""

    equipment_id = equipment["id"]
    name = equipment["name"] or "Unknown equipment"
    category = equipment["category"] or "Unknown category"

    equipment_type = get_equipment_type(name, category)
    fault_options = FAULT_PATTERNS[equipment_type]

    usage_factor = random.uniform(0.55, 1.45)
    wear_sensitivity = random.uniform(0.75, 1.35)
    fault_susceptibility = random.uniform(0.75, 1.30)

    # Initial simulated condition and equipment age.
    equipment_age_months = random.randint(12, 120)
    wear = random.uniform(0.12, 0.38)
    cumulative_hours = random.uniform(100, 900)

    initial_maintenance_date = START_DATE - timedelta(
        days=random.randint(10, 180)
    )
    maintenance_dates = [initial_maintenance_date]
    breakdown_events = []
    records = []

    maintenance_interval_hours = random.uniform(650, 1050)

    previous_fault = "None"
    months = get_months()

    for sample_date in months:

        # Apply only breakdowns that have actually occurred.
        occurred_breakdowns = [
            event for event in breakdown_events
            if event["date"] <= sample_date
            and not event.get("wear_applied", False)
        ]

        for event in occurred_breakdowns:
            wear = min(
                1.0,
                wear + event["wear_increase"]
            )
            event["wear_applied"] = True

        # Generate monthly usage.
        operating_hours = max(
            0,
            random.gauss(105 * usage_factor, 25)
        )
        idle_hours = max(0, random.gauss(35, 12))

        cumulative_hours += operating_hours
        equipment_age_months += 1

        # Operating hours gradually increase equipment wear.
        wear += (
            operating_hours
            / maintenance_interval_hours
            * 0.16
            * wear_sensitivity
        )

        wear = min(1.0, wear)

        # Preventive maintenance is triggered by accumulated wear.
        if wear >= random.uniform(0.58, 0.78):
            maintenance_dates.append(sample_date)

            # Servicing reduces wear but does not make the
            # equipment completely new.
            wear = max(0.08, wear * random.uniform(0.28, 0.45))

        # Historical records only: no future events are included.
        days_since_maintenance = (
            sample_date - maintenance_dates[-1]
        ).days

        maintenance_count = sum(
            1 for event_date in maintenance_dates
            if 0 <= (sample_date - event_date).days <= 365
        )

        historical_breakdowns = [
            event for event in breakdown_events
            if 0 <= (sample_date - event["date"]).days <= 365
        ]

        recent_breakdowns = [
            event for event in breakdown_events
            if 0 <= (sample_date - event["date"]).days <= 90
        ]

        breakdown_count = len(historical_breakdowns)

        breakdown_hours_90d = sum(
            event["duration"] for event in recent_breakdowns
        )

        previous_fault = (
            historical_breakdowns[-1]["fault"]
            if historical_breakdowns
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

        # Features are captured before the future failure event.
        records.append({
            "sample_date": sample_date.isoformat(),
            "equipment_id": equipment_id,
            "equipment_name": name,
            "equipment_category": category,
            "equipment_age_months": equipment_age_months,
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
            "failure_next_30d": 0,
        })

        # Observable dataset features determine simulated failure risk.
        # This is an academic simulator, not a measured failure rate.
        age_risk = min(0.05, equipment_age_months / 3000)
        cumulative_usage_risk = min(0.05, cumulative_hours / 30000)
        recent_usage_risk = min(0.04, operating_hours / 3000)
        breakdown_count_risk = min(0.10, breakdown_count * 0.025)
        breakdown_duration_risk = min(0.06, breakdown_hours_90d * 0.003)
        maintenance_gap_risk = min(0.06, days_since_maintenance / 4000)

        maintenance_protection = min(
            0.025,
            maintenance_count * 0.008
        )

        monthly_failure_probability = (
            0.012
            + age_risk
            + cumulative_usage_risk
            + recent_usage_risk
            + breakdown_count_risk
            + breakdown_duration_risk
            + maintenance_gap_risk
            - maintenance_protection
        )

        monthly_failure_probability = min(
            0.35,
            max(0.005, monthly_failure_probability)
        )

        # Simulate a failure date only inside the next 30 days.
        if random.random() < monthly_failure_probability:
            failure_date = sample_date + timedelta(
                days=random.randint(1, 30)
            )

            fault = random.choice(fault_options)
            duration = round(random.uniform(2, 14), 1)

            breakdown_events.append({
                "date": failure_date,
                "fault": fault,
                "duration": duration,
                "wear_increase": random.uniform(0.12, 0.25),
                "wear_applied": False,
            })

            records[-1]["failure_next_30d"] = 1

    # Recalculate labels from all simulated failure events.
    for record in records:
        observed = date.fromisoformat(record["sample_date"])
        horizon = observed + timedelta(days=30)

        record["failure_next_30d"] = int(any(
            observed < event["date"] <= horizon
            for event in breakdown_events
        ))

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

## V4 target correction
Failure labels are recalculated from all simulated breakdown events
within the next 30 days of each observation.

The V3 failure probability assumptions are retained.
Monthly simulation does not model every possible daily failure.

## Important limitations
This dataset is generated for an academic proof-of-concept.
Model evaluation on this dataset does not demonstrate real-world
predictive accuracy. Real operational validation requires actual
equipment history and field observations.

## Output
`predictive_maintenance_synthetic_v4.csv`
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



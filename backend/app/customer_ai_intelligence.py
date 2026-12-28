
from datetime import date, datetime, timedelta
from decimal import Decimal
from collections import Counter
import re

from sqlalchemy import text
from fastapi import HTTPException


TOPICS = {
    "summary": "My rental overview",
    "bookings": "My bookings",
    "payments": "My payment balances",
    "analytics": "My rental expense analytics",
    "quotations": "My quotation details",
    "contracts": "My contract status",
    "delivery": "Delivery and collection",
    "priority": "My rental reminders",
    "overlaps": "Overlapping rental dates",
    "history": "My rental preferences",
    "support": "My support requests",
    "notifications": "My unread notifications",
}


def route_account_question(message):

    value = message.casefold()

    if not re.search(r"\b(my|mine|ente|enikku)\b", value):
        return None

    patterns = [
        ("quotes", r"quotation|quote"),
        ("contracts", r"contract|agreement"),
        ("analytics", r"expense|spending|analytics"),
        ("payments", r"payment|outstanding|balance|invoice"),
        ("delivery", r"delivery|collection|mobilization|dispatch"),
        ("overlaps", r"overlap|conflict"),
        ("priority", r"reminder|upcoming|return date|due date"),
        ("history", r"history|previous rentals|preference"),
        ("support", r"support request|ticket|complaint"),
        ("notifications", r"notification|unread"),
        ("bookings", r"booking|rental request"),
        ("summary", r"account|overview|rental summary"),
    ]

    for key, pattern in patterns:

        if re.search(pattern, value):

            return "quotations" if key == "quotes" else key

    return None


def display(value):

    if isinstance(value, Decimal):
        return float(value)

    if isinstance(value, (date, datetime)):
        return value.isoformat()

    return value


def read_customer_insight(db, customer, topic):

    if customer.role != "customer" or not customer.is_active:
        raise HTTPException(403, "Customer access required")

    if topic not in TOPICS:
        raise HTTPException(422, "Unknown account topic")

    cid = customer.id

    def rows(sql, **params):

        return [
            dict(row)
            for row in db.execute(
                text(sql),
                {"cid": cid, **params}
            ).mappings().all()
        ]

    def money(value):
        return round(float(value or 0), 2)

    result = {
        "title": TOPICS[topic],
        "cards": [],
        "tables": [],
        "chart": [],
        "links": [],
        "notes": [
            "Only records associated with your customer account are included.",
            "Account information is processed locally, not sent to Gemini."
        ]
    }

    def card(label, value, unit=""):

        result["cards"].append({
            "label": label,
            "value": display(value),
            "unit": unit
        })

    def table(data, keys, labels=None):

        result["tables"].append({
            "columns": labels or keys,
            "rows": [
                [display(row.get(key)) for key in keys]
                for row in data[:40]
            ],
            "row_count": len(data)
        })

    def link(label, path):

        result["links"].append({
            "label": label,
            "href": path
        })

    booking_topics = {
        "summary", "bookings", "payments",
        "priority", "overlaps", "history", "analytics"
    }

    bookings = []

    if topic in booking_topics:

        bookings = rows("""
            SELECT
                b.id,
                e.name AS equipment,
                b.rental_listing_id,
                b.start_date,
                b.end_date,
                b.booking_status,
                b.total_amount,
                COALESCE((
                    SELECT SUM(p.amount)
                    FROM payments p
                    WHERE p.booking_id = b.id
                    AND p.payment_status = 'paid'
                ), 0) AS paid,
                (
                    b.booking_status IN (
                        'approved', 'active', 'completed'
                    )
                    AND (
                        NOT COALESCE(
                            b.customer_confirmation_required,
                            FALSE
                        )
                        OR b.customer_confirmed_at IS NOT NULL
                    )
                ) AS payable

            FROM bookings b
            JOIN equipment e ON e.id = b.equipment_id
            WHERE b.customer_id = :cid
            ORDER BY b.created_at DESC
        """)

    eligible = [b for b in bookings if b["payable"]]

    for booking in bookings:

        booking["outstanding"] = max(
            Decimal("0"),
            booking["total_amount"] - booking["paid"]
        )

    if topic == "summary":

        card("Total bookings", len(bookings))

        card("Active bookings", sum(
            b["booking_status"] == "active"
            for b in bookings
        ))

        card("Recorded paid", money(sum(
            b["paid"] for b in bookings
        )), "INR")

        card("Payable outstanding", money(sum(
            b["outstanding"] for b in eligible
        )), "INR")

        statuses = Counter(
            b["booking_status"] for b in bookings
        )

        table(
            [
                {"status": key, "count": count}
                for key, count in statuses.items()
            ],
            ["status", "count"]
        )

        link("My bookings", "/customer/my-bookings")

    elif topic == "bookings":

        card("Booking records", len(bookings))

        table(
            bookings,
            ["id", "equipment", "start_date",
             "end_date", "booking_status"],
            ["Booking ID", "Equipment", "Start",
             "End", "Status"]
        )

        requests = rows("""
            SELECT id, start_date, end_date, status
            FROM rental_requests
            WHERE customer_id = :cid
            ORDER BY created_at DESC
        """)

        card("Rental requests", len(requests))

        table(
            requests,
            ["id", "start_date", "end_date", "status"],
            ["Request ID", "Start", "End", "Status"]
        )

        link("Open bookings", "/customer/my-bookings")

    elif topic == "payments":

        card("Payable booking value", money(sum(
            b["total_amount"] for b in eligible
        )), "INR")

        card("Paid on payable bookings", money(sum(
            b["paid"] for b in eligible
        )), "INR")

        card("Remaining balance", money(sum(
            b["outstanding"] for b in eligible
        )), "INR")

        table(
            eligible,
            ["id", "equipment", "total_amount",
             "paid", "outstanding"],
            ["Booking ID", "Equipment", "Total INR",
             "Paid INR", "Outstanding INR"]
        )

        result["notes"].append(
            "Payments are manually recorded. "
            "Refunded records do not count as paid collections. "
            "An outstanding balance is not necessarily overdue."
        )

        link("Open payments", "/customer/payments")

    elif topic == "analytics":

        months = rows("""
            SELECT
                TO_CHAR(
                    COALESCE(p.paid_at, p.created_at)
                    AT TIME ZONE 'Asia/Kolkata',
                    'YYYY-MM'
                ) AS month,
                SUM(p.amount) AS amount

            FROM payments p
            JOIN bookings b ON b.id = p.booking_id

            WHERE b.customer_id = :cid
            AND p.payment_status = 'paid'

            GROUP BY 1
            ORDER BY 1
        """)

        card(
            "Recorded rental payments",
            money(sum(
                row["amount"] for row in months
            )),
            "INR"
        )

        card("Confirmed payable bookings", len(eligible))

        result["chart"] = [
            {
                "label": x["month"],
                "value": money(x["amount"])
            }
            for x in months
        ]

        result["chart_label"] = "Monthly recorded rental expenses"
        result["chart_unit"] = "INR"

        table(
            months,
            ["month", "amount"],
            ["Month", "Amount INR"]
        )

        link("Payment history", "/customer/payments")

    elif topic == "quotations":

        quotations = rows("""
            SELECT
                q.quotation_number,
                q.status,
                q.rental_days,
                q.daily_rate,
                q.rental_subtotal,
                q.transportation_charge,
                q.mobilization_charge,
                q.other_charges,
                q.discount,
                q.total_amount

            FROM quotations q

            WHERE q.customer_id = :cid
            AND q.status IN ('Sent', 'Accepted', 'Rejected')

            AND (
                q.booking_id IS NOT NULL
                OR q.rental_request_id IS NOT NULL
            )

            AND (
                q.booking_id IS NULL
                OR EXISTS (
                    SELECT 1 FROM bookings b
                    WHERE b.id = q.booking_id
                    AND b.customer_id = :cid
                )
            )

            AND (
                q.rental_request_id IS NULL
                OR EXISTS (
                    SELECT 1 FROM rental_requests r
                    WHERE r.id = q.rental_request_id
                    AND r.customer_id = :cid
                )
            )

            ORDER BY q.created_at DESC
        """)

        card("Issued quotations", len(quotations))

        table(
            quotations,
            [
                "quotation_number", "status",
                "rental_days", "daily_rate",
                "rental_subtotal", "transportation_charge",
                "mobilization_charge", "other_charges",
                "discount", "total_amount"
            ],
            [
                "Quotation", "Status",
                "Rental days", "Daily rate INR",
                "Rental INR", "Transport INR",
                "Mobilization INR", "Other INR",
                "Discount INR", "Total INR"
            ]
        )

        result["notes"].append(
            "Quotation total equals rental subtotal plus "
            "recorded additional charges minus discount."
        )

        link("Review quotations", "/customer/my-bookings")

    elif topic == "contracts":

        contracts = rows("""
            SELECT
                c.contract_number,
                c.booking_id,
                c.status,
                b.start_date,
                b.end_date

            FROM contracts c
            JOIN bookings b ON b.id = c.booking_id

            WHERE b.customer_id = :cid
            AND c.status != 'Draft'

            ORDER BY c.created_at DESC
        """)

        card("Non-draft contracts", len(contracts))

        table(
            contracts,
            [
                "contract_number", "booking_id",
                "status", "start_date", "end_date"
            ],
            ["Contract", "Booking", "Status", "Start", "End"]
        )

        result["notes"].append(
            "This reports contract metadata, "
            "not analysis of full contract clauses."
        )

        link("View documents", "/customer/documents")

    elif topic == "delivery":

        deliveries = rows("""
            SELECT
                m.booking_id,
                e.name AS equipment,
                m.status,
                m.scheduled_delivery_at,
                m.scheduled_collection_at,
                m.delivered_at,
                m.returned_at

            FROM mobilizations m
            JOIN bookings b ON b.id = m.booking_id
            JOIN equipment e ON e.id = b.equipment_id

            WHERE b.customer_id = :cid

            ORDER BY m.created_at DESC
        """)

        table(
            deliveries,
            [
                "booking_id", "equipment", "status",
                "scheduled_delivery_at",
                "scheduled_collection_at",
                "delivered_at", "returned_at"
            ],
            [
                "Booking", "Equipment", "Status",
                "Scheduled delivery", "Scheduled collection",
                "Delivered", "Returned"
            ]
        )

        link("Track delivery", "/customer/mobilizations")

    elif topic == "priority":

        today = date.today()
        reminders = []

        for b in eligible:

            if b["booking_status"] == "completed":
                continue

            end = b["end_date"]

            if b["booking_status"] == "active" and end < today:
                action = "Verify equipment return status"

            elif today <= end <= today + timedelta(days=7):
                action = "Upcoming rental end date"

            else:
                continue

            reminders.append({
                "booking": b["id"],
                "equipment": b["equipment"],
                "date": end,
                "action": action
            })

        card("Return review reminders", len(reminders))

        table(
            reminders,
            ["booking", "equipment", "date", "action"]
        )

        link("Review rentals", "/customer/my-bookings")

    elif topic == "overlaps":

        active = sorted(
            [
                b for b in eligible
                if b["booking_status"] in ("approved", "active")
            ],
            key=lambda b: b["start_date"]
        )

        overlaps = []

        for index, first in enumerate(active):

            for second in active[index + 1:]:

                if second["start_date"] >= first["end_date"]:
                    break

                overlaps.append({
                    "first": first["id"],
                    "second": second["id"],
                    "from": second["start_date"],
                    "to": min(
                        first["end_date"], second["end_date"]
                    )
                })

                if len(overlaps) >= 40:
                    break

            if len(overlaps) >= 40:
                break

        table(
            overlaps,
            ["first", "second", "from", "to"],
            ["Booking A", "Booking B", "Overlap start", "Overlap end"]
        )

        result["notes"].append(
            "Overlapping rentals are not necessarily a problem. "
            "These records are provided for your review, up to 40 pairs."
        )

        link("View booking dates", "/customer/my-bookings")

    elif topic == "history":

        counts = Counter(
            b["equipment"] for b in eligible
        )

        history = [
            {"equipment": name, "bookings": count}
            for name, count in counts.most_common()
        ]

        table(history, ["equipment", "bookings"])

        result["preferred_names"] = [
            x["equipment"] for x in history[:5]
        ]

        result["chart"] = [
            {"label": x["equipment"], "value": x["bookings"]}
            for x in history[:8]
        ]

        result["chart_label"] = "Frequently rented equipment"
        result["chart_unit"] = "bookings"

        result["notes"].append(
            "Preferences are inferred from your confirmed rental history."
        )

        link("Browse equipment", "/customer/equipment")

    elif topic == "support":

        support = rows("""
            SELECT request_number, subject, category,
                   status, updated_at

            FROM support_requests
            WHERE customer_id = :cid

            ORDER BY updated_at DESC
        """)

        card("Support requests", len(support))

        table(
            support,
            ["request_number", "subject", "category",
             "status", "updated_at"]
        )

        link("Open support", "/customer/help-support")

    elif topic == "notifications":

        notifications = rows("""
            SELECT title, booking_status, created_at

            FROM notifications

            WHERE customer_id = :cid
            AND NOT is_read

            ORDER BY created_at DESC
        """)

        card("Unread notifications", len(notifications))

        table(
            notifications,
            ["title", "booking_status", "created_at"]
        )

        link("Notifications", "/customer/notifications")

    result["notes"].append(
        "Tables show up to 40 rows. "
        "Open the relevant module for complete records."
    )

    return result


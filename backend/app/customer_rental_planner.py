
from collections import Counter
from decimal import Decimal, InvalidOperation
from itertools import product
import math
import re


def tokens(value):
    return re.findall(
        r"[^\W_]+",
        str(value).casefold(),
        flags=re.UNICODE
    )


def relevance_scores(query, listings):

    docs = [
        Counter(tokens(" ".join(
            str(v or "")
            for v in (
                x.name,
                x.category,
                x.equipment_size,
                x.description
            )
        )))
        for x in listings
    ]

    q = Counter(tokens(query))

    df = Counter(
        word
        for doc in docs
        for word in doc
    )

    def weights(counter):
        return {
            word: count * (
                math.log(
                    (1 + len(docs)) / (1 + df[word])
                ) + 1
            )
            for word, count in counter.items()
        }

    qw = weights(q)

    qnorm = math.sqrt(
        sum(v * v for v in qw.values())
    )

    scores = {}

    for listing, doc in zip(listings, docs):

        dw = weights(doc)

        norm = math.sqrt(
            sum(v * v for v in dw.values())
        )

        scores[listing.id] = (
            sum(
                v * dw.get(k, 0)
                for k, v in qw.items()
            ) / (qnorm * norm)

            if qnorm and norm
            else 0.0
        )

    return scores


def find_project_bundle(
    listings,
    tasks,
    mapping,
    query,
    days,
    budget=None
):

    candidates = []
    rates = {}

    for x in listings:

        if (
            not x.is_active
            or not x.can_book
            or x.available_stock < 1
        ):
            continue

        try:
            rate = Decimal(str(x.daily_rate))

        except (
            InvalidOperation, TypeError, ValueError
        ):
            continue

        if rate.is_finite() and rate > 0:
            candidates.append(x)
            rates[x.id] = rate

    scores = relevance_scores(query, candidates)

    options = []
    missing = []

    for task in tasks:

        names = {
            name.casefold()
            for name in mapping[task]
        }

        matched = [
            x for x in candidates
            if x.name.casefold() in names
        ]

        matched.sort(
            key=lambda x: (
                rates[x.id],
                -scores[x.id],
                x.id
            )
        )

        options.append(matched[:12])

        if not matched:
            missing.append(task)

    if missing:
        return {
            "missing": missing,
            "selection": [],
            "cheapest": None
        }

    cheapest = None
    best = None
    best_key = None

    for bundle in product(*options):

        ids = [x.id for x in bundle]

        if len(set(ids)) != len(ids):
            continue

        total = sum(
            (rates[x.id] * days for x in bundle),
            Decimal("0")
        )

        if cheapest is None or total < cheapest:
            cheapest = total

        if budget is not None and total > budget:
            continue

        key = (
            total,
            -sum(scores[x.id] for x in bundle),
            tuple(ids)
        )

        if best_key is None or key < best_key:
            best_key = key
            best = bundle

    return {
        "missing": [],
        "selection": list(zip(tasks, best)) if best else [],
        "cheapest": cheapest,
        "total": best_key[0] if best_key else None
    }

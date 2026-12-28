
import json
import math
from datetime import datetime, timezone
from urllib.parse import urlencode
from urllib.request import Request, urlopen

from fastapi import HTTPException


GEOCODING_URL = "https://geocoding-api.open-meteo.com/v1/search"
FORECAST_URL = "https://api.open-meteo.com/v1/forecast"

DAILY_FIELDS = (
    "temperature_2m_max",
    "temperature_2m_min",
    "precipitation_probability_max",
    "precipitation_sum",
    "wind_gusts_10m_max",
    "weather_code",
)


def fetch_weather_json(url, parameters):

    request = Request(
        url + "?" + urlencode(parameters),
        headers={
            "Accept": "application/json",
            "User-Agent": "MECHVO-Academic-Project/1.0",
        },
    )

    try:
        with urlopen(request, timeout=12) as response:

            raw = response.read(262145)

            if len(raw) > 262144:
                raise ValueError("Response too large")

            payload = json.loads(raw)

        if not isinstance(payload, dict) or payload.get("error"):
            raise ValueError("Invalid provider response")

        return payload

    except (OSError, ValueError, TypeError):
        raise HTTPException(
            status_code=503,
            detail="Weather service is temporarily unavailable. Please try again.",
        ) from None


def find_locations(city):

    city = city.strip()

    if not 2 <= len(city) <= 100:
        raise HTTPException(
            status_code=422,
            detail="Enter a city name between 2 and 100 characters.",
        )

    payload = fetch_weather_json(
        GEOCODING_URL,
        {
            "name": city,
            "count": 5,
            "language": "en",
            "format": "json",
        },
    )

    locations = []

    for item in payload.get("results") or []:

        try:
            lat = float(item["latitude"])
            lon = float(item["longitude"])

            if not (
                -90 <= lat <= 90 and
                -180 <= lon <= 180
            ):
                continue

            label = ", ".join(
                dict.fromkeys(
                    str(item[key])
                    for key in ("name", "admin1", "country")
                    if item.get(key)
                )
            )

            locations.append({
                "label": label,
                "latitude": lat,
                "longitude": lon,
            })

        except (KeyError, ValueError, TypeError):
            continue

    return {"locations": locations[:5]}


def get_forecast(latitude, longitude):

    if not (
        math.isfinite(latitude) and
        math.isfinite(longitude) and
        -90 <= latitude <= 90 and
        -180 <= longitude <= 180
    ):
        raise HTTPException(
            status_code=422,
            detail="Invalid location coordinates.",
        )

    payload = fetch_weather_json(
        FORECAST_URL,
        {
            "latitude": latitude,
            "longitude": longitude,
            "daily": ",".join(DAILY_FIELDS),
            "timezone": "auto",
            "forecast_days": 7,
            "temperature_unit": "celsius",
            "wind_speed_unit": "kmh",
            "precipitation_unit": "mm",
        },
    )

    daily = payload.get("daily")

    if not isinstance(daily, dict):
        raise HTTPException(
            status_code=502,
            detail="The weather provider returned incomplete forecasts.",
        )

    dates = daily.get("time")

    if not isinstance(dates, list) or not dates:
        raise HTTPException(
            status_code=502,
            detail="No forecast dates were returned.",
        )

    result = []

    for i, day in enumerate(dates[:7]):

        item = {"date": str(day)}

        for field in DAILY_FIELDS:

            values = daily.get(field)

            value = (
                values[i]
                if isinstance(values, list) and i < len(values)
                else None
            )

            if not isinstance(value, (int, float)):
                value = None
            elif not math.isfinite(value):
                value = None

            item[field] = value

        result.append(item)

    return {
        "source": "Open-Meteo",
        "timezone": payload.get("timezone"),
        "retrieved_at": datetime.now(timezone.utc).isoformat(),
        "forecast": result,
    }

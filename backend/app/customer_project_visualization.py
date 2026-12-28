
import json
import os
from collections import defaultdict
from datetime import datetime, timezone
from threading import Lock
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field, ValidationError

from app.auth import get_current_user
from app.models import User
from app.customer_assistant import (
    CustomerAssistantImage,
    _enforce_assistant_rate_limit,
)


router = APIRouter(
    prefix="/customer-assistant/visualize",
    tags=["Customer Project Visualization"],
)

MODEL = "gemini-3.1-flash-lite-image"

ENDPOINT = (
    "https://generativelanguage.googleapis.com/v1beta/interactions"
)

usage_lock = Lock()
usage_day = None
usage_total = 0
usage_customer = defaultdict(int)


class VisualizationRequest(BaseModel):

    model_config = ConfigDict(extra="forbid")

    image: CustomerAssistantImage

    description: str = Field(
        min_length=5,
        max_length=500,
    )

    consent: bool = False


def provider_enabled():

    return (
        os.getenv(
            "MECHVO_IMAGE_GENERATION_ENABLED",
            "false",
        ).strip().lower() == "true"
        and bool(os.getenv("GEMINI_API_KEY", "").strip())
    )


def reserve_generation(customer_id):

    global usage_total, usage_day

    today = datetime.now(timezone.utc).date()

    with usage_lock:

        if usage_day != today:
            usage_day = today
            usage_total = 0
            usage_customer.clear()

        if usage_customer[customer_id] >= 2:
            raise HTTPException(
                429,
                "Daily visualization limit reached.",
            )

        if usage_total >= 5:
            raise HTTPException(
                429,
                "Daily MECHVO visualization quota reached.",
            )

        usage_customer[customer_id] += 1
        usage_total += 1


def build_payload(data):

    prompt = (
        "Create ONE photorealistic concept illustration of the "
        "uploaded property or outdoor worksite after the following "
        "requested improvements. Preserve the camera viewpoint, "
        "surrounding buildings, plot boundaries and recognizable "
        "features as much as possible. Only show conceptual visual "
        "changes, not engineering plans. Do not add people, "
        "certification marks or claims of completed work. "
        "Do not create evidence of repairs or equipment damage. "
        "Requested concept: " + data.description.strip()
    )

    return {
        "model": MODEL,
        "store": False,
        "input": [
            {
                "type": "image",
                "mime_type": data.image.mime_type,
                "data": data.image.data,
            },
            {
                "type": "text",
                "text": prompt,
            },
        ],
        "response_format": {
            "type": "image",
            "image_size": "1K",
        },
    }


def extract_generated_image(payload):

    if not isinstance(payload, dict):
        raise HTTPException(502, "Invalid image provider response.")

    for step in payload.get("steps") or []:

        if not isinstance(step, dict):
            continue

        if step.get("type") != "model_output":
            continue

        for part in step.get("content") or []:

            if not isinstance(part, dict):
                continue

            if part.get("type") != "image":
                continue

            if part.get("thought"):
                continue

            try:
                image = CustomerAssistantImage(
                    mime_type=part.get("mime_type"),
                    data=part.get("data"),
                )
            except ValidationError:
                continue

            return image.model_dump()

    raise HTTPException(
        502,
        "The provider did not return a supported generated image. "
        "No artificial preview has been substituted.",
    )


def request_generated_image(data):

    key = os.getenv("GEMINI_API_KEY", "").strip()

    request = Request(
        ENDPOINT,
        data=json.dumps(build_payload(data)).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "x-goog-api-key": key,
            "Api-Revision": "2026-05-20",
        },
        method="POST",
    )

    try:
        with urlopen(request, timeout=120) as response:

            raw = response.read(12000001)

            if len(raw) > 12000000:
                raise ValueError("Image response too large.")

            payload = json.loads(raw)

    except HTTPError as exc:

        if exc.code in (401, 403, 404, 429):
            raise HTTPException(
                503,
                "Image model access or quota is unavailable. "
                "Check Gemini project permissions and billing.",
            ) from None

        raise HTTPException(
            502,
            "The image provider could not complete this request.",
        ) from None

    except (URLError, OSError, ValueError):
        raise HTTPException(
            503,
            "Image generation was unavailable or timed out.",
        ) from None

    return extract_generated_image(payload)


def require_customer(
    current_user: User = Depends(get_current_user),
):
    if current_user.role != "customer":
        raise HTTPException(403, "Customer access only.")

    return current_user


@router.get("/status")
def visualization_status(
    current_user: User = Depends(require_customer),
):
    return {
        "configured": provider_enabled(),
        "model": MODEL,
        "paid_provider": True,
        "live_access_verified": False,
    }


@router.post("")
def create_visualization(
    data: VisualizationRequest,
    current_user: User = Depends(require_customer),
):

    if not data.consent:
        raise HTTPException(
            422,
            "Image processing consent is required.",
        )

    if not provider_enabled():
        raise HTTPException(
            503,
            "Image generation is disabled. "
            "Paid image model access must be configured.",
        )

    if not data.description.strip():
        raise HTTPException(
            422,
            "Describe your planned improvements.",
        )

    _enforce_assistant_rate_limit(current_user.id)
    reserve_generation(current_user.id)

    image = request_generated_image(data)

    return {
        "image": image,
        "model": MODEL,
        "ai_generated": True,
        "disclaimer": (
            "Concept illustration only. "
            "Not an actual photograph of completed work, "
            "engineering design or guaranteed outcome."
        ),
    }

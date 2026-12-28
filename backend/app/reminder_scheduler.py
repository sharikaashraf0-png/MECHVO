"""Hourly in-process scheduler for persistent smart rental reminders."""

import logging
import os
import threading
from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

from app.database import SessionLocal
from app.rental_reminders import generate_smart_rental_reminders

logger = logging.getLogger(__name__)
REMINDER_INTERVAL = timedelta(hours=1)


def _configured_timezone() -> ZoneInfo:
    name = os.getenv("APP_TIMEZONE", "Asia/Kolkata").strip() or "Asia/Kolkata"
    return ZoneInfo(name)


class SmartRentalReminderScheduler:
    """Run a catch-up scan at startup, followed by hourly local-time scans."""

    def __init__(self) -> None:
        self._stop_event = threading.Event()
        self._thread: threading.Thread | None = None

    def start(self) -> None:
        if self._thread is not None and self._thread.is_alive():
            return
        if SessionLocal is None:
            logger.warning("Smart rental reminders are disabled because the database is not configured.")
            return
        self._stop_event.clear()
        self._thread = threading.Thread(
            target=self._run,
            name="mechvo-rental-reminders",
            daemon=True,
        )
        self._thread.start()

    def stop(self) -> None:
        self._stop_event.set()
        if self._thread is not None:
            self._thread.join(timeout=5)
            self._thread = None

    def _run_job(self, timezone: ZoneInfo) -> None:
        if SessionLocal is None:
            return
        db = SessionLocal()
        try:
            created = generate_smart_rental_reminders(
                db,
                datetime.now(timezone).date(),
                timezone,
            )
            if created:
                logger.info("Created %s smart rental reminder(s).", created)
        except Exception:
            db.rollback()
            logger.exception("Smart rental reminder scan failed; it will retry at the next scheduled scan.")
        finally:
            db.close()

    def _next_run(self, now: datetime) -> datetime:
        return now + REMINDER_INTERVAL

    def _run(self) -> None:
        timezone = _configured_timezone()
        self._run_job(timezone)
        while not self._stop_event.is_set():
            now = datetime.now(timezone)
            next_run = self._next_run(now)
            wait_seconds = max(1, (next_run - now).total_seconds())
            if self._stop_event.wait(wait_seconds):
                return
            self._run_job(timezone)


smart_rental_reminder_scheduler = SmartRentalReminderScheduler()

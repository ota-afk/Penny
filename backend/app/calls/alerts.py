"""Alert calls to the caretaker's phone (Coder A, 1:00 block): missed dose, scam, "I need help".

app.events.record_alert() runs raise_alert() in a worker thread, so the blocking Twilio call is fine.
"""
import logging
import os
import time
from datetime import datetime
from xml.sax.saxutils import escape

from twilio.rest import Client

from app.data import store

log = logging.getLogger(__name__)
_KEYS = ("TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_PHONE_NUMBER")
_last_rung: dict[str, float] = {}  # message -> when we last rang for it


def on_shift_phone() -> str:
    """Tier 2 item 7: the phone of the caretaker on shift now (Rosa 16:00-22:00), else Lena's.

    A shift caretaker's number is <ID>_PHONE (ROSA_PHONE); unset falls back to CARETAKER_PHONE (Lena).
    """
    now = datetime.now(store.tz()).strftime("%H:%M")
    for p in store.STATE.get("people", []):
        shift = p.get("shift")
        if p["role"] == "caretaker" and shift and shift["start"] <= now < shift["end"]:
            if phone := os.getenv(f"{p['id'].upper()}_PHONE", ""):
                return phone
    return os.getenv("CARETAKER_PHONE", "")


def raise_alert(alert: dict) -> None:
    """Ring the on-shift caretaker and read the alert twice. Without Twilio keys the dashboard alert is all."""
    env = {k: os.getenv(k, "") for k in _KEYS} | {"CARETAKER_PHONE": on_shift_phone()}
    if not all(env.values()):
        log.warning("No phone alert: Twilio keys or CARETAKER_PHONE are not set.")
        return
    message = alert["message"]
    # The help button is public: don't ring again for the same message within 30 seconds.
    if time.monotonic() - _last_rung.get(message, -30.0) < 30:
        return
    _last_rung[message] = time.monotonic()
    say = f"<Say>{escape('Penny alert. ' + message)}</Say>"  # escape: <Say> text is XML
    Client(env["TWILIO_ACCOUNT_SID"], env["TWILIO_AUTH_TOKEN"]).calls.create(
        to=env["CARETAKER_PHONE"], from_=env["TWILIO_PHONE_NUMBER"],
        twiml=f'<Response>{say}<Pause length="1"/>{say}</Response>')

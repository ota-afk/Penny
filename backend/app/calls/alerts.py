"""Alert calls to the caretaker's phone (Coder A, 1:00 block): missed dose, scam, "I need help".

app.events.record_alert() runs raise_alert() in a worker thread, so the blocking Twilio call is fine.
"""
import logging
import os
import time
from xml.sax.saxutils import escape

from twilio.rest import Client

log = logging.getLogger(__name__)
_KEYS = ("TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_PHONE_NUMBER", "CARETAKER_PHONE")
_last_rung: dict[str, float] = {}  # message -> when we last rang for it


def raise_alert(alert: dict) -> None:
    """Ring the caretaker and read the alert twice. Without Twilio keys the dashboard alert is all."""
    env = {k: os.getenv(k, "") for k in _KEYS}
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

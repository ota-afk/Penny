"""Calls, phone line, screener and alerts (Coder A, Tier 1). Stubs until Saturday's accounts exist.

Paths are in docs/contracts.md §1; /twilio/screen is PROPOSED (the no-PIN route to the screener).
Every /twilio/* webhook must call _check_twilio() first, so only Twilio can drive our call flow.
"""
import os
from datetime import datetime
from hmac import compare_digest
from typing import Literal
from xml.sax.saxutils import escape

from fastapi import APIRouter, Header, HTTPException, Request, Response
from pydantic import BaseModel
from twilio.jwt.access_token import AccessToken
from twilio.jwt.access_token.grants import VoiceGrant
from twilio.request_validator import RequestValidator

from app.data import store
from app.events import broadcast, queue_databricks, record_alert

router = APIRouter()

# The four values a browser Device token needs; any one empty -> 503 and the screens simulate calls.
_TOKEN_KEYS = ("TWILIO_ACCOUNT_SID", "TWILIO_API_KEY", "TWILIO_API_SECRET", "TWILIO_TWIML_APP_SID")


def _twiml(body: str) -> Response:
    return Response(f'<?xml version="1.0" encoding="UTF-8"?><Response>{body}</Response>',
                    media_type="application/xml")


async def _check_twilio(request: Request) -> dict:
    """Reject anything not signed by Twilio. Returns the posted form fields."""
    # Read fresh each call so tests can monkeypatch them.
    public_url = os.getenv("PUBLIC_URL", "").rstrip("/")
    auth_token = os.getenv("TWILIO_AUTH_TOKEN", "")
    if not public_url or not auth_token:
        raise HTTPException(503, "PUBLIC_URL and TWILIO_AUTH_TOKEN must be set for Twilio webhooks")
    form = dict(await request.form())  # Twilio posts form fields, not JSON
    # Behind Render the app sees an internal http:// host, so sign-check against the public URL.
    url = public_url + request.url.path + (f"?{request.url.query}" if request.url.query else "")
    sig = request.headers.get("X-Twilio-Signature", "")
    if not RequestValidator(auth_token).validate(url, form, sig):
        raise HTTPException(403, "bad Twilio signature")
    return form


@router.get("/api/twilio/token")
def twilio_token(x_penny_token: str = Header("")):
    """Access token for the browser Device. The tablet's link token 'tablet' becomes 'grandpa'."""
    # shortcut: link token = seed ID (PROPOSED in contracts §1), confirm at 9:45 or swap for real tokens.
    identity = "grandpa" if x_penny_token == "tablet" else x_penny_token
    # 'grandpa' itself is not a link token: only the tablet may ring as Grandpa.
    if x_penny_token == "grandpa" or not store.person(identity):
        raise HTTPException(401, "unknown link token")
    keys = {k: os.getenv(k, "") for k in _TOKEN_KEYS}
    if not all(keys.values()):
        raise HTTPException(503, "Twilio keys not set; calls are simulated")
    token = AccessToken(keys["TWILIO_ACCOUNT_SID"], keys["TWILIO_API_KEY"], keys["TWILIO_API_SECRET"],
                        identity=identity, ttl=3600)
    token.add_grant(VoiceGrant(outgoing_application_sid=keys["TWILIO_TWIML_APP_SID"], incoming_allow=True))
    return {"token": token.to_jwt(), "identity": identity}


@router.post("/twilio/voice")
async def twilio_voice(request: Request):
    """TwiML App webhook: a browser's device.connect({params: {To}}) rings that seed ID's browser."""
    form = await _check_twilio(request)
    to = form.get("To") or "grandpa"
    # Only seed IDs, so nothing the caller sends ends up raw inside the TwiML.
    if not store.person(to):
        raise HTTPException(400, f"unknown identity {to!r}")
    caller = form.get("From", "").removeprefix("client:")
    # The call counts for the family member, whichever side dialled.
    person_id = caller if caller != "grandpa" and store.person(caller) else to
    return _twiml(_dial_client(to, person_id))


def _dial_client(to: str, person_id: str, caller_id: str = "") -> str:
    # answerOnBridge: the caller keeps ringing until the tablet answers, so "accepted" means really talking.
    # action: Twilio reports how the call went, which resets that person's clock.
    extra = f' callerId="client:{caller_id}"' if caller_id else ""
    return (f'<Dial answerOnBridge="true" action="/twilio/status?person={person_id}"{extra}>'
            f"<Client>{to}</Client></Dial>")


@router.post("/twilio/status")
async def twilio_status(request: Request, person: str = ""):
    """<Dial action>: log a call that really happened and reset that person's clock."""
    form = await _check_twilio(request)
    call_id = form.get("CallSid", "")
    if form.get("DialCallStatus") == "completed":
        # record_call ignores the patient and repeats of the same CallSid.
        store.record_call({"id": call_id, "person_id": person,
                           "at": datetime.now(store.tz()), "channel": "app"})
    else:  # busy / no-answer: nobody talked, so the clock stays
        broadcast("call_ended", {"call_id": call_id, "person_id": person, "talked": False})
    return _twiml("<Hangup/>")


@router.post("/twilio/incoming")
async def twilio_incoming(request: Request):
    """Grandpa's phone number: ask for a family PIN. No digits -> the screener."""
    await _check_twilio(request)
    return _twiml("<Say>You've reached Grandpa's line.</Say>"
                  '<Gather numDigits="4" action="/twilio/pin" timeout="6">'
                  "<Say>If you are family, enter your PIN.</Say></Gather>"
                  "<Redirect>/twilio/screen</Redirect>")


@router.post("/twilio/pin")
async def twilio_pin(request: Request):
    """Right PIN rings the tablet as that person; anything else goes to the screener."""
    form = await _check_twilio(request)
    digits = form.get("Digits", "")
    # Caller ID can be faked, so only the PIN says who this is. One try, then the screener.
    who = next((p for p in store.STATE["people"] if digits and p.get("pin") == digits), None)
    if not who:
        return _twiml("<Redirect>/twilio/screen</Redirect>")
    return _twiml(_dial_client("grandpa", who["id"], caller_id=who["id"]))


@router.post("/twilio/screen")
async def twilio_screen(request: Request):
    """No PIN: the screener answers. It never connects the caller to Grandpa."""
    await _check_twilio(request)
    agent = os.getenv("ELEVENLABS_AGENT_NUMBER", "")
    if agent:
        return _twiml(f"<Dial>{escape(agent)}</Dial>")
    # shortcut: no ElevenLabs agent yet, so say the line, alert the caretaker and hang up.
    record_alert({"type": "scam", "message": "A caller without a PIN was blocked on Grandpa's line."})
    return _twiml("<Say>You've reached Grandpa's line. This call is answered by an automated assistant. "
                  "I can't connect you. Please contact his family.</Say><Hangup/>")


class FlagIn(BaseModel):
    category: Literal["scam", "care team", "other"]
    caller: str = ""
    summary: str


@router.post("/api/screener/flag")
async def screener_flag(body: FlagIn, x_penny_secret: str = Header("")):
    """The ElevenLabs agent's `flag` tool: save the screened call and alert on scam or care team."""
    secret = os.getenv("SCREENER_SECRET", "")
    if not secret:
        raise HTTPException(503, "SCREENER_SECRET is not set")
    if not compare_digest(x_penny_secret.encode(), secret.encode()):
        raise HTTPException(401, "bad screener secret")
    row = {**body.model_dump(), "at": datetime.now(store.tz()).isoformat()}
    store.STATE.setdefault("screened_calls", []).append(row)
    queue_databricks("screened_call", row)
    if body.category != "other":
        kind = "scam" if body.category == "scam" else "care_team"
        record_alert({"type": kind, "message": body.summary[:300]})
    return {"ok": True}


@router.post("/api/alerts/help")
async def alert_help(x_penny_token: str = Header("")):
    """The tablet's "I need help" button."""
    if x_penny_token != "tablet":
        raise HTTPException(401, "only the tablet can ask for help")
    record_alert({"type": "help", "message": "Grandpa pressed I need help."})
    return {"ok": True}

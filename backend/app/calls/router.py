"""Calls, phone line, screener and alerts (Coder A, Tier 1). Stubs until Saturday's accounts exist.

Every path here is in docs/contracts.md §1. 501 = not built yet; the frontend mock covers it meanwhile.
Every /twilio/* webhook must call _check_twilio() first, so only Twilio can drive our call flow.
"""
import os

from fastapi import APIRouter, Header, HTTPException, Request, Response
from twilio.jwt.access_token import AccessToken
from twilio.jwt.access_token.grants import VoiceGrant
from twilio.request_validator import RequestValidator

from app.data import store

router = APIRouter()

# The four values a browser Device token needs; any one empty -> 503 and the screens simulate calls.
_TOKEN_KEYS = ("TWILIO_ACCOUNT_SID", "TWILIO_API_KEY", "TWILIO_API_SECRET", "TWILIO_TWIML_APP_SID")


def _todo(what: str):
    raise HTTPException(501, f"Not built yet: {what} (Coder A, see docs/calls.md)")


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
    # shortcut: no action="/twilio/status" until that endpoint is built (11:00 block); a 501 there
    # would make Twilio read "application error" to the caller when the call ends.
    # answerOnBridge: the caller keeps ringing until the tablet answers, so "accepted" means really talking.
    return _twiml(f'<Dial answerOnBridge="true"><Client>{to}</Client></Dial>')


@router.post("/twilio/status")
def twilio_status():
    _todo("call status callback that resets the person's clock, 11:00-12:30")


@router.post("/twilio/incoming")
def twilio_incoming():
    _todo("Grandpa's number with the <Gather> PIN gate, 11:00-12:30 (PROPOSED path)")


@router.post("/twilio/pin")
def twilio_pin():
    _todo("PIN check, 11:00-12:30 (PROPOSED path)")


@router.post("/api/screener/flag")
def screener_flag():
    _todo("ElevenLabs flag tool -> screened_calls, 1:00-2:30 (PROPOSED path)")


@router.post("/api/alerts/help")
def alert_help():
    _todo("\"I need help\" alert call to the caretaker, 1:00-2:30 (PROPOSED path)")

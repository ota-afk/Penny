"""Calls, phone line, screener and alerts (Coder A, Tier 1). Stubs until Saturday's accounts exist.

Every path here is in docs/contracts.md §1. 501 = not built yet; the frontend mock covers it meanwhile.
TODO Saturday: validate Twilio's request signature on every /twilio/* webhook (docs/ref/twilio-server.md).
"""
from fastapi import APIRouter, HTTPException

router = APIRouter()


def _todo(what: str):
    raise HTTPException(501, f"Not built yet: {what} (Coder A, see docs/calls.md)")


@router.get("/api/twilio/token")
def twilio_token():
    _todo("Twilio access token, 9:45-11:00")


@router.post("/twilio/voice")
def twilio_voice():
    _todo("TwiML App voice webhook, 9:45-11:00")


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

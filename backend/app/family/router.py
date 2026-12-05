"""Family phone endpoints (Coder A, Tier 1). Seed data or 501 until the real versions exist.

Rule for this folder: never return strength, half-life, priority, face card data or meds.
"""
from fastapi import APIRouter, HTTPException
from pydantic import BaseModel

from app.data import store

router = APIRouter()


def _todo(what: str):
    raise HTTPException(501, f"Not built yet: {what} (Coder A, see docs/family.md)")


class PinIn(BaseModel):
    token: str
    pin: str


@router.post("/api/auth/pin")
def check_pin(body: PinIn):
    """PROPOSED: the personal link token is the seed ID. Wrong PIN -> 401."""
    p = store.person(body.token)
    if not p or p.get("pin") != body.pin:
        raise HTTPException(401, "That PIN doesn't match this link.")
    return {"id": p["id"], "role": p["role"], "name": p["name"]}


@router.get("/api/family/circle")
def family_circle():
    """Words only: label and last call, never numbers (docs/family.md)."""
    by_id = {r["id"]: r for r in store.scores()}
    people = []
    for p in store.STATE.get("people", []):
        if p["role"] == "patient":
            continue
        s = by_id[p["id"]]
        people.append({"id": p["id"], "name": p["name"], "photo_url": None, "relation": p["relation"],
                       "status_label": s["label"], "last_call_days": int(s["days_since_call"]),
                       "called_this_week": s["days_since_call"] < 7})
    return {"people": people}


@router.get("/api/family/nudge")
def family_nudge():
    _todo("nudge banner data, 11:00-12:30 (PROPOSED path)")


@router.post("/api/greeting")
def greeting():
    _todo("5-second greeting upload, 11:00-12:30")


@router.post("/api/recap")
def recap():
    _todo("10-second recap -> ElevenLabs STT -> Claude, 1:00-2:30 (PROPOSED path)")


@router.post("/api/family/visit")
def visit():
    _todo("\"I visited\" button, Tier 2 item 4 (PROPOSED path)")

"""Family phone endpoints (Coder A, Tier 1). Seed data or 501 until the real versions exist.

Rule for this folder: never return strength, half-life, priority, face card data or meds.
"""
import time
from datetime import datetime
from pathlib import Path

from fastapi import APIRouter, File, Form, Header, HTTPException, UploadFile
from pydantic import BaseModel

from app import services
from app.data import store
from app.events import broadcast, queue_databricks

UPLOADS = Path(__file__).resolve().parents[2] / "uploads"  # git-ignored
MAX_AUDIO = 2_000_000  # bytes; 10 seconds of phone audio is far smaller
EXTENSIONS = {"audio/webm": "webm", "audio/mp4": "m4a", "audio/ogg": "ogg"}  # iPhone sends mp4

router = APIRouter()


def _caller(token: str) -> dict:
    # shortcut: link token = seed ID, no PIN session (PROPOSED auth, contracts §1); add one before real use.
    p = store.person(token)
    if not p or p["role"] == "patient":
        raise HTTPException(401, "unknown link token")
    return p


async def _read_audio(audio: UploadFile) -> tuple[bytes, str]:
    """The audio bytes and file extension. Rejects non-audio and oversized uploads."""
    ext = EXTENSIONS.get((audio.content_type or "").split(";")[0])
    if not ext:
        raise HTTPException(415, "Send a webm, mp4 or ogg recording.")
    data = await audio.read(MAX_AUDIO + 1)
    if not data or len(data) > MAX_AUDIO:
        raise HTTPException(413, "That recording is empty or too long.")
    return data, ext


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
def family_circle(x_penny_token: str = Header("")):
    """Words only: label and last call, never numbers (docs/family.md). me = the caller's own row."""
    by_id = {r["id"]: r for r in store.scores()}
    people = []
    for p in store.STATE.get("people", []):
        if p["role"] == "patient":
            continue
        s = by_id[p["id"]]
        people.append({"id": p["id"], "name": p["name"], "photo_url": None, "relation": p["relation"],
                       "status_label": s["label"], "last_call_days": int(s["days_since_call"]),
                       "called_this_week": s["days_since_call"] < 7})
    # None = the token isn't a circle member (e.g. no token), so there is no "Your card".
    return {"people": people, "me": next((p for p in people if p["id"] == x_penny_token), None)}


@router.get("/api/family/nudge")
def family_nudge(x_penny_token: str = Header("")):
    """The latest caller brief for everyone; window only while this person has an open nudge.

    Maya's priority stays under the 0.5 nudge line, so she sees the brief without a nudge banner.
    None = no brief at all yet.
    """
    pid = _caller(x_penny_token)["id"]
    nudge = store.STATE.get("nudges", {}).get(pid)
    if nudge and nudge["status"] == "pending" and nudge["window_end"] > datetime.now(store.tz()):
        return {"window": nudge["window"], "brief": nudge["brief"]}
    brief = store.STATE.get("next_brief", {}).get("text")
    return {"window": None, "brief": brief} if brief else None


@router.post("/api/greeting")
async def greeting(audio: UploadFile = File(...), x_penny_token: str = Header("")):
    """Save the 5-second hello the tablet plays before this person's call."""
    person = _caller(x_penny_token)
    data, ext = await _read_audio(audio)
    folder = UPLOADS / "greetings"
    folder.mkdir(parents=True, exist_ok=True)
    # The ID comes from our seed, never from the upload, so the path can't be steered.
    name = f"{person['id']}-{int(time.time())}.{ext}"
    (folder / name).write_bytes(data)
    person["greeting_url"] = f"/uploads/greetings/{name}"
    return {"greeting_url": person["greeting_url"]}


@router.post("/api/recap")
async def recap(audio: UploadFile | None = File(None), text: str = Form(""), call_id: str = Form(""),
                submission_id: str = Form("", max_length=80), x_penny_token: str = Header("")):
    """Audio or typed recap -> topic and next brief. The words themselves are never stored."""
    pid = _caller(x_penny_token)["id"]
    receipts = store.STATE.setdefault("recap_receipts", {})
    key = (pid, submission_id)
    if submission_id and key in receipts:
        return receipts[key]
    words = text.strip()[:1000]
    if not words and audio:
        data, ext = await _read_audio(audio)
        words = await services.transcribe(data, f"recap.{ext}") or ""
    if not words:
        raise HTTPException(422, "Couldn't hear that. Type your recap instead.")
    result = await services.read_recap(words)
    # A second request can finish transcription while the first one is awaiting the provider.
    if submission_id and key in receipts:
        return receipts[key]
    if receipts is not store.STATE.get("recap_receipts"):
        raise HTTPException(409, "The demo was reset during this recap.")
    topic = result["topic"]
    store.STATE["topics"].insert(0, {"person_id": pid, "topic": topic, "at": datetime.now(store.tz())})
    store.STATE["next_brief"] = {**store.STATE.get("next_brief", {}), "text": result["next_brief"]}
    store.STATE["mood"] = result["mood"]  # caretaker dashboard only; None = this recap gave no mood
    # Put the topic on this person's latest call so the tablet's notepad shows it.
    for calls in (store.STATE["calls"], store.STATE["calls_today"]):
        mine = [c for c in calls if c["person_id"] == pid and (not call_id or c.get("id") == call_id)]
        if mine:
            mine[-1]["topic"] = topic
    latest_call = next((c for c in reversed(store.STATE["calls"]) if c["person_id"] == pid
                        and (not call_id or c.get("id") == call_id)), {})
    queue_databricks("recap", {"person_id": pid, "call_id": latest_call.get("id"),
                               "at": datetime.now(store.tz()).isoformat(), **result})
    broadcast("recap_done", {"person_id": pid, "topic": topic})
    broadcast("score_updated")
    reply = {"topic": topic, "next_brief": result["next_brief"]}  # mood stays caretaker-only
    if submission_id:
        receipts[key] = reply
    return reply


@router.post("/api/family/visit")
def visit(x_penny_token: str = Header("")):
    """Tier 2 item 4: a visit resets last call and last exposure like a call (docs/family.md)."""
    pid = _caller(x_penny_token)["id"]
    # time_ns: a fresh ID per tap, since record_call ignores repeats of the same ID.
    store.record_call({"id": f"visit-{pid}-{time.time_ns()}", "person_id": pid,
                       "at": datetime.now(store.tz()), "channel": "visit"})
    return {"ok": True}

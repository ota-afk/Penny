"""Caretaker-only dashboard, schedule, contacts, and medication views."""
import json
import logging
from datetime import date, datetime
from typing import Annotated, Literal
from urllib.parse import urlencode
from urllib.request import urlopen
from uuid import uuid4

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, UploadFile
from pydantic import BaseModel, ConfigDict, Field, field_validator

from app import events
from app.family.router import UPLOADS, _read_audio

from app.caretaker.auth import SESSION_COOKIE, SignIn, require_caretaker, sign_in
from app.data import store

log = logging.getLogger(__name__)
router = APIRouter()
private = APIRouter(dependencies=[Depends(require_caretaker)])


@router.post("/api/caretaker/session")
def login(body: SignIn, request: Request, response: Response):
    response.set_cookie(SESSION_COOKIE, sign_in(body), httponly=True,
                        secure=request.url.scheme == "https", samesite="strict")
    return {"ok": True}


@private.get("/api/caretaker/today")
def caretaker_today():
    now = datetime.now(store.tz())
    return {"scores": store.scores(now), "calls": [
        {"person_id": c["person_id"], "name": store.person(c["person_id"])["name"], "at": c["at"]}
        for c in store.STATE["calls_today"] if c["at"] <= now
    ], "screened_calls": store.STATE["screened_calls"], "alerts": store.STATE["alerts"],
        "facecards": [c for c in store.STATE["facecards"] if c["at"].date() == now.date()],
        "doses": [d for d in store.STATE["dose_reports"].values() if d["date"] == now.date().isoformat()],
        "topics": store.STATE["topics"][:6],
        # Tier 2 item 4: streak and skip are caretaker only, never in /api/family/* or /api/tablet/*.
        "nudges": [{"person_id": pid, "status": n["status"], "window": n["window"],
                    "ignored_in_a_row": store.ignored_in_a_row(pid),
                    "skipped_until": until.isoformat() if (until := store.STATE["skipped_until"].get(pid)) and until > now
                    else None}
                   for pid, n in store.STATE.get("nudges", {}).items()],
        "mood": store.STATE.get("mood")}


@private.get("/api/caretaker/history")
def caretaker_history(days: int = Query(14, ge=1, le=60)):
    return store.history(days)


@private.get("/api/schedule")
def schedule():
    return {"items": store.schedule_items()}


class ScheduleIn(BaseModel):
    time: str = Field(pattern=r"^(?:[01]\d|2[0-3]):[0-5]\d$")
    label: str = Field(min_length=1, max_length=120)
    type: Literal["meal", "med", "walk", "appointment", "rest", "quiet", "facecards"]
    reminder_audio_url: str | None = None
    med_id: str | None = None


@private.post("/api/schedule")
async def schedule_add(body: ScheduleIn):
    if body.type == "med" and not any(m["id"] == body.med_id for m in store.STATE["meds"]):
        raise HTTPException(422, "Choose an existing medication for the reminder.")
    item_id = store.STATE["next_schedule_id"]
    store.STATE["next_schedule_id"] += 1
    store.STATE["schedule"].append({"id": item_id, **body.model_dump()})
    return {"items": store.schedule_items()}


def schedule_item(item_id: int, on: date | None = None) -> dict:
    item = next((row for row in store.schedule_items(on=on) if row["id"] == item_id), None)
    if item is None:
        raise HTTPException(404, "Schedule item not found.")
    return item


@private.post("/api/tablet/remind/{item_id}")
async def remind_now(item_id: int):
    item = schedule_item(item_id, on=datetime.now(store.tz()).date())
    if not any(token == "tablet" for token, _ in events.listeners.values()):
        raise HTTPException(409, "Open Penny on the tablet first.")
    events.announce_reminder(item)
    return {"ok": True}


@private.post("/api/schedule/{item_id}/recording")
async def record_reminder(item_id: int, audio: UploadFile):
    data, ext = await _read_audio(audio)
    item = schedule_item(item_id)
    folder = UPLOADS / "reminders"
    folder.mkdir(parents=True, exist_ok=True)
    name = f"{uuid4().hex}.{ext}"
    (folder / name).write_bytes(data)
    item["reminder_audio_url"] = f"/uploads/reminders/{name}"
    return {"ok": True}


@private.delete("/api/schedule/{item_id}")
async def schedule_remove(item_id: int):
    before = store.STATE["schedule"]
    after = [item for item in before if item["id"] != item_id]
    if len(after) == len(before):
        raise HTTPException(404, "Schedule item not found.")
    store.STATE["schedule"] = after
    return {"items": store.schedule_items()}


@private.get("/api/contacts")
def contacts():
    return {"people": [{k: p[k] for k in ("id", "name", "relation", "role")} | {"approved": True}
                       for p in store.STATE["people"] if p["role"] != "patient"]}


class PinUpdate(BaseModel):
    pin: str = Field(pattern=r"^\d{4}$")


@private.patch("/api/contacts/{person_id}")
async def set_pin(person_id: str, body: PinUpdate):
    p = store.person(person_id)
    if not p or p["role"] == "patient":
        raise HTTPException(404, "Contact not found.")
    # Grandpa's phone line knows a caller only by PIN, so two people can't share one.
    if any(other is not p and other.get("pin") == body.pin for other in store.STATE["people"]):
        raise HTTPException(409, "Someone else already has that PIN.")
    p["pin"] = body.pin
    return {"ok": True}


@private.get("/api/meds")
def meds():
    return store.STATE["meds"]


# Tier 2 item 6 (docs/caretaker.md). Fallback when RxNorm is down: names only, rxcui None (unknown).
FALLBACK_MEDS = [
    "Amlodipine", "Atorvastatin", "Donepezil", "Galantamine", "Lisinopril", "Losartan", "Levothyroxine",
    "Metformin", "Metoprolol", "Memantine", "Omeprazole", "Rivastigmine", "Sertraline", "Simvastatin",
    "Hydrochlorothiazide", "Furosemide", "Warfarin", "Aspirin", "Vitamin D", "Acetaminophen",
]
_rxnorm_cache: dict[str, list[dict]] = {}  # query -> RxNorm matches; only real answers are kept
TIME = r"^(?:[01]\d|2[0-3]):[0-5]\d$"


def _rxnorm(q: str) -> list[dict] | None:
    """Up to 10 {rxcui, name}. None = RxNorm couldn't be reached, so the caller uses the local list."""
    url = "https://rxnav.nlm.nih.gov/REST/drugs.json?" + urlencode({"name": q})
    try:
        with urlopen(url, timeout=3) as r:  # short: the caretaker is waiting on this
            groups = json.load(r).get("drugGroup", {}).get("conceptGroup") or []
    except (OSError, ValueError) as e:  # network error, timeout or bad JSON
        log.warning("RxNorm unavailable, using the local med list: %s", e)
        return None
    drugs = [c for g in groups for c in g.get("conceptProperties") or []]
    return [{"rxcui": c["rxcui"], "name": c["name"]} for c in drugs[:10]]


@private.get("/api/meds/search")
def meds_search(q: str = Query(min_length=3, max_length=60)):
    key = q.strip().lower()
    if key not in _rxnorm_cache:
        found = _rxnorm(key)
        if found is None:
            return [{"rxcui": None, "name": n} for n in FALLBACK_MEDS if key in n.lower()][:10]
        _rxnorm_cache[key] = found
    return _rxnorm_cache[key]


class Pharmacy(BaseModel):
    model_config = ConfigDict(extra="forbid")
    name: str = Field(min_length=1, max_length=80)
    phone: str = Field(min_length=3, max_length=30)


class MedChange(BaseModel):
    """What the caretaker may edit. extra=forbid: a typo like "dose" is an error, not ignored."""
    model_config = ConfigDict(extra="forbid")
    dose_text: str | None = Field(None, min_length=1, max_length=60)
    times: list[Annotated[str, Field(pattern=TIME)]] | None = Field(None, min_length=1, max_length=6)
    photo_url: str | None = None
    reminder_audio_url: str | None = None
    refill_days: int | None = Field(None, ge=0, le=365)
    pharmacy: Pharmacy | None = None

    @field_validator("dose_text", "times")
    @classmethod
    def keep_required_values(cls, value):
        if value is None:
            raise ValueError("Provide a value or leave the field out.")
        return value


class MedIn(MedChange):
    rxcui: str | None = None  # None = picked from the local fallback list
    rxnorm_name: str = Field(min_length=1, max_length=200)
    short_name: str = Field(min_length=1, max_length=60)
    dose_text: str = Field(min_length=1, max_length=60)
    times: list[Annotated[str, Field(pattern=TIME)]] = Field(min_length=1, max_length=6)
    start_date: date


def _med(med_id: str) -> dict:
    med = next((m for m in store.STATE["meds"] if m["id"] == med_id), None)
    if not med:
        raise HTTPException(404, "Medication not found.")
    return med


def _reschedule(med: dict) -> None:
    """One daily `med` schedule item per time; none once the med is stopped (the tablet stops reminding)."""
    previous = {item["time"]: item for item in store.STATE["schedule"] if item.get("med_id") == med["id"]}
    schedule = [item for item in store.STATE["schedule"] if item.get("med_id") != med["id"]]
    for time in dict.fromkeys(med["times"]) if med["active"] else ():
        item = previous.get(time)
        if item is None:
            item = {"id": store.STATE["next_schedule_id"], "time": time,
                    "label": med["short_name"], "type": "med", "med_id": med["id"]}
            store.STATE["next_schedule_id"] += 1
        schedule.append(item)
    store.STATE["schedule"] = schedule


@private.post("/api/meds")
async def med_add(body: MedIn):
    med = {**body.model_dump(mode="json"), "id": f"med-{uuid4().hex[:8]}", "active": True}
    store.STATE["meds"].append(med)
    _reschedule(med)
    return med


@private.patch("/api/meds/{med_id}")
async def med_edit(med_id: str, body: MedChange):
    med = _med(med_id)
    change = body.model_dump(mode="json", exclude_unset=True)
    med.update(change)
    if "times" in change:  # only then, so seeded labels like "Breakfast and vitamin" stay
        _reschedule(med)
    return med


@private.post("/api/meds/{med_id}/stop")
async def med_stop(med_id: str):
    """Inactive, future reminders removed; the med and its dose history stay."""
    med = _med(med_id)
    med["active"] = False
    _reschedule(med)
    return med


router.include_router(private)

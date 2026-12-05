"""Caretaker-only dashboard, schedule, contacts, and medication views."""
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, HTTPException, Request, Response
from pydantic import BaseModel, Field

from app.caretaker.auth import SESSION_COOKIE, SignIn, require_caretaker, sign_in
from app.data import store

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
        "mood": store.STATE.get("mood")}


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
    p["pin"] = body.pin
    return {"ok": True}


@private.get("/api/meds")
def meds():
    return store.STATE["meds"]


@private.get("/api/meds/search")
@private.post("/api/meds")
@private.patch("/api/meds/{med_id}")
@private.post("/api/meds/{med_id}/stop")
def meds_tier_two():
    raise HTTPException(501, "Full medication management is a Tier 2 task.")


router.include_router(private)

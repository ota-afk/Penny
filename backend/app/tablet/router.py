"""Tablet endpoints. Responses contain no numeric memory scores."""
import re
from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, File, Form, Header, HTTPException, UploadFile
from pydantic import BaseModel

from app import services
from app.data import store
from app.events import broadcast, queue_databricks
from app.family.router import _read_audio as read_audio  # same audio checks as greetings and recaps

router = APIRouter()


def tablet_only(x_penny_token: str = Header("")) -> None:
    """Grandpa's answers (face cards, Done, recall) count only from the tablet, like the help button."""
    # shortcut: "tablet" is a fixed word anyone can send, so this stops stray calls, not attackers;
    # give the tablet a real secret token before real use.
    if x_penny_token != "tablet":
        raise HTTPException(401, "Only the tablet can do this.")


@router.get("/api/tablet/today")
def today():
    now = datetime.now(store.tz())
    items = store.schedule_items(on=now.date())
    current = next((item["id"] for item in reversed(items) if item["time"] <= now.strftime("%H:%M")), None)
    done = [item_id for (day, item_id), report in store.STATE["dose_reports"].items()
            if day == now.date().isoformat() and report["status"] == "taken"]
    return {"items": items, "current_item_id": current, "done_item_ids": done}


def _clock(at: datetime) -> str:
    return at.strftime("%I:%M %p").lstrip("0").lower()  # "4:00 pm", the way the tablet says times


@router.get("/api/tablet/notepad")
def notepad():
    now = datetime.now(store.tz())
    entries = []
    for call in reversed(store.STATE["calls_today"]):
        if call["at"].date() != now.date() or call["at"] > now:
            continue
        p = store.person(call["person_id"])
        entries.append({"person_id": p["id"], "name": p["name"], "photo_url": p.get("photo_url"),
                        "time": _clock(call["at"]), "topic": call.get("topic")})
    return {"entries": entries[:4]}


@router.get("/api/tablet/visits")
def visits():
    """Tier 2 item 4: today's visits, newest first, for "Who visited today?" (calls_today leaves visits out)."""
    now = datetime.now(store.tz())
    entries = []
    for call in reversed(store.STATE["calls"]):
        if call["channel"] != "visit" or call["at"].astimezone(store.tz()).date() != now.date() or call["at"] > now:
            continue
        p = store.person(call["person_id"])
        entries.append({"person_id": p["id"], "name": p["name"], "photo_url": p.get("photo_url"),
                        "relation": p.get("relation"), "time": _clock(call["at"])})
    return {"entries": entries}


def public_person(p):
    return {k: p.get(k) for k in ("id", "name", "relation", "photo_url", "parent_id")}


@router.get("/api/tablet/tree")
def tree():
    return {"people": [public_person(p) for p in store.STATE["people"]]}


@router.get("/api/tablet/person/{pid}")
def person(pid: str):
    p = store.person(pid)
    if not p:
        raise HTTPException(404, "Person not found.")
    topics = list(dict.fromkeys(t["topic"] for t in store.STATE["topics"] if t["person_id"] == pid))
    last = p.get("last_call_at")
    return {**public_person(p), "greeting_url": p.get("greeting_url"), "topics": topics[:5],
            "last_called_day": last.strftime("%A") if last else None}


@router.get("/api/facecards/next")
def facecards_next():
    ranked = sorted(store.scores(), key=lambda row: row["strength"])
    order = ranked if len(ranked) <= 3 else ranked[:2] + [ranked[-1]]
    cards = []
    for row in order:
        p = store.person(row["id"])
        cards.append({"person_id": row["id"],
                      **{k: p.get(k) for k in ("name", "relation", "photo_url", "memory_line")}})
    return {"cards": cards}


class FaceResult(BaseModel):
    person_id: str
    result: Literal["free", "cued", "miss"]


@router.post("/api/facecards/result", dependencies=[Depends(tablet_only)])
async def facecards_result(body: FaceResult):
    p = store.person(body.person_id)
    if not p or p["role"] == "patient":
        raise HTTPException(404, "Face card not found.")
    store.record_facecard(p, body.result)
    queue_databricks("facecard_result", {
        "person_id": p["id"], "result": body.result, "half_life": p["half_life"],
        "at": p["last_facecard_at"].isoformat(),
    })
    broadcast("score_updated")
    return {"ok": True}


def said_name(words: str, person: dict) -> bool:
    """Whole words only, so "granddaughter" doesn't count as "daughter" (docs/status.md Tier 2 item 1)."""
    said = set(re.findall(r"[a-z]+", words.lower()))
    relation = (person.get("relation") or "").lower().split()
    # The relation's last word: "your grandson" -> "grandson", "your home aide" -> "aide".
    return person["name"].lower() in said or bool(relation and relation[-1] in said)


@router.post("/api/facecards/voice")
async def facecards_voice(audio: UploadFile = File(...), person_id: str = Form(...), x_penny_token: str = Header("")):
    """Tier 2 item 1: Grandpa says who it is; a match counts as free. No match -> the buttons stay."""
    if x_penny_token != "tablet":
        raise HTTPException(401, "Only the tablet can submit voice answers.")
    p = store.person(person_id)
    if not p or p["role"] == "patient":
        raise HTTPException(404, "Face card not found.")
    data, ext = await read_audio(audio)
    # None = no ElevenLabs key or STT failed: no match, so Grandpa uses the buttons.
    words = await services.transcribe(data, f"facecard.{ext}") or ""
    matched = said_name(words, p)
    if matched:
        await facecards_result(FaceResult(person_id=p["id"], result="free"))
    return {"matched": matched}


class RecallIn(BaseModel):
    person_id: str | None = None
    result: Literal["free", "miss", "dont_remember"]
    kind: Literal["call", "visit"] = "call"  # Tier 2 item 4; "call" by default, so older callers keep working


@router.post("/api/tablet/recall", dependencies=[Depends(tablet_only)])
async def recall(body: RecallIn):
    p = store.person(body.person_id) if body.person_id else None
    if body.result != "dont_remember" and (not p or p["role"] == "patient"):
        raise HTTPException(422, "Choose a person.")
    day = datetime.now(store.tz()).date()
    # One answer per kind per day; neither kind touches the score.
    if not any(row["date"] == day and row["kind"] == body.kind for row in store.STATE["recall_results"]):
        store.STATE["recall_results"].append({"date": day, **body.model_dump()})
        queue_databricks("recall", {"date": day.isoformat(), **body.model_dump()})
    return {"ok": True}


class DoneIn(BaseModel):
    schedule_item_id: int


@router.post("/api/tablet/done", dependencies=[Depends(tablet_only)])
async def done(body: DoneIn):
    today = datetime.now(store.tz()).date()
    item = next((i for i in store.schedule_items(on=today) if i["id"] == body.schedule_item_id), None)
    if not item or item["type"] != "med":
        raise HTTPException(404, "Medication reminder not found.")
    day = today.isoformat()
    reports = store.STATE["dose_reports"]
    key = (day, item["id"])
    if reports.get(key, {}).get("status") == "taken":
        return {"ok": True}
    reports[key] = {
        "date": day, "schedule_item_id": item["id"], "label": item["label"], "status": "taken"
    }
    queue_databricks("dose", {"person_id": "grandpa", **reports[key]})
    return {"ok": True}

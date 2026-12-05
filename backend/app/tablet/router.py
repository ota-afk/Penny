"""Grandpa's tablet endpoints (Coder B, Tier 1). Seed data or 501 until the real versions exist.

Rule for this folder: no scores on the tablet. Never send it strength, half-life or priority.
"""
from fastapi import APIRouter, HTTPException

from app.data import store

router = APIRouter()


def _todo(what: str):
    raise HTTPException(501, f"Not built yet: {what} (Coder B, see docs/tablet.md)")


def _clock(dt) -> str:
    """10:15 -> "10:15 am", the way the notepad writes it."""
    return dt.strftime("%I:%M %p").lstrip("0").lower()


@router.get("/api/tablet/today")
def today():
    return {"items": [{"id": i, **item} for i, item in enumerate(store.STATE.get("schedule", []))]}


@router.get("/api/tablet/notepad")
def notepad():
    """Today's calls, newest first, at most 4 (docs/tablet.md)."""
    entries = []
    for c in store.STATE.get("calls_today", []):
        p = store.person(c["person_id"])
        entries.append({"person_id": p["id"], "name": p["name"], "photo_url": None,
                        "time": _clock(c["at"]), "topic": c.get("topic")})
    return {"entries": entries[::-1][:4]}


@router.get("/api/tablet/tree")
def tree():
    return {"people": [{"id": p["id"], "name": p["name"], "relation": p["relation"], "photo_url": None,
                        "parent_id": p["parent_id"]} for p in store.STATE.get("people", [])]}


@router.get("/api/tablet/person/{pid}")
def person(pid: str):
    p = store.person(pid)
    if not p:
        raise HTTPException(404, f"No person {pid!r} in the seed")
    topics = [t["topic"] for t in store.STATE.get("topics", []) if t["person_id"] == pid][:5]
    last = p.get("last_call_at")
    return {"id": p["id"], "name": p["name"], "relation": p["relation"], "photo_url": None,
            "greeting_url": p.get("greeting_url"), "topics": topics,
            "last_called_day": last.strftime("%A") if last else None}


@router.get("/api/facecards/next")
def facecards_next():
    """At most 3 cards: the weakest first, always ending on his strongest (docs/tablet.md)."""
    ranked = sorted(store.scores(), key=lambda r: r["strength"])
    order = ranked if len(ranked) <= 3 else ranked[:2] + [ranked[-1]]
    return {"cards": [{"person_id": r["id"], "name": r["name"], "relation": store.person(r["id"])["relation"],
                       "photo_url": None, "memory_line": store.person(r["id"])["memory_line"]} for r in order]}


@router.post("/api/facecards/result")
def facecards_result():
    _todo("face card result -> update_half_life, 1:00-2:30")


@router.post("/api/facecards/voice")
def facecards_voice():
    _todo("voice face cards, Tier 2 item 1 (Coder A backend)")


@router.post("/api/tablet/recall")
def recall():
    _todo("7 pm recall result -> recall_results")


@router.post("/api/tablet/done")
def done():
    _todo("med reminder Done button (PROPOSED path)")

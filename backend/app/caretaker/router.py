"""Caretaker dashboard endpoints (Coder B; meds in full are Coder A's Tier 2 item 6).

TODO Saturday: every route here checks the caretaker role on the backend; hiding the screen isn't enough.
"""
from fastapi import APIRouter, HTTPException

from app.data import store

router = APIRouter()


def _todo(what: str):
    raise HTTPException(501, f"Not built yet: {what} (see docs/caretaker.md)")


@router.get("/api/caretaker/today")
def caretaker_today():
    """Scores show half-life, strength and priority exactly as penny_score.py computes them."""
    return {"scores": store.scores(), "calls": store.STATE.get("calls_today", []),
            "screened_calls": store.STATE.get("screened_calls", []), "alerts": [], "facecards": [], "mood": None}


@router.get("/api/schedule")
def schedule():
    return {"items": [{"id": i, **item} for i, item in enumerate(store.STATE.get("schedule", []))]}


@router.post("/api/schedule")
def schedule_add():
    _todo("add a schedule item (PROPOSED path)")


@router.delete("/api/schedule/{item_id}")
def schedule_remove(item_id: int):
    _todo(f"remove schedule item {item_id} (PROPOSED path)")


@router.get("/api/contacts")
def contacts():
    return {"people": [{"id": p["id"], "name": p["name"], "relation": p["relation"], "role": p["role"]}
                       for p in store.STATE.get("people", []) if p["role"] != "patient"]}


@router.get("/api/meds")
def meds():
    return store.STATE.get("meds", [])


@router.get("/api/meds/search")
def meds_search(q: str):
    _todo(f"RxNorm search for {q!r}, Tier 2 item 6")


@router.post("/api/meds")
def meds_add():
    _todo("add med, Tier 2 item 6")


@router.patch("/api/meds/{med_id}")
def meds_edit(med_id: str):
    _todo(f"edit med {med_id}, Tier 2 item 6")


@router.post("/api/meds/{med_id}/stop")
def meds_stop(med_id: str):
    _todo(f"stop med {med_id}, Tier 2 item 6")

"""Demo reset and local nudge selection."""
from datetime import datetime, timedelta

from fastapi import APIRouter, Depends

from app.data import store
from app.events import broadcast
from app.caretaker.auth import require_caretaker

router = APIRouter(dependencies=[Depends(require_caretaker)])


@router.post("/api/demo/reset")
async def demo_reset():
    store.reset()
    broadcast("score_updated")
    return {"ok": True}


@router.post("/api/nudges/run")
async def nudges_run():
    now = datetime.now(store.tz())
    slot = next((item for item in store.schedule_items()
                 if item["type"] == "free" and item.get("end")
                 and item["end"] > now.strftime("%H:%M")), None)
    if not slot:
        return {"nudged": None}
    nudges = store.STATE.setdefault("nudges", {})
    recent = now - timedelta(hours=24)
    for row in store.scores(now):
        pid = row["id"]
        if row["role"] != "family" or row["priority"] <= 0.5:
            continue
        if pid in nudges and nudges[pid]["at"] >= recent:
            continue
        topic = next(iter(store.STATE["topics"]), None)
        brief = f"Ask about {topic['topic']}" if topic else "Ask about a favorite memory"
        if topic and topic["topic"] == "your watch":
            brief = store.STATE["next_brief"]["text"]
        payload = {"person_id": pid, "window": f"{slot['time']}–{slot['end']}", "brief": brief}
        hour, minute = map(int, slot["end"].split(":"))
        window_end = now.replace(hour=hour, minute=minute, second=0, microsecond=0)
        nudges[pid] = {**payload, "at": now, "status": "pending", "window_end": window_end}
        broadcast("nudge", payload)
        return {"nudged": pid}
    return {"nudged": None}

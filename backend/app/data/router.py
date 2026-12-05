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
    broadcast("score_updated", {"reset": True})  # the tablet reloads, so face cards and recall start over
    return {"ok": True}


@router.post("/api/nudges/run")
async def nudges_run():
    now = datetime.now(store.tz())
    free = [item for item in store.schedule_items() if item["type"] == "free" and item.get("end")]
    # Today's next free slot; after the last one ends, offer the first one again (tomorrow).
    slot = next((item for item in free if item["end"] > now.strftime("%H:%M")), free[0] if free else None)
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
        # The latest recap's brief (seed: "Ask about his watch"; after Theo's recap: fishing).
        brief = store.STATE.get("next_brief", {}).get("text") or "Ask about a favorite memory"
        hour, minute = map(int, slot["end"].split(":"))
        window_end = now.replace(hour=hour, minute=minute, second=0, microsecond=0)
        if window_end <= now:  # today's slot is over, so this is tomorrow's
            window_end += timedelta(days=1)
        window = store.nudge_window(f"{slot['time']}–{slot['end']}", now, window_end)
        payload = {"person_id": pid, "window": window, "brief": brief}
        nudges[pid] = {**payload, "at": now, "status": "pending", "window_end": window_end}
        broadcast("nudge", payload)
        return {"nudged": pid}
    return {"nudged": None}

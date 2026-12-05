"""In-memory demo data, loaded from seed.json (Coder B, Tier 1 scaffold).

POST /api/demo/reset calls reset(), which turns the seed's relative times ("12 days ago",
"today at 10:15") into real timestamps. Saturday's data layer (Databricks / Lakebase) replaces this.
"""
import json
import os
from datetime import date, datetime, time, timedelta
from pathlib import Path
from zoneinfo import ZoneInfo

from app.score.penny_score import family_label, priority, strength, update_half_life

SEED_PATH = Path(__file__).resolve().parent / "seed.json"

# The live state; reset() fills it. A plain dict is enough for one uvicorn process.
STATE: dict = {}


def tz() -> ZoneInfo:
    # Read fresh each call so tests can monkeypatch TZ.
    return ZoneInfo(os.getenv("TZ", "America/Los_Angeles"))


def when(rel: dict | None, now: datetime) -> datetime | None:
    """{"days_ago": 3} or {"today_at": "10:15"} -> a datetime. None = never happened."""
    if rel is None:
        return None
    if "days_ago" in rel:
        return now - timedelta(days=rel["days_ago"])
    if "today_at" in rel:
        hh, mm = (int(x) for x in rel["today_at"].split(":"))
        return now.replace(hour=hh, minute=mm, second=0, microsecond=0)
    raise ValueError(f"unknown time format in seed.json: {rel}")


def reset(now: datetime | None = None) -> dict:
    """Reload seed.json into STATE. `now` is only passed by tests, to pin the clock."""
    now = now or datetime.now(tz())
    seed = json.loads(SEED_PATH.read_text(encoding="utf-8"))
    hist = seed["history"]
    calls = sorted(({**c, "at": when(c["at"], now)} for c in hist["calls"]), key=lambda c: c["at"])
    cards = sorted(({**f, "at": when(f["at"], now)} for f in hist["facecards"]), key=lambda f: f["at"])
    people = []
    for p in seed["people"]:
        p = dict(p)
        if p["role"] != "patient":
            # Half-life today = the start value with every face card of the two weeks applied, oldest first.
            p["half_life"] = p["half_life_start"]
            mine = [f for f in cards if f["person_id"] == p["id"]]
            for f in mine:
                p["half_life"] = update_half_life(p["half_life"], f["result"])
            # A visit counts like a call (docs/family.md, gap 4).
            p["last_call_at"] = max((c["at"] for c in calls if c["person_id"] == p["id"]), default=None)
            p["last_facecard_at"] = mine[-1]["at"] if mine else None
            p["last_facecard_result"] = mine[-1]["result"] if mine else None
            # Last exposure = the later of the last call and the last face card (docs/data-score.md).
            seen = [t for t in (p["last_call_at"], p["last_facecard_at"]) if t]
            p["last_exposure_at"] = max(seen) if seen else None
        people.append(p)
    today = now.replace(hour=0, minute=0, second=0, microsecond=0)
    STATE.clear()
    STATE.update(seed, people=people, now=now, calls=calls, facecards=cards,
                 # ISO strings, the same as the rows /api/screener/flag adds.
                 screened_calls=[{**c, "at": when(c["at"], now).isoformat()} for c in seed["screened_calls"]],
                 schedule=[{"id": i, **item} for i, item in enumerate(seed["schedule"])],
                 next_schedule_id=len(seed["schedule"]), dose_reports={}, alerts=[], recall_results=[],
                 nudge_log=[], skipped_until={}, handoffs=[],  # Tier 2 items 4 and 7
                 # The notepad shows today's calls; visits aren't calls (gap 4 adds them in Tier 2).
                 calls_today=[c for c in calls if c["at"] >= today and c["channel"] != "visit"],
                 topics=[{"person_id": c["person_id"], "topic": c["topic"], "at": c["at"]}
                         for c in reversed(calls) if c.get("topic")])
    return STATE


def days_between(earlier: datetime | None, later: datetime) -> float:
    """Days from `earlier` to `later`. None (never) counts as a long time ago: 365 days."""
    return 365.0 if earlier is None else (later - earlier).total_seconds() / 86400


def scores(now: datetime | None = None) -> list[dict]:
    """Half-life, strength, priority and label per person, highest priority first. Caretaker only."""
    now = now or datetime.now(tz())
    out = []
    for p in STATE.get("people", []):
        if p["role"] == "patient":
            continue
        s = strength(p["half_life"], days_between(p["last_exposure_at"], now))
        dc = days_between(p["last_call_at"], now)
        out.append({"id": p["id"], "name": p["name"], "role": p["role"], "half_life": round(p["half_life"], 2),
                    "strength": round(s, 2), "priority": round(priority(s, dc), 2),
                    "days_since_call": round(dc, 1), "label": family_label(s)})
    return sorted(out, key=lambda r: -r["priority"])


def history(days: int, now: datetime | None = None) -> dict:
    """Tier 2 item 2: each family member's strength at the end of each of the last `days` days. Caretaker only.

    Replayed from the event log (no snapshots), so live face cards and calls move the chart.
    The last point is `now`; None = no call, visit or face card yet at that moment.
    """
    now = now or datetime.now(tz())
    family = [p for p in STATE["people"] if p["role"] == "family"]
    cutoffs = [datetime.combine(now.date() - timedelta(days=back), time.max, tzinfo=tz())
               for back in range(days - 1, 0, -1)] + [now]
    points = []
    for cut in cutoffs:
        point = {"date": cut.date().isoformat()}
        for p in family:
            cards = [f for f in STATE["facecards"] if f["person_id"] == p["id"] and f["at"] <= cut]
            h = p["half_life_start"]
            for f in cards:  # the same replay as reset(), oldest first
                h = update_half_life(h, f["result"])
            seen = [c["at"] for c in STATE["calls"] if c["person_id"] == p["id"] and c["at"] <= cut]
            seen += [f["at"] for f in cards]
            point[p["name"]] = round(strength(h, days_between(max(seen), cut)), 3) if seen else None
        points.append(point)
    return {"people": [{"name": p["name"], "color": p.get("color")} for p in family], "points": points}


def on_shift(now: datetime) -> str:
    """Tier 2 item 7: seed ID of the caretaker on shift (Lena 07:00–16:00, Rosa 16:00–22:00)."""
    hhmm = now.strftime("%H:%M")
    carers = [p for p in STATE["people"] if p["role"] == "caretaker"]
    # Outside every shift (22:00–07:00) it's the first caretaker: Lena lives with Grandpa.
    return next((p["id"] for p in carers if p.get("shift") and p["shift"]["start"] <= hhmm < p["shift"]["end"]),
                carers[0]["id"])


def shift_changes(now: datetime) -> list[datetime]:
    """Moments from yesterday to tomorrow when the on-shift caretaker changes, oldest first."""
    edges = sorted({t for p in STATE["people"] if p.get("shift") for t in p["shift"].values()})
    changes = []
    for days in (-1, 0, 1):
        for t in edges:
            hour, minute = map(int, t.split(":"))
            at = (now + timedelta(days=days)).replace(hour=hour, minute=minute, second=0, microsecond=0)
            # Lena's night turning into Lena's day at 07:00 is no change.
            if on_shift(at) != on_shift(at - timedelta(minutes=1)):
                changes.append(at)
    return changes


def next_change(now: datetime) -> str | None:
    """HH:MM of the next shift change. None = no shifts in the seed."""
    return next((at.strftime("%H:%M") for at in shift_changes(now) if at > now), None)


def person(pid: str) -> dict | None:
    """One seed person by ID. None = no such person, so the caller answers 404."""
    return next((p for p in STATE.get("people", []) if p["id"] == pid), None)


def schedule_items(on: date | None = None) -> list[dict]:
    items = STATE.get("schedule", [])
    if on is not None:
        day = on.isoformat()
        unavailable = {med["id"] for med in STATE.get("meds", [])
                       if not med["active"] or (med.get("start_date") and med["start_date"] > day)}
        items = [item for item in items if item.get("med_id") not in unavailable]
    return sorted(items, key=lambda item: (item["time"], item["id"]))


def nudge_window(hours: str, created_at: datetime, end: datetime) -> str:
    if end.date() > created_at.date():
        return f"{hours} on {end:%A, %B} {end.day}"
    return hours


def log_nudge(person_id: str, nudge: dict, at: datetime) -> None:
    """Tier 2 item 4: every nudge, when it is created and when its status changes."""
    STATE["nudge_log"].append({"person_id": person_id, "status": nudge["status"], "at": at,
                               "window_end": nudge["window_end"]})


def ignored_in_a_row(pid: str) -> int:
    """Latest nudges that ended "ignored", back to a "called" one or a call or visit. Caretaker only."""
    last_call = (person(pid) or {}).get("last_call_at")
    count = 0
    for row in reversed(STATE["nudge_log"]):
        if row["person_id"] != pid or row["status"] == "pending":  # an open nudge hasn't been ignored yet
            continue
        if row["status"] != "ignored" or (last_call and last_call >= row["window_end"]):
            break
        count += 1
    return count


def record_facecard(person_data: dict, result: str) -> None:
    now = datetime.now(tz())
    person_data["half_life"] = update_half_life(person_data["half_life"], result)
    person_data["last_facecard_at"] = now
    person_data["last_facecard_result"] = result
    person_data["last_exposure_at"] = max(person_data["last_exposure_at"] or now, now)
    STATE["facecards"].append({"person_id": person_data["id"], "at": now, "result": result})


def record_call(record: dict) -> bool:
    """Ingest a completed call or visit from the calling integration, once per ID."""
    from app.events import broadcast, queue_databricks

    person_data = person(record["person_id"])
    if not person_data or person_data["role"] == "patient":
        return False
    if any(call.get("id") == record["id"] for call in STATE["calls"]):
        return False
    at = record["at"]
    visit = record["channel"] == "visit"
    STATE["calls"].append(record.copy())
    STATE["skipped_until"].pop(record["person_id"], None)  # they got in touch, so nudge them again
    if not visit and at.astimezone(tz()).date() == datetime.now(tz()).date():
        STATE["calls_today"].append(record.copy())
        STATE["calls_today"].sort(key=lambda call: call["at"])
    for field in ("last_call_at", "last_exposure_at"):
        person_data[field] = max(person_data[field] or at, at)
    payload = {"call_id": record["id"], "person_id": record["person_id"], "talked": not visit}
    queue_databricks("visit" if visit else "call", {**payload, "channel": record["channel"], "at": at.isoformat()})
    if not visit:
        broadcast("call_ended", payload)
    broadcast("score_updated")
    return True

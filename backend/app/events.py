"""Live updates over Server-Sent Events. Numeric scores stay out of the stream."""
import asyncio
import json
import logging
from contextlib import asynccontextmanager, suppress
from datetime import datetime, timedelta
from inspect import isawaitable

from fastapi import APIRouter, Request
from sse_starlette.sse import EventSourceResponse

from app.caretaker.auth import SESSION_COOKIE, sessions
from app.data import databricks, store

log = logging.getLogger(__name__)
EVENTS = {"nudge", "reminder", "call_ended", "recap_done", "score_updated", "alert"}
listeners: dict[asyncio.Queue, tuple[str, bool]] = {}
mirror_queue: asyncio.Queue | None = None
loop: asyncio.AbstractEventLoop | None = None
alert_tasks: set[asyncio.Task] = set()


async def ring_caretaker(alert: dict) -> None:
    try:
        from app.calls.alerts import raise_alert

        result = await asyncio.to_thread(raise_alert, alert)
        if isawaitable(result):
            await result
    except Exception:
        log.warning("Caretaker phone alert failed or is unavailable.")


def record_alert(alert: dict) -> None:
    store.STATE["alerts"].append(alert)
    broadcast("alert", alert)
    task = asyncio.create_task(ring_caretaker(alert))
    alert_tasks.add(task)
    task.add_done_callback(alert_tasks.discard)


def publish(event: str, data: dict) -> None:
    encoded = {"event": event, "data": json.dumps(data)}
    for queue, (token, caretaker) in listeners.items():
        if event == "alert" and not caretaker:
            continue
        if event == "reminder" and token != "tablet":
            continue
        if event == "nudge" and not caretaker and token != data.get("person_id"):
            continue
        if not queue.full():
            queue.put_nowait(encoded)
    queue_databricks(event, data)


def queue_databricks(event: str, data: dict) -> None:
    if loop is None or mirror_queue is None:
        return

    def enqueue():
        if mirror_queue is None:
            return
        if mirror_queue.full():
            log.warning("Databricks event backlog is full.")
            return
        mirror_queue.put_nowait((event, data))

    try:
        current = asyncio.get_running_loop()
    except RuntimeError:
        current = None
    if current is loop:
        enqueue()
    else:
        loop.call_soon_threadsafe(enqueue)


def broadcast(event: str, data: dict | None = None) -> None:
    if event not in EVENTS:
        raise ValueError(f"unknown event {event!r}")
    if loop is None:
        return
    try:
        current = asyncio.get_running_loop()
    except RuntimeError:
        current = None
    if current is loop:
        publish(event, data or {})
    else:
        loop.call_soon_threadsafe(publish, event, data or {})


async def mirror() -> None:
    while True:
        event, data = await mirror_queue.get()
        try:
            await asyncio.to_thread(databricks.append_event, event, data)
        except Exception:
            log.warning("Databricks event could not be written.")


async def poll_nudges() -> None:
    while True:
        try:
            rows = await asyncio.to_thread(databricks.take_pending)
            for row in rows:
                if not store.person(row["person_id"]):
                    continue
                at = row["created_at"].astimezone(store.tz())
                hour, minute = map(int, row["window_end"].split(":"))
                end = at.replace(hour=hour, minute=minute, second=0, microsecond=0)
                if end <= at:  # the job picked tomorrow's slot (today's was over)
                    end += timedelta(days=1)
                payload = {"person_id": row["person_id"], "brief": row["brief"],
                           "window": store.nudge_window(row["window"], at, end)}
                existing = store.STATE.setdefault("nudges", {}).get(row["person_id"])
                if existing and existing["at"] >= at:
                    continue
                nudge = {**payload, "at": at, "status": "pending", "window_end": end, "warehouse_id": row["id"]}
                store.STATE.setdefault("nudges", {})[row["person_id"]] = nudge
                store.log_nudge(row["person_id"], nudge, at)
                if end > datetime.now(store.tz()):
                    broadcast("nudge", payload)
        except Exception:
            log.warning("Databricks pending nudges could not be checked.")
        await asyncio.sleep(30)


def announce_reminder(item: dict) -> None:
    broadcast("reminder", {"schedule_item_id": item["id"], "label": item["label"], "type": item["type"],
                           "reminder_audio_url": item.get("reminder_audio_url"),
                           "text": item.get("reminder_text") or item.get("text") or item["label"]})


def check_schedule(now: datetime) -> None:
    if "schedule" not in store.STATE:
        return
    day = now.date().isoformat()
    announced = store.STATE.setdefault("announced", set())
    reports = store.STATE["dose_reports"]
    tablet_connected = any(token == "tablet" for token, _ in listeners.values())
    for item in store.schedule_items(on=now.date()):
        hour, minute = map(int, item["time"].split(":"))
        due = now.replace(hour=hour, minute=minute, second=0, microsecond=0)
        key = (day, item["id"])
        # "free" is the family's call window for nudges, not something to remind Grandpa about.
        if item["type"] != "free" and tablet_connected and due <= now < due + timedelta(minutes=2) and key not in announced:
            announced.add(key)
            announce_reminder(item)
        if item["type"] == "med" and due >= store.STATE["now"] and now >= due + timedelta(minutes=30) and key not in reports:
            reports[key] = {"date": day, "schedule_item_id": item["id"], "label": item["label"], "status": "missed"}
            queue_databricks("dose", {"person_id": "grandpa", **reports[key]})
            alert = {"type": "missed_dose", "message": f"{item['label']} was not marked done."}
            record_alert(alert)


def expire_nudges(now: datetime) -> None:
    for person_id, nudge in store.STATE.get("nudges", {}).items():
        if nudge["status"] != "pending" or now < nudge["window_end"]:
            continue
        called = any(call["person_id"] == person_id and call["channel"] != "visit"
                     and nudge["at"] <= call["at"] <= nudge["window_end"]
                     for call in store.STATE["calls"])
        nudge["status"] = "called" if called else "ignored"
        store.log_nudge(person_id, nudge, now)
        queue_databricks("nudge", {
            "person_id": person_id, "status": nudge["status"],
            "window_end": nudge["window_end"].isoformat(), "warehouse_id": nudge.get("warehouse_id"),
        })
        # Tier 2 item 4: two ignored in a row -> skip this person for exactly 3 days; the runner nudges the next.
        if nudge["status"] == "ignored" and store.ignored_in_a_row(person_id) >= 2:
            until = now + timedelta(days=3)
            store.STATE["skipped_until"][person_id] = until
            queue_databricks("nudge", {"person_id": person_id, "status": "skipped", "until": until.isoformat()})


async def reminders() -> None:
    while True:
        now = datetime.now(store.tz())
        check_schedule(now)
        expire_nudges(now)
        await asyncio.sleep(15)


@asynccontextmanager
async def lifespan(_app):
    global loop, mirror_queue
    loop = asyncio.get_running_loop()
    tasks = [asyncio.create_task(reminders())]
    if databricks.enabled():
        mirror_queue = asyncio.Queue(maxsize=128)
        tasks.extend([asyncio.create_task(mirror()), asyncio.create_task(poll_nudges())])
    try:
        yield
    finally:
        tasks.extend(alert_tasks)
        for task in tasks:
            task.cancel()
        for task in tasks:
            with suppress(asyncio.CancelledError):
                await task
        mirror_queue = None
        loop = None


router = APIRouter(lifespan=lifespan)


@router.get("/api/events")
async def events(request: Request, token: str = ""):
    queue = asyncio.Queue(maxsize=32)
    caretaker = bool(sessions.get(request.cookies.get(SESSION_COOKIE, "")))
    listeners[queue] = (token, caretaker)

    async def stream():
        try:
            while not await request.is_disconnected():
                yield await queue.get()
        finally:
            listeners.pop(queue, None)

    return EventSourceResponse(stream(), ping=15, headers={"X-Accel-Buffering": "no"})

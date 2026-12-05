"""Live updates over Server-Sent Events (Coder B, Tier 1).

One stream, GET /api/events, reaches every screen. Event names and payloads: docs/contracts.md §3.
Payloads never carry strength, half-life or priority, because family screens listen too.
"""
import asyncio
import json
import logging

from fastapi import APIRouter, Request
from sse_starlette.sse import EventSourceResponse

log = logging.getLogger(__name__)
router = APIRouter()

EVENTS = {"nudge", "reminder", "call_ended", "recap_done", "score_updated", "alert"}

# One queue per open screen; broadcast() puts each event in every queue.
listeners: list[asyncio.Queue] = []


def broadcast(event: str, data: dict | None = None) -> None:
    """Send one live update to every open screen. Unknown names fail loudly (catches typos)."""
    if event not in EVENTS:
        raise ValueError(f"unknown event {event!r}; the contract lists {sorted(EVENTS)}")
    for q in list(listeners):
        q.put_nowait({"event": event, "data": json.dumps(data or {})})


@router.get("/api/events")
async def events(request: Request):
    q: asyncio.Queue = asyncio.Queue()
    listeners.append(q)

    async def stream():
        try:
            while not await request.is_disconnected():
                yield await q.get()
        finally:
            listeners.remove(q)  # the screen closed; stop sending to it

    # ping=15: a comment line every 15 s so Render and other proxies don't close an idle stream.
    return EventSourceResponse(stream(), ping=15, headers={"X-Accel-Buffering": "no"})

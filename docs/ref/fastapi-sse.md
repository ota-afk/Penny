# Server-Sent Events: FastAPI broadcast + React EventSource

Packages: `fastapi`, `sse-starlette` (prototype ran 0.165.1 and 3.7.1). One stream, `GET /api/events`.

## Backend: one queue per listener, broadcast to all
```python
import asyncio, json
from fastapi import APIRouter, Request
from sse_starlette.sse import EventSourceResponse

router = APIRouter()
listeners: list[asyncio.Queue] = []

def broadcast(event: str, data: dict) -> None:
    """Send one live update to every open screen."""
    for q in list(listeners):
        q.put_nowait({"event": event, "data": json.dumps(data)})

@router.get("/api/events")
async def events(request: Request):
    q: asyncio.Queue = asyncio.Queue()
    listeners.append(q)

    async def stream():
        try:
            while not await request.is_disconnected():
                yield await q.get()
        finally:
            listeners.remove(q)            # the screen closed; stop sending to it

    # ping=15: a ": ping" comment every 15 s so Render and other proxies don't close an idle stream.
    return EventSourceResponse(stream(), ping=15, headers={"X-Accel-Buffering": "no"})
```

## Frontend: listen for named events
```ts
useEffect(() => {
  const es = new EventSource('/api/events')
  const onNudge = (e: MessageEvent) => setNudge(JSON.parse(e.data))
  es.addEventListener('nudge', onNudge)            // named events need addEventListener, not onmessage
  es.addEventListener('score_updated', () => refetch())
  return () => es.close()                           // close on unmount or the browser keeps it open
}, [])
```

## Gotchas
- **Named events:** if the server sends `event: nudge`, `es.onmessage` never fires; use `addEventListener('nudge', ...)`.
- **Keep-alive:** without a ping comment, proxies drop idle streams after ~30–60 s and `EventSource` reconnects in a loop.
- **One process:** `listeners` lives in memory, so run one uvicorn worker (Render free plan does). Events sent while a screen reconnects are lost; screens refetch on reconnect.

Source: Context7 /websites/fastapi_tiangolo; prototype ~/penny/backend/app/main.py (events), frontend/src/api.js

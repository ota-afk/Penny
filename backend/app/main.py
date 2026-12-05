"""Penny backend: one FastAPI app, one router per area (hackathon scaffold, Fri Dec 4).

Run from backend/: uvicorn app.main:app --reload --port 8000
In production (Render) it also serves the built frontend, so the whole app has one URL.
"""
import logging
import os
from contextlib import asynccontextmanager
from pathlib import Path

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from app import events
from app.calls import router as calls
from app.caretaker import router as caretaker
from app.data import router as data
from app.data import store
from app.family import router as family
from app.tablet import router as tablet

# Keys live in .env locally and in Render's Environment tab; never in git.
load_dotenv(Path(__file__).resolve().parents[2] / ".env")
logging.basicConfig(level=os.getenv("LOG_LEVEL", "INFO"))

# Built frontend; it only exists after `npm run build`.
DIST = Path(__file__).resolve().parents[2] / "frontend" / "dist"


@asynccontextmanager
async def lifespan(app: FastAPI):
    store.reset()  # start every run from the demo story
    yield


app = FastAPI(title="Penny", lifespan=lifespan)
for r in (events.router, calls.router, family.router, tablet.router, caretaker.router, data.router):
    app.include_router(r)


# Recorded greetings. check_dir=False: the folder only appears after the first upload.
app.mount("/uploads", StaticFiles(directory=family.UPLOADS, check_dir=False))


@app.get("/api/health")
def health():
    """Also the tablet's 30-second keep-awake ping."""
    return {"ok": True}


if DIST.exists():
    app.mount("/assets", StaticFiles(directory=DIST / "assets"), name="assets")

    @app.get("/{path:path}", include_in_schema=False)
    def frontend(path: str):
        """Files from dist/ (icons, manifest); any other path gets index.html so /tablet etc. load."""
        if path.startswith("api/") or path.startswith("twilio/"):
            raise HTTPException(404, "No such endpoint")
        f = (DIST / path).resolve()
        # is_relative_to: refuse "../" tricks that would serve files outside dist/.
        ok = path and f.is_relative_to(DIST.resolve()) and f.is_file()
        return FileResponse(f if ok else DIST / "index.html")

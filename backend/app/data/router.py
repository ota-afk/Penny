"""Demo reset and the nudge run (Coder B, Tier 1)."""
from fastapi import APIRouter, HTTPException

from app.data import store

router = APIRouter()


@router.post("/api/demo/reset")
def demo_reset():
    """Restore exactly the demo state before each judge."""
    store.reset()
    return {"ok": True}


@router.post("/api/nudges/run")
def nudges_run():
    raise HTTPException(501, "Not built yet: nudge run + Databricks Job pickup, 1:00-2:30 (Coder B)")

"""Nudge runner (data/router.py): which slot it offers and which brief it sends."""
import asyncio
from datetime import datetime

import pytest

from app import events
from app.data import router, store


def test_after_the_free_slot_theo_is_offered_tomorrows(monkeypatch):
    class FivePm(datetime):  # the 3-4 pm slot is over by the evening rehearsal
        @classmethod
        def now(cls, tz=None):
            return datetime(2026, 12, 5, 17, 0, tzinfo=tz)

    store.reset(FivePm.now(store.tz()))
    monkeypatch.setattr(router, "datetime", FivePm)
    assert asyncio.run(router.nudges_run()) == {"nudged": "theo"}
    nudge = store.STATE["nudges"]["theo"]
    assert nudge["brief"] == "Ask about his watch" and nudge["window_end"] > nudge["at"]
    assert nudge["window"] == "15:00–16:00 on Sunday, December 6"


def test_warehouse_nudge_also_labels_the_next_day(monkeypatch):
    created = datetime(2026, 12, 5, 17, 0, tzinfo=store.tz())
    store.reset(created)
    row = {"id": "test", "person_id": "theo", "created_at": created, "window_end": "16:00",
           "window": "15:00–16:00", "brief": "Ask about his watch"}
    monkeypatch.setattr(events.databricks, "take_pending", lambda: [row])

    async def stop_after_one_poll(_):
        raise asyncio.CancelledError

    monkeypatch.setattr(events.asyncio, "sleep", stop_after_one_poll)
    with pytest.raises(asyncio.CancelledError):
        asyncio.run(events.poll_nudges())
    assert store.STATE["nudges"]["theo"]["window"] == "15:00–16:00 on Sunday, December 6"

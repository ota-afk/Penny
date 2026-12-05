"""Nudge runner (data/router.py): which slot it offers and which brief it sends."""
import asyncio
from datetime import datetime

from app.data import router, store


def test_after_the_free_slot_theo_is_offered_tomorrows(monkeypatch):
    store.reset()

    class FivePm(datetime):  # the 3-4 pm slot is over by the evening rehearsal
        @classmethod
        def now(cls, tz=None):
            return datetime.now(tz).replace(hour=17, minute=0)

    monkeypatch.setattr(router, "datetime", FivePm)
    assert asyncio.run(router.nudges_run()) == {"nudged": "theo"}
    nudge = store.STATE["nudges"]["theo"]
    assert nudge["brief"] == "Ask about his watch" and nudge["window_end"] > nudge["at"]

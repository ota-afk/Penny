"""Nudge runner (data/router.py): which slot it offers and which brief it sends."""
import asyncio
from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from app import events
from app.data import router, store
from app.main import app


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


# Tier 2 item 4: two ignored nudges in a row skip that person for 3 days. Clock pinned, Theo's window 15:00–16:00.
def at(day: int, hour: int, minute: int = 0) -> datetime:
    return datetime(2026, 12, day, hour, minute, tzinfo=store.tz())


def run_at(monkeypatch, when: datetime) -> dict:
    class Pinned(datetime):
        @classmethod
        def now(cls, tz=None):
            return when

    monkeypatch.setattr(router, "datetime", Pinned)
    return asyncio.run(router.nudges_run())


def ignore_twice(monkeypatch) -> None:
    """Theo is nudged on Dec 5 and Dec 6 and lets both windows pass without a call."""
    store.reset(at(5, 12))
    for nudged, expired in ((at(5, 12), at(5, 16, 1)), (at(6, 13), at(6, 16, 1))):
        assert run_at(monkeypatch, nudged)["nudged"] == "theo"
        events.expire_nudges(expired)


def test_two_ignored_in_a_row_start_a_three_day_skip(monkeypatch):
    ignore_twice(monkeypatch)
    assert store.ignored_in_a_row("theo") == 2
    assert store.STATE["skipped_until"]["theo"] == at(9, 16, 1)


def test_next_run_nudges_the_next_person(monkeypatch):
    ignore_twice(monkeypatch)
    assert run_at(monkeypatch, at(6, 17))["nudged"] == "maya"  # next in priority order, above the 0.5 line


def test_ignored_then_a_call_resets_the_streak(monkeypatch):
    store.reset(at(5, 12))
    run_at(monkeypatch, at(5, 12))
    events.expire_nudges(at(5, 16, 1))
    store.record_call({"id": "theo-call", "person_id": "theo", "at": at(5, 18), "channel": "app"})
    assert store.ignored_in_a_row("theo") == 0
    store.STATE["nudges"]["theo"].update(status="pending", at=at(6, 13), window_end=at(6, 16))
    events.expire_nudges(at(6, 16, 1))  # a second ignored nudge, but the call broke the streak
    assert store.ignored_in_a_row("theo") == 1 and "theo" not in store.STATE["skipped_until"]


def test_a_visit_clears_a_skip(monkeypatch):
    ignore_twice(monkeypatch)
    store.record_call({"id": "theo-visit", "person_id": "theo", "at": at(6, 18), "channel": "visit"})
    assert "theo" not in store.STATE["skipped_until"] and store.ignored_in_a_row("theo") == 0


def test_skip_ends_after_exactly_three_days(monkeypatch):
    ignore_twice(monkeypatch)
    # One minute early Theo is still skipped (Maya has drifted above the line by now, so she's next).
    assert run_at(monkeypatch, at(9, 16, 0))["nudged"] == "maya"
    assert run_at(monkeypatch, at(9, 16, 1))["nudged"] == "theo"


def test_reason_when_nobody_can_be_nudged(monkeypatch):
    ignore_twice(monkeypatch)
    assert run_at(monkeypatch, at(6, 17))["nudged"] == "maya"  # by Dec 6 Maya is above the line too
    held = run_at(monkeypatch, at(6, 17, 5))
    assert held == {"nudged": None, "reason": "Theo is skipped until Wed 4:01 PM after two ignored nudges; "
                                              "Maya was nudged in the last 24 hours."}


def test_pending_nudge_never_counts(monkeypatch):
    store.reset(at(5, 12))
    run_at(monkeypatch, at(5, 12))
    events.expire_nudges(at(5, 15))  # window still open
    assert store.ignored_in_a_row("theo") == 0
    events.expire_nudges(at(5, 16, 1))
    run_at(monkeypatch, at(6, 13))  # a new pending nudge on top of one ignored
    assert store.ignored_in_a_row("theo") == 1 and "theo" not in store.STATE["skipped_until"]


def test_family_nudge_shows_no_skip_or_count(monkeypatch):
    ignore_twice(monkeypatch)
    body = TestClient(app).get("/api/family/nudge", headers={"X-Penny-Token": "theo"}).json()
    assert set(body) == {"window", "brief"}

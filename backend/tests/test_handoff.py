"""Shift handoff note (Tier 2 item 7): who is on shift, when it changes, and what the next caretaker sees."""
from datetime import datetime

import pytest
from fastapi.testclient import TestClient

from app.caretaker import router as caretaker
from app.data import store
from app.main import app


def at(hour: int, minute: int = 0) -> datetime:
    return datetime(2026, 12, 5, hour, minute, tzinfo=store.tz())


@pytest.mark.parametrize("hour, minute, who, change", [
    (6, 59, "lena", "16:00"), (7, 0, "lena", "16:00"), (15, 59, "lena", "16:00"),
    (16, 0, "rosa", "22:00"), (21, 59, "rosa", "22:00"), (22, 0, "lena", "16:00"),
])
def test_on_shift_and_next_change(hour, minute, who, change):
    store.reset(at(12))
    assert (store.on_shift(at(hour, minute)), store.next_change(at(hour, minute))) == (who, change)


def test_handoff_shows_for_an_hour_after_each_change():
    store.reset(at(12))
    times = [(15, 59), (16, 0), (16, 59), (17, 0), (21, 59), (22, 0), (22, 59), (23, 0)]
    assert [t for t in times if caretaker._handoff(at(*t))] == [(16, 0), (16, 59), (22, 0), (22, 59)]
    assert caretaker._handoff(at(16, 30))["from"] == "lena" and caretaker._handoff(at(16, 30))["to"] == "rosa"


def test_summary_counts_doses_and_calls():
    store.reset(at(12))
    vitamin, pill = (i["id"] for i in store.schedule_items() if i.get("med_id") in ("vitamin", "bp"))
    store.STATE["dose_reports"][("2026-12-05", vitamin)] = {"status": "taken"}
    store.STATE["dose_reports"][("2026-12-05", pill)] = {"status": "missed"}
    summary = caretaker._summary(at(16, 10))
    assert summary[0] == "Meds: 1 of 2 taken so far, missed: Blood pressure pill"  # donepezil at 8 pm isn't due
    assert summary[1] == "Calls: Sam at 10:15 am"
    assert summary[-1] == "Next to call: Theo · Ask about his watch"


def test_note_reaches_the_next_shift_and_clears_on_reset(monkeypatch):
    store.reset(at(12))
    clock = [at(15, 30)]

    class Pinned(datetime):
        @classmethod
        def now(cls, tz=None):
            return clock[0]

    monkeypatch.setattr(caretaker, "datetime", Pinned)
    client = TestClient(app)
    assert client.post("/api/caretaker/session", json={"token": "lena", "pin": "0000"}).is_success
    assert client.post("/api/caretaker/handoff", json={"text": "He napped late."}).is_success
    assert client.get("/api/caretaker/today").json()["handoff"] is None  # 3:30 pm: no change yet
    assert client.get("/api/caretaker/today?preview=true").json()["handoff"]["note"] == "He napped late."
    clock[0] = at(16, 10)
    today = client.get("/api/caretaker/today").json()
    assert today["shift"] == {"on_shift": "rosa", "name": "Rosa", "next_change": "22:00"}
    assert (today["handoff"]["from"], today["handoff"]["to"], today["handoff"]["note"]) == ("lena", "rosa", "He napped late.")
    store.reset(at(16, 10))
    assert caretaker._handoff(at(16, 10))["note"] is None


def test_note_is_at_most_500_characters():
    store.reset()
    client = TestClient(app)
    assert client.post("/api/caretaker/session", json={"token": "rosa", "pin": "4444"}).is_success
    assert client.post("/api/caretaker/handoff", json={"text": "x" * 501}).status_code == 422
    assert client.post("/api/caretaker/handoff", json={"text": "   "}).status_code == 422

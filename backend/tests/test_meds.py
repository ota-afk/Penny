"""Meds in full (Tier 2 item 6): caretaker only, and the tablet's reminders follow add and stop."""
from datetime import datetime, timedelta

import pytest
from fastapi.testclient import TestClient

from app import events
from app.caretaker import router as caretaker
from app.data import store
from app.main import app

NEW_MED = {"rxnorm_name": "memantine 10 MG Oral Tablet", "short_name": "Memantine", "dose_text": "1 tablet",
           "times": ["09:00", "21:00"], "start_date": "2026-12-05"}


@pytest.fixture
def lena(monkeypatch):
    store.reset()
    monkeypatch.setattr(caretaker, "_rxnorm", lambda q: None)  # RxNorm "down": no real network in tests
    client = TestClient(app)
    assert client.post("/api/caretaker/session", json={"token": "lena", "pin": "0000"}).status_code == 200
    return client


def test_meds_need_a_caretaker():
    store.reset()
    assert TestClient(app).post("/api/meds/bp/stop").status_code == 401


def test_search_falls_back_to_the_local_list(lena):
    assert lena.get("/api/meds/search?q=donep").json() == [{"rxcui": None, "name": "Donepezil"}]


def test_added_med_gets_reminders_and_stopping_removes_them(lena):
    med = lena.post("/api/meds", json=NEW_MED).json()

    def reminders():
        return [i["time"] for i in lena.get("/api/schedule").json()["items"] if i.get("med_id") == med["id"]]

    assert reminders() == ["09:00", "21:00"]
    assert lena.post(f"/api/meds/{med['id']}/stop").json()["active"] is False
    assert reminders() == []


def test_unknown_med_field_is_rejected(lena):
    assert lena.patch("/api/meds/bp", json={"dose": "2 tablets"}).status_code == 422


def test_null_times_leave_the_reminder_intact(lena):
    before = lena.get("/api/schedule").json()
    assert lena.patch("/api/meds/bp", json={"times": None}).status_code == 422
    assert lena.get("/api/schedule").json() == before


def test_edit_keeps_taken_dose_and_its_reminder(lena, monkeypatch):
    morning = datetime.now(store.tz()).replace(hour=7, minute=0)
    store.STATE["now"] = morning
    vitamin = next(item for item in store.schedule_items() if item.get("med_id") == "vitamin")
    lena.post("/api/tablet/done", json={"schedule_item_id": vitamin["id"]}).raise_for_status()

    lena.patch("/api/meds/vitamin", json={"dose_text": "Test edit", "times": ["08:00", "21:00"]}).raise_for_status()
    morning_dose = next(item for item in store.schedule_items() if item.get("med_id") == "vitamin")
    assert morning_dose == vitamin
    assert vitamin["id"] in lena.get("/api/tablet/today").json()["done_item_ids"]

    alerts = []
    monkeypatch.setattr(events, "record_alert", alerts.append)
    events.check_schedule(morning.replace(hour=8, minute=31))
    assert alerts == []


def test_future_med_stays_off_tablet_until_start_date(lena, monkeypatch):
    today = datetime.now(store.tz()).replace(hour=7, minute=0)
    tomorrow = (today + timedelta(days=1)).date()
    store.STATE["now"] = today
    med = lena.post("/api/meds", json={**NEW_MED, "start_date": tomorrow.isoformat()}).json()
    reminder = next(item for item in store.schedule_items() if item.get("med_id") == med["id"])
    assert all(item["id"] != reminder["id"] for item in lena.get("/api/tablet/today").json()["items"])
    assert lena.post("/api/tablet/done", json={"schedule_item_id": reminder["id"]}).status_code == 404
    assert lena.post(f"/api/tablet/remind/{reminder['id']}").status_code == 404
    assert reminder in store.schedule_items(on=tomorrow)

    alerts = []
    monkeypatch.setattr(events, "record_alert", alerts.append)
    events.check_schedule(today.replace(hour=9, minute=31))
    assert all(med["short_name"] not in alert["message"] for alert in alerts)

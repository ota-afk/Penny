"""Meds in full (Tier 2 item 6): caretaker only, and the tablet's reminders follow add and stop."""
import pytest
from fastapi.testclient import TestClient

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

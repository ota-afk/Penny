"""Who visited today? (Tier 2 item 4): today's visits for the tablet, and a recall logged per kind."""
from datetime import datetime, timedelta

from fastapi.testclient import TestClient

from app.data import store
from app.main import app
from app.tablet import router as tablet

TABLET = {"X-Penny-Token": "tablet"}


def test_visits_lists_only_todays_visits(monkeypatch):
    now = datetime(2026, 12, 5, 15, 0, tzinfo=store.tz())
    store.reset(now)  # seed: Lena visited today at 8:00, Rosa yesterday, Sam called (not a visit) at 10:15

    class Pinned(datetime):
        @classmethod
        def now(cls, tz=None):
            return now

    monkeypatch.setattr(tablet, "datetime", Pinned)
    store.record_call({"id": "theo-visit", "person_id": "theo", "at": now - timedelta(minutes=5), "channel": "visit"})
    entries = TestClient(app).get("/api/tablet/visits").json()["entries"]
    assert [(e["name"], e["relation"], e["time"]) for e in entries] == [
        ("Theo", "your grandson", "2:55 pm"), ("Lena", "your daughter", "8:00 am")]


def test_visit_recall_is_logged_apart_and_never_scored():
    store.reset()
    now = datetime.now(store.tz())
    before = store.scores(now)
    client = TestClient(app)
    for person, result, kind in (("lena", "free", "call"), ("lena", "free", "visit"), ("sam", "miss", "visit")):
        assert client.post("/api/tablet/recall", json={"person_id": person, "result": result, "kind": kind},
                           headers=TABLET).is_success
    # The second visit answer on the same day is ignored, like a second call answer.
    assert [(r["kind"], r["person_id"]) for r in store.STATE["recall_results"]] == [("call", "lena"), ("visit", "lena")]
    assert store.scores(now) == before

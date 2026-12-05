"""Memory strength chart (Tier 2 item 2): GET /api/caretaker/history replays the event log."""
from datetime import datetime

from fastapi.testclient import TestClient

from app.data import store
from app.main import app

DEMO = datetime(2026, 12, 5, 15, 0)  # demo time: every seeded call and face card is in the past


def test_last_point_matches_the_scores_table():
    now = DEMO.replace(tzinfo=store.tz())
    store.reset(now)
    last = store.history(14, now)["points"][-1]
    for row in store.scores(now):
        if row["role"] == "family":
            assert round(last[row["name"]], 2) == row["strength"], row["name"]


def test_theo_is_lowest_at_the_end_of_the_demo_story():
    now = DEMO.replace(tzinfo=store.tz())
    store.reset(now)
    last = store.history(14, now)["points"][-1]
    assert last["Theo"] < last["Maya"] < last["Sam"]


def test_face_card_after_reset_moves_the_last_point():
    store.reset()  # real clock: record_facecard stamps the real time
    before = store.history(14)["points"][-1]["Theo"]
    store.record_facecard(store.person("theo"), "cued")
    assert store.history(14)["points"][-1]["Theo"] != before


def test_seven_days_gives_seven_points_oldest_first():
    store.reset()
    client = TestClient(app)
    assert client.post("/api/caretaker/session", json={"token": "lena", "pin": "0000"}).is_success
    body = client.get("/api/caretaker/history?days=7").json()
    dates = [p["date"] for p in body["points"]]
    assert len(dates) == 7 and dates == sorted(dates)
    assert body["people"] == [{"name": "Sam", "color": "#4E5C4B"}, {"name": "Maya", "color": "#A87D71"},
                              {"name": "Theo", "color": "#8A4F47"}]


def test_history_needs_a_caretaker():
    store.reset()
    assert TestClient(app).get("/api/caretaker/history").status_code == 401

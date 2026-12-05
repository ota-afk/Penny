"""seed.json reproduces the demo state table exactly (the rule in backend/app/data/AGENTS.md)."""
from datetime import datetime, timedelta

from app.data import store


def test_seed_matches_demo_state_table():
    # 3:00 pm: inside Theo's call window, after Sam's 10:15 call.
    now = datetime(2026, 12, 5, 15, 0, tzinfo=store.tz())
    seed = store.reset(now)
    got = {r["id"]: r for r in store.scores(now)}
    for pid, want in seed["demo_state"].items():
        if pid.startswith("_"):
            continue
        assert got[pid]["half_life"] == want["half_life"], pid
        assert got[pid]["strength"] == want["strength"], pid
        assert got[pid]["priority"] == want["priority"], pid
        assert got[pid]["label"] == want["label"], pid
    # Theo is the only person above 0.5, so he is the one Penny nudges.
    assert [r["id"] for r in store.scores(now) if r["priority"] > 0.5] == ["theo"]


def test_seeded_screened_calls_get_real_timestamps():
    now = datetime(2026, 12, 5, 15, 0, tzinfo=store.tz())
    store.reset(now)
    # seed.json says {"days_ago": 6}; the API must send a timestamp, like the live screener rows.
    assert store.STATE["screened_calls"][0]["at"] == (now - timedelta(days=6)).isoformat()


def test_seed_sql_has_every_history_row_and_replayed_half_life():
    import json

    from app.data.seed_sql import build_sql

    seed = json.loads(store.SEED_PATH.read_text())
    sql = build_sql()
    calls_insert = sql.split("INSERT INTO penny.demo.calls")[1].split(";")[0]
    cards_insert = sql.split("INSERT INTO penny.demo.facecard_results")[1].split(";")[0]
    assert calls_insert.count("\n  (") == len(seed["history"]["calls"])
    assert cards_insert.count("\n  (") == len(seed["history"]["facecards"])
    # Theo: 2.22 -> cued, free, miss, miss -> 1.332 (the plan's 1.33).
    assert "'theo', 'Theo', 'family', 'your grandson', 'sam', 'Theo, your grandson, loves fishing with you.', 1.332," in sql

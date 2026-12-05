"""Optional Databricks event mirror and pending-nudge pickup."""
import json
import os
from contextlib import contextmanager
from datetime import timezone

from databricks import sql

KEYS = ("DATABRICKS_HOST", "DATABRICKS_HTTP_PATH", "DATABRICKS_TOKEN")


def enabled() -> bool:
    return all(os.getenv(name) for name in KEYS)


@contextmanager
def cursor():
    with sql.connect(server_hostname=os.environ[KEYS[0]].removeprefix("https://").rstrip("/"),
                     http_path=os.environ[KEYS[1]], access_token=os.environ[KEYS[2]]) as connection:
        with connection.cursor() as cur:
            yield cur


def append_event(event: str, data: dict) -> None:
    with cursor() as cur:
        if event == "recap":
            common = {key: data[key] for key in ("person_id", "call_id", "topic", "at")}
            cur.execute(
                "INSERT INTO penny.demo.recaps (person_id, call_id, topic, created_at, mood, next_brief) "
                "VALUES (:person_id, :call_id, :topic, CAST(:at AS TIMESTAMP), :mood, :next_brief)",
                {**common, "mood": data["mood"], "next_brief": data["next_brief"]},
            )
            cur.execute(
                "INSERT INTO penny.demo.topics (person_id, call_id, topic, created_at) "
                "VALUES (:person_id, :call_id, :topic, CAST(:at AS TIMESTAMP))", common,
            )
        if event in ("call", "visit"):
            cur.execute(
                "MERGE INTO penny.demo.calls c USING (SELECT :call_id AS id, :person_id AS person_id, "
                ":channel AS channel, CAST(:at AS TIMESTAMP) AS ts) s ON c.id = s.id "
                "WHEN NOT MATCHED THEN INSERT (id, person_id, channel, status, started_at, ended_at) "
                "VALUES (s.id, s.person_id, s.channel, 'ended', s.ts, s.ts)",
                {key: data[key] for key in ("call_id", "person_id", "channel", "at")},
            )
        if event == "facecard_result":
            cur.execute(
                "INSERT INTO penny.demo.facecard_results (person_id, result, created_at) "
                "VALUES (:person, :result, CAST(:at AS TIMESTAMP))",
                {"person": data["person_id"], "result": data["result"], "at": data["at"]},
            )
            cur.execute("UPDATE penny.demo.people SET half_life = :half_life WHERE id = :person",
                        {"half_life": data["half_life"], "person": data["person_id"]})
        if event == "screened_call":
            cur.execute("INSERT INTO penny.demo.screened_calls (caller, category, summary, created_at) "
                        "VALUES (:caller, :category, :summary, CAST(:at AS TIMESTAMP))",
                        {k: data[k] for k in ("caller", "category", "summary", "at")})
        if event == "nudge" and data.get("warehouse_id"):
            cur.execute("UPDATE penny.demo.nudges SET status = :status WHERE id = :id AND status = 'sent'",
                        {"status": data["status"], "id": data["warehouse_id"]})
        cur.execute(
            "INSERT INTO penny.demo.events (event_type, person_id, payload, ts) "
            "VALUES (:type, :person, :payload, current_timestamp())",
            {"type": event, "person": data.get("person_id"), "payload": json.dumps(data)},
        )


def take_pending() -> list[dict]:
    with cursor() as cur:
        cur.execute(
            "SELECT id, person_id, window_start, window_end, brief, created_at FROM penny.demo.nudges "
            "WHERE status = 'pending' ORDER BY created_at LIMIT 25"
        )
        rows = cur.fetchall()
        for row in rows:
            cur.execute("UPDATE penny.demo.nudges SET status = 'sent' WHERE status = 'pending' AND id = :id",
                        {"id": row.id})
    return [{"id": row.id, "person_id": row.person_id, "window": f"{row.window_start}–{row.window_end}",
             "window_end": row.window_end, "brief": row.brief,
             "created_at": row.created_at.replace(tzinfo=row.created_at.tzinfo or timezone.utc)} for row in rows]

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
        if event == "facecard_result":
            cur.execute(
                "INSERT INTO penny.demo.facecard_results (person_id, result, created_at) "
                "VALUES (:person, :result, CAST(:at AS TIMESTAMP))",
                {"person": data["person_id"], "result": data["result"], "at": data["at"]},
            )
            cur.execute("UPDATE penny.demo.people SET half_life = :half_life WHERE id = :person",
                        {"half_life": data["half_life"], "person": data["person_id"]})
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

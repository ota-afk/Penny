# Databricks SQL Connector (Coder B)

Package: `databricks-sql-connector` 4.x (Context7 `/databricks/databricks-sql-python`; prototype ran 4.10.0). Import name: `from databricks import sql`.

## Connect, query, insert with named parameters
```python
import os
from databricks import sql

def connect():
    return sql.connect(
        server_hostname=os.environ["DATABRICKS_HOST"].removeprefix("https://"),
        http_path=os.environ["DATABRICKS_HTTP_PATH"],          # SQL warehouse → Connection details
        access_token=os.environ["DATABRICKS_TOKEN"],
    )

with connect() as conn, conn.cursor() as cur:
    cur.execute("SELECT name, strength, priority FROM penny.demo.v_priority ORDER BY priority DESC")
    rows = cur.fetchall()                                      # Row objects: row.name, row.priority

    # Native named parameters (:name). The dict must have exactly one key per marker.
    cur.execute(
        "INSERT INTO penny.demo.events (type, person_id, created_at) VALUES (:type, :pid, current_timestamp())",
        {"type": "call_ended", "pid": "theo"},
    )
```

## Gotchas
- **Slow first query:** a stopped SQL warehouse takes tens of seconds to start. Never call Databricks inside a request the demo waits on; queue event inserts in the background (the prototype did) and keep the live app on its own store.
- **Host format:** `server_hostname` is the bare host (`dbc-xxxx.cloud.databricks.com`), no `https://`.
- **Parameters:** `:name` markers with a dict, or `?` with a list. Don't build SQL with f-strings from user input.
- Free Edition limits outbound internet, so the Job can't call our backend; it writes nudges to a table and the backend polls every 30 seconds.

Source: Context7 /databricks/databricks-sql-python; prototype ~/penny/backend/app/databricks_sink.py

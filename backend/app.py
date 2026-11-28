import os
import time
from datetime import datetime, timezone
from flask import Flask, jsonify, request
import psycopg
from psycopg.rows import dict_row

app = Flask(__name__)

VALID_SEVERITIES = {"low", "medium", "high", "critical"}
VALID_STATUSES = {"open", "resolved"}


def get_db_config():
    return {
        "host": os.environ.get("DATABASE_HOST", "db"),
        "port": int(os.environ.get("DATABASE_PORT", "5432")),
        "dbname": os.environ.get("DATABASE_NAME", "opsboard"),
        "user": os.environ.get("DATABASE_USER", "opsuser"),
        "password": os.environ.get("DATABASE_PASSWORD", "local-dev-password"),
    }


def get_db_connection():
    cfg = get_db_config()
    return psycopg.connect(
        host=cfg["host"],
        port=cfg["port"],
        dbname=cfg["dbname"],
        user=cfg["user"],
        password=cfg["password"],
        connect_timeout=5,
        row_factory=dict_row,
    )


def init_db(retries=5, delay=2):
    """Initialize the incidents table with basic retry handling for startup resilience."""
    for attempt in range(1, retries + 1):
        try:
            with get_db_connection() as conn:
                with conn.cursor() as cur:
                    cur.execute(
                        """
                        CREATE TABLE IF NOT EXISTS incidents (
                            id SERIAL PRIMARY KEY,
                            title VARCHAR(200) NOT NULL,
                            service VARCHAR(100) NOT NULL,
                            severity VARCHAR(20) NOT NULL DEFAULT 'medium',
                            status VARCHAR(20) NOT NULL DEFAULT 'open',
                            created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
                        );
                        """
                    )
                conn.commit()
            return True
        except Exception:
            if attempt == retries:
                raise
            time.sleep(delay)
    return False


def serialize_incident(row):
    created_at = row.get("created_at")
    if isinstance(created_at, datetime):
        created_at = created_at.astimezone(timezone.utc).isoformat()
    return {
        "id": row["id"],
        "title": row["title"],
        "service": row["service"],
        "severity": row["severity"],
        "status": row["status"],
        "created_at": created_at,
    }


@app.get("/")
def home():
    return jsonify(
        service="cetc-opsboard-api",
        version=os.environ.get("APP_VERSION", "dev"),
        message="Hello from CETC OpsBoard",
    )


@app.get("/health")
def health():
    return jsonify(
        status="ok",
        service="cetc-opsboard-api",
        version=os.environ.get("APP_VERSION", "dev"),
    )


@app.get("/db-health")
def db_health():
    try:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute("SELECT 1 AS ok;")
                cur.fetchone()
        return jsonify(status="ok", database="connected"), 200
    except Exception as exc:
        return jsonify(status="error", database="unreachable", detail=str(exc)), 503


@app.get("/api/incidents")
def list_incidents():
    try:
        init_db(retries=2, delay=1)
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    SELECT id, title, service, severity, status, created_at
                    FROM incidents
                    ORDER BY created_at DESC, id DESC;
                    """
                )
                rows = cur.fetchall()
        return jsonify(incidents=[serialize_incident(r) for r in rows]), 200
    except Exception as exc:
        return jsonify(error="Failed to load incidents", detail=str(exc)), 500


@app.post("/api/incidents")
def create_incident():
    data = request.get_json(silent=True) or {}
    title = (data.get("title") or "").strip()
    service = (data.get("service") or "").strip()
    severity = (data.get("severity") or "medium").strip().lower()

    if not title:
        return jsonify(error="Field 'title' is required"), 400
    if not service:
        return jsonify(error="Field 'service' is required"), 400
    if severity not in VALID_SEVERITIES:
        return (
            jsonify(error=f"Field 'severity' must be one of: {', '.join(sorted(VALID_SEVERITIES))}"),
            400,
        )

    try:
        init_db(retries=2, delay=1)
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    INSERT INTO incidents (title, service, severity, status)
                    VALUES (%s, %s, %s, 'open')
                    RETURNING id, title, service, severity, status, created_at;
                    """,
                    (title, service, severity),
                )
                row = cur.fetchone()
            conn.commit()
        return jsonify(incident=serialize_incident(row)), 201
    except Exception as exc:
        return jsonify(error="Failed to create incident", detail=str(exc)), 500


@app.patch("/api/incidents/<int:incident_id>")
def update_incident(incident_id):
    data = request.get_json(silent=True) or {}
    new_status = (data.get("status") or "").strip().lower()
    if new_status not in VALID_STATUSES:
        return (
            jsonify(error=f"Field 'status' must be one of: {', '.join(sorted(VALID_STATUSES))}"),
            400,
        )

    try:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    """
                    UPDATE incidents
                    SET status = %s
                    WHERE id = %s
                    RETURNING id, title, service, severity, status, created_at;
                    """,
                    (new_status, incident_id),
                )
                row = cur.fetchone()
            conn.commit()
        if not row:
            return jsonify(error="Incident not found"), 404
        return jsonify(incident=serialize_incident(row)), 200
    except Exception as exc:
        return jsonify(error="Failed to update incident", detail=str(exc)), 500


@app.delete("/api/incidents/<int:incident_id>")
def delete_incident(incident_id):
    try:
        with get_db_connection() as conn:
            with conn.cursor() as cur:
                cur.execute(
                    "DELETE FROM incidents WHERE id = %s RETURNING id;",
                    (incident_id,),
                )
                row = cur.fetchone()
            conn.commit()
        if not row:
            return jsonify(error="Incident not found"), 404
        return jsonify(deleted=True, id=incident_id), 200
    except Exception as exc:
        return jsonify(error="Failed to delete incident", detail=str(exc)), 500


if __name__ == "__main__":
    app.run(host="0.0.0.0", port=5000)

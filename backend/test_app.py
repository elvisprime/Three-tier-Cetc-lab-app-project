from unittest.mock import MagicMock, patch
import app as opsboard_app


def test_home():
    client = opsboard_app.app.test_client()
    response = client.get("/")
    assert response.status_code == 200
    payload = response.get_json()
    assert payload["service"] == "cetc-opsboard-api"
    assert payload["message"] == "Hello from CETC OpsBoard"


def test_health():
    client = opsboard_app.app.test_client()
    response = client.get("/health")
    assert response.status_code == 200
    payload = response.get_json()
    assert payload["status"] == "ok"


def test_create_incident_validation_missing_title():
    client = opsboard_app.app.test_client()
    response = client.post("/api/incidents", json={"service": "payments-api"})
    assert response.status_code == 400
    assert "title" in response.get_json()["error"]


def test_create_incident_validation_invalid_severity():
    client = opsboard_app.app.test_client()
    response = client.post(
        "/api/incidents",
        json={"title": "High latency", "service": "gateway", "severity": "urgent"},
    )
    assert response.status_code == 400
    assert "severity" in response.get_json()["error"]


def test_update_incident_validation_invalid_status():
    client = opsboard_app.app.test_client()
    response = client.patch("/api/incidents/1", json={"status": "closed"})
    assert response.status_code == 400
    assert "status" in response.get_json()["error"]


def test_db_health_connected():
    mock_conn = MagicMock()
    mock_cursor = MagicMock()
    mock_cursor.fetchone.return_value = {"ok": 1}
    mock_conn.__enter__.return_value = mock_conn
    mock_conn.cursor.return_value.__enter__.return_value = mock_cursor

    with patch.object(opsboard_app, "get_db_connection", return_value=mock_conn):
        client = opsboard_app.app.test_client()
        response = client.get("/db-health")
        assert response.status_code == 200
        assert response.get_json()["database"] == "connected"


def test_db_health_unreachable():
    with patch.object(
        opsboard_app, "get_db_connection", side_effect=RuntimeError("connection refused")
    ):
        client = opsboard_app.app.test_client()
        response = client.get("/db-health")
        assert response.status_code == 503
        assert response.get_json()["database"] == "unreachable"

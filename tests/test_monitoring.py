"""Журнал и метрики не включают данные клиентов и произвольные URL."""

import logging

from fastapi import FastAPI
from fastapi.testclient import TestClient
from prometheus_client import CollectorRegistry, generate_latest

from backend.monitoring import HttpMetrics


def test_request_labels_and_logs(caplog):
    app = FastAPI()
    registry = CollectorRegistry()
    app.add_middleware(HttpMetrics, registry=registry)

    @app.get("/bookings/{booking_id}")
    def booking(booking_id: str):
        return {"id": booking_id}

    @app.get("/health")
    def health():
        return {"status": "ok"}

    with caplog.at_level(logging.INFO, logger="courtflow.http"), TestClient(app) as client:
        for i in range(2):
            assert client.get(f"/bookings/private-{i}?phone=leaked-phone").status_code == 200
        assert client.get("/private-path").status_code == 404
        assert client.get("/health").status_code == 200

    route = "/bookings/{booking_id}"
    labels = {"method": "GET", "route": route, "status": "200"}
    assert registry.get_sample_value("courtflow_http_requests_total", labels) == 2
    assert registry.get_sample_value("courtflow_http_request_duration_seconds_count", {"route": route}) == 2
    logs = "\n".join(r.message for r in caplog.records if r.name == "courtflow.http")
    assert registry.get_sample_value("courtflow_last_healthy_timestamp_seconds")
    assert route in logs
    assert "/health" not in logs
    for output in (logs, generate_latest(registry).decode()):
        assert "private" not in output
        assert "leaked" not in output


def test_unhandled_error_is_counted(caplog):
    app = FastAPI()
    registry = CollectorRegistry()
    app.add_middleware(HttpMetrics, registry=registry)

    @app.get("/broken")
    def broken():
        raise ValueError("private message")

    with TestClient(app, raise_server_exceptions=False) as client:
        assert client.get("/broken").status_code == 500
    assert registry.get_sample_value("courtflow_http_in_progress") == 0
    labels = {"method": "GET", "route": "/broken", "status": "500"}
    assert registry.get_sample_value("courtflow_http_requests_total", labels) == 1
    assert "status=500" in caplog.text
    assert "private message" not in caplog.text


def test_unknown_api_address_is_not_static(caplog):
    app = FastAPI(docs_url="/api/docs", openapi_url="/api/openapi.json")
    registry = CollectorRegistry()
    app.add_middleware(HttpMetrics, registry=registry)

    @app.get("/api/courts")
    def courts():
        return []

    with caplog.at_level(logging.INFO, logger="courtflow.http"), TestClient(app) as client:
        assert client.get("/api/private-nope?phone=leaked-phone").status_code == 404
        assert client.post("/api/courts/private-id").status_code == 404
        assert client.get("/styles-private.css").status_code == 404
        assert client.get("/api/docs").status_code == 200

    def count(route, status):
        labels = {"method": "GET", "route": route, "status": status}
        return registry.get_sample_value("courtflow_http_requests_total", labels)

    assert count("unknown", "404") == 1
    assert count("static", "404") == 1
    assert count("docs", "200") == 1
    assert registry.get_sample_value(
        "courtflow_http_requests_total", {"method": "POST", "route": "unknown", "status": "404"}
    )
    assert "route=unknown status=404" in caplog.text
    for output in (caplog.text, generate_latest(registry).decode()):
        assert "private" not in output
        assert "leaked" not in output

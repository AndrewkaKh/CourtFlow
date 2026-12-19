"""Локальный запуск: python run.py"""

import os

import uvicorn
from prometheus_client import REGISTRY, start_http_server

from backend.config import load_settings
from backend.main import create_app
from backend.monitoring import HttpMetrics

if __name__ == "__main__":
    settings = load_settings()
    print(f"\n  CourtFlow: {settings.public_url}  (оплата: {settings.payment_provider})")
    print(f"  API-документация: {settings.public_url}/api/docs\n")
    app = create_app(settings)
    metrics_port = os.getenv("METRICS_PORT")
    if metrics_port:
        app.add_middleware(HttpMetrics, registry=REGISTRY)
        start_http_server(int(metrics_port))
    uvicorn.run(app, host=settings.host, port=settings.port, log_level="info", access_log=not metrics_port)

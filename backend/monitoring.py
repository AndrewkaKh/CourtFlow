"""Метрики и журнал HTTP без параметров запроса, идентификаторов и контактов."""

import logging
from time import perf_counter

from fastapi.routing import APIRoute
from prometheus_client import CollectorRegistry, Counter, Gauge, Histogram
from starlette.types import ASGIApp, Message, Receive, Scope, Send

log = logging.getLogger("courtflow.http")
METHODS = {"GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS", "HEAD"}


# Страницы документации API: у них нет шаблона FastAPI, но адреса постоянные.
DOCS = {"/api/docs", "/api/openapi.json"}


def route_label(scope: Scope) -> str:
    """Шаблон маршрута вместо адреса: в метку не попадают идентификаторы и произвольные URL."""
    # После маршрутизации доступен шаблон FastAPI. У статики шаблона нет.
    endpoint = scope.get("route")
    if isinstance(endpoint, APIRoute):
        return endpoint.path
    path = scope.get("path", "")
    if path in DOCS:
        return "docs"
    # Несуществующий адрес API — не статика: иначе ошибки API прячутся среди файлов сайта.
    if path == "/api" or path.startswith("/api/"):
        return "unknown"
    return "static"


class HttpMetrics:
    def __init__(self, app: ASGIApp, registry: CollectorRegistry):
        self.app = app
        self.requests = Counter(
            "courtflow_http_requests", "Completed HTTP requests", ["method", "route", "status"], registry=registry
        )
        self.duration = Histogram(
            "courtflow_http_request_duration_seconds", "HTTP response time", ["route"], registry=registry
        )
        self.last_healthy = Gauge(
            "courtflow_last_healthy_timestamp_seconds", "Last successful /health check", registry=registry
        )
        self.active = Gauge("courtflow_http_in_progress", "Active HTTP requests", registry=registry)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        status = 500

        async def capture_status(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
            await send(message)

        start = perf_counter()
        self.active.inc()
        try:
            await self.app(scope, receive, capture_status)
        finally:
            self.active.dec()
            elapsed = perf_counter() - start
            route = route_label(scope)
            method = scope["method"] if scope["method"] in METHODS else "OTHER"
            self.requests.labels(method, route, str(status)).inc()
            self.duration.labels(route).observe(elapsed)
            if route == "/health" and status == 200:
                self.last_healthy.set_to_current_time()
            else:
                log.log(
                    logging.ERROR if status >= 500 else logging.INFO,
                    "http method=%s route=%s status=%s duration_ms=%.1f",
                    method,
                    route,
                    status,
                    elapsed * 1000,
                )

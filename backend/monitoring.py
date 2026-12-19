"""Метрики и журнал HTTP без параметров запроса, идентификаторов и контактов."""

import logging
from time import perf_counter

from fastapi.routing import APIRoute
from prometheus_client import CollectorRegistry, Counter, Gauge, Histogram
from starlette.types import ASGIApp, Message, Receive, Scope, Send

log = logging.getLogger("courtflow.http")
METHODS = {"GET", "POST", "PUT", "DELETE", "PATCH", "OPTIONS", "HEAD"}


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
            # После маршрутизации доступен шаблон FastAPI. У статики нет шаблона.
            endpoint = scope.get("route")
            route = endpoint.path if isinstance(endpoint, APIRoute) else "static"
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

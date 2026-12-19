"""Сборка приложения: API + статика фронтенда."""

from __future__ import annotations

import logging

import psycopg
from fastapi import FastAPI, Request, Response
from fastapi.staticfiles import StaticFiles

from . import pricing
from .accounts import RateLimiter
from .config import Settings, load_settings
from .courts import load_catalog
from .db import connect
from .payments import make_provider
from .routes.admin import router as admin_router
from .routes.api import router as api_router
from .routes.auth import router as auth_router


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or load_settings()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")

    app = FastAPI(title="CourtFlow", version="0.1.0", docs_url="/api/docs", redoc_url=None)
    app.state.settings = settings
    app.state.provider = make_provider(settings)
    app.state.rate_limiter = RateLimiter()
    app.state.default_catalog = load_catalog(settings.courts_file)
    # Цены из админки читаются из базы при запуске: таблицы к этому моменту созданы миграциями.
    conn = connect(settings.database_url)
    try:
        app.state.catalog = pricing.apply(app.state.default_catalog, pricing.load(conn))
    finally:
        conn.close()

    app.include_router(api_router)
    app.include_router(admin_router)
    app.include_router(auth_router)

    @app.get("/health", include_in_schema=False)
    def health(response: Response):
        """Жив ли сайт: сервер отвечает и база доступна. Для проверок после запуска и мониторинга."""
        try:
            conn = connect(settings.database_url)
            try:
                conn.execute("SELECT 1")
            finally:
                conn.close()
        except psycopg.Error:
            response.status_code = 503
            return {"status": "unavailable", "version": settings.app_version}
        return {"status": "ok", "version": settings.app_version}

    @app.middleware("http")
    async def revalidate_static(request: Request, call_next):
        response = await call_next(request)
        if not request.url.path.startswith("/api/"):
            response.headers.setdefault("Cache-Control", "no-cache")
        return response

    # Статика подключается последней, чтобы не перекрывать /api.
    app.mount("/", StaticFiles(directory=settings.frontend_dir, html=True), name="frontend")
    return app

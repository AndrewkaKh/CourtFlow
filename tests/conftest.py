"""Общая подготовка тестов: отдельная база PostgreSQL со схемой из миграций.

Нужна запущенная база: docker compose up -d db
Другой адрес — переменная TEST_DATABASE_URL (имя базы должно кончаться на _test).
"""

import os

import psycopg
import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from psycopg import sql
from psycopg.conninfo import conninfo_to_dict, make_conninfo

from backend.config import ROOT, load_settings
from backend.main import create_app

TEST_DATABASE_URL = os.environ.get(
    "TEST_DATABASE_URL", "postgresql://courtflow:courtflow@127.0.0.1:5433/courtflow_test"
)


def alembic_config(database_url: str) -> Config:
    cfg = Config(str(ROOT / "alembic.ini"))
    cfg.set_main_option("script_location", str(ROOT / "migrations"))
    cfg.set_main_option("sqlalchemy.url", database_url.replace("%", "%%"))
    return cfg


@pytest.fixture(scope="session")
def database_url() -> str:
    name = str(conninfo_to_dict(TEST_DATABASE_URL)["dbname"])
    # Тесты очищают таблицы: рабочую базу сюда подставить нельзя.
    assert name.endswith("_test"), "Тестовая база должна называться *_test"
    with psycopg.connect(make_conninfo(TEST_DATABASE_URL, dbname="postgres"), autocommit=True) as admin:
        if not admin.execute("SELECT 1 FROM pg_database WHERE datname = %s", (name,)).fetchone():
            admin.execute(sql.SQL("CREATE DATABASE {}").format(sql.Identifier(name)))
    command.upgrade(alembic_config(TEST_DATABASE_URL), "head")
    return TEST_DATABASE_URL


def make_client(database_url: str, admin_password: str = "", **extra) -> TestClient:
    values = dict(
        database_url=database_url,
        payment_provider="mock",
        demo_seed=False,
        admin_password=admin_password,
        # Настройки входа из .env разработчика на тесты не влияют.
        public_url="http://127.0.0.1:8000",
        telegram_login_bot_token="",
        dev_login=False,
    )
    values.update(extra)
    settings = load_settings(**values)
    return TestClient(create_app(settings))


@pytest.fixture()
def clean_db(database_url) -> str:
    """Пустые таблицы перед каждым тестом."""
    with psycopg.connect(database_url, autocommit=True) as conn:
        conn.execute(
            "TRUNCATE bookings, seeded_dates, pricing, users, sessions, login_attempts, telegram_login_uses "
            "RESTART IDENTITY CASCADE"
        )
    return database_url


@pytest.fixture()
def client(clean_db):
    with make_client(clean_db) as c:
        yield c

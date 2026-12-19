"""Миграции откатываются до пустой базы и применяются снова."""

import psycopg
from alembic import command

from .conftest import alembic_config


def tables(database_url):
    with psycopg.connect(database_url) as conn:
        rows = conn.execute("SELECT tablename FROM pg_tables WHERE schemaname = 'public'").fetchall()
    return {r[0] for r in rows}


def test_migrations_down_and_up(database_url):
    cfg = alembic_config(database_url)
    command.downgrade(cfg, "base")
    assert tables(database_url) == {"alembic_version"}
    command.upgrade(cfg, "head")
    assert {
        "bookings",
        "seeded_dates",
        "pricing",
        "users",
        "sessions",
        "login_attempts",
        "telegram_login_uses",
    } <= tables(database_url)

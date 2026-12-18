"""Цены, которые менеджер меняет в админке. Хранятся в базе поверх data/courts.json."""
from __future__ import annotations

from datetime import datetime

import psycopg
from psycopg.types.json import Jsonb

from .courts import Catalog, normalize_peak
from .schedule import utcnow


def load(conn: psycopg.Connection) -> dict | None:
    row = conn.execute("SELECT data, updated_at FROM pricing WHERE id=1").fetchone()
    if not row:
        return None
    return {**row["data"], "updated_at": row["updated_at"]}


def apply(default: Catalog, stored: dict | None) -> Catalog:
    """Тарифы из базы поверх справочника. Тариф, которого нет в базе
    (добавили в courts.json позже), остаётся с ценой из справочника."""
    if not stored:
        return default
    tariffs = {k: stored["tariffs"].get(k, v) for k, v in default.raw["tariffs"].items()}
    return default.with_pricing(tariffs, normalize_peak(stored["peak"], default.open_hour, default.close_hour))


def save(conn: psycopg.Connection, tariffs: dict, peak: dict) -> datetime:
    updated_at = utcnow()
    conn.execute(
        "INSERT INTO pricing (id, data, updated_at) VALUES (1, %s, %s) "
        "ON CONFLICT(id) DO UPDATE SET data=excluded.data, updated_at=excluded.updated_at",
        (Jsonb({"tariffs": tariffs, "peak": peak}), updated_at),
    )
    return updated_at


def clear(conn: psycopg.Connection) -> None:
    conn.execute("DELETE FROM pricing WHERE id=1")

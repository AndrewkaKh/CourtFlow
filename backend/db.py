"""PostgreSQL: подключение.

Схему создают миграции Alembic (папка migrations, команда `alembic upgrade head`).
Защита от двойной брони — на уровне базы: частичный уникальный индекс
не даёт создать две активные брони (pending или paid) на один корт и час.
"""

from __future__ import annotations

from typing import Any

import psycopg
from psycopg.rows import dict_row

# Соединение, которое отдаёт строки словарями: row["status"].
Conn = psycopg.Connection[dict[str, Any]]


def connect(database_url: str) -> Conn:
    # autocommit: каждое выражение — отдельная транзакция, как было с SQLite.
    # Время в сессии — UTC, чтобы timestamptz читались одинаково на любом сервере.
    return psycopg.connect(
        database_url,
        autocommit=True,
        row_factory=dict_row,
        options="-c timezone=UTC",
        connect_timeout=5,
    )

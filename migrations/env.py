"""Запуск миграций Alembic. Схема описана SQL-выражениями в versions/, моделей ORM в проекте нет."""

from __future__ import annotations

from alembic import context
from sqlalchemy import create_engine, pool

from backend.config import load_settings

# Адрес можно передать явно (так делают тесты), иначе — DATABASE_URL из окружения или .env.
url = context.config.get_main_option("sqlalchemy.url") or load_settings().database_url
# SQLAlchemy нужно назвать драйвер: в проекте это psycopg 3.
if url.startswith("postgresql://"):
    url = "postgresql+psycopg://" + url[len("postgresql://") :]

if context.is_offline_mode():
    context.configure(url=url, literal_binds=True)
    with context.begin_transaction():
        context.run_migrations()
else:
    engine = create_engine(url, poolclass=pool.NullPool)
    with engine.connect() as connection:
        context.configure(connection=connection)
        with context.begin_transaction():
            context.run_migrations()
    engine.dispose()

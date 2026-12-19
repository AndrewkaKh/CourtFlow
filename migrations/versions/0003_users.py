"""Аккаунты и сессии: вход через Telegram, как в турнирной платформе. Бронь может знать своего пользователя.

Revision ID: 0003
Revises: 0002
"""

from alembic import op

revision = "0003"
down_revision = "0002"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Имена таблиц и столбцов — как в платформе, чтобы при объединении аккаунты совпали:
    # человека находят по номеру в Telegram, а не по имени.
    op.execute(
        """
        CREATE TABLE users (
            id             BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            telegram_id    BIGINT UNIQUE,
            first_name     TEXT NOT NULL
                           CONSTRAINT users_first_name_not_blank CHECK (btrim(first_name) <> ''),
            last_name      TEXT NOT NULL DEFAULT '',
            phone          TEXT,                    -- подставляются в форму брони
            email          TEXT,
            pd_consent_at  TIMESTAMPTZ,             -- когда дано согласие на обработку данных
            created_at     TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        """
    )
    op.execute(
        """
        CREATE TABLE sessions (
            id            BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            user_id       BIGINT NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
            token_hash    TEXT NOT NULL UNIQUE,     -- сам токен в базе не хранится
            created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
            expires_at    TIMESTAMPTZ NOT NULL,
            revoked_at    TIMESTAMPTZ,
            login_method  TEXT                      -- widget | dev
        )
        """
    )
    op.execute("CREATE INDEX sessions_by_user ON sessions (user_id)")
    # Одна попытка входа: одноразовая метка браузера, который нажал «Войти».
    op.execute(
        """
        CREATE TABLE login_attempts (
            id           BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
            state_hash   TEXT NOT NULL UNIQUE,
            created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
            expires_at   TIMESTAMPTZ NOT NULL,
            consumed_at  TIMESTAMPTZ
        )
        """
    )
    # Подтверждение от Telegram, по которому уже вошли: второй раз по нему не войти.
    op.execute(
        """
        CREATE TABLE telegram_login_uses (
            auth_hash  TEXT PRIMARY KEY,
            used_at    TIMESTAMPTZ NOT NULL DEFAULT now()
        )
        """
    )
    # Пусто у броней гостей и демо-занятости: вход для брони не обязателен.
    op.execute("ALTER TABLE bookings ADD COLUMN user_id BIGINT REFERENCES users (id) ON DELETE SET NULL")
    op.execute("CREATE INDEX bookings_by_user ON bookings (user_id) WHERE user_id IS NOT NULL")


def downgrade() -> None:
    op.execute("DROP INDEX bookings_by_user")
    op.execute("ALTER TABLE bookings DROP COLUMN user_id")
    op.execute("DROP TABLE telegram_login_uses")
    op.execute("DROP TABLE login_attempts")
    op.execute("DROP TABLE sessions")
    op.execute("DROP TABLE users")

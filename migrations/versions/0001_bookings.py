"""Брони и отметки демо-занятости: та же схема, что была в SQLite, с типами PostgreSQL.

Revision ID: 0001
Revises:
"""

from alembic import op

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE bookings (
            id          TEXT PRIMARY KEY,
            code        TEXT NOT NULL,
            court_id    TEXT NOT NULL,
            date        DATE NOT NULL,             -- день по времени клуба
            hour        INTEGER NOT NULL,          -- час начала, слот = 1 час
            status      TEXT NOT NULL
                        CONSTRAINT bookings_status_known
                        CHECK (status IN ('pending', 'paid', 'cancelled', 'expired')),
            source      TEXT NOT NULL DEFAULT 'web',   -- web | seed (демо-занятость)
            name        TEXT,
            phone       TEXT,
            email       TEXT,
            amount      INTEGER NOT NULL DEFAULT 0,    -- рубли
            payment_id  TEXT,
            hold_until  TIMESTAMPTZ,               -- до какого момента слот удерживается на оплату
            created_at  TIMESTAMPTZ NOT NULL,
            paid_at     TIMESTAMPTZ
        )
        """
    )
    # Защита от двойной брони: на один корт и час — не больше одной активной брони.
    op.execute(
        """
        CREATE UNIQUE INDEX one_active_booking_per_slot
            ON bookings (court_id, date, hour)
            WHERE status IN ('pending', 'paid')
        """
    )
    op.execute("CREATE INDEX bookings_by_date ON bookings (date)")
    op.execute("CREATE INDEX bookings_by_payment ON bookings (payment_id)")
    op.execute("CREATE TABLE seeded_dates (date DATE PRIMARY KEY)")


def downgrade() -> None:
    op.execute("DROP TABLE seeded_dates")
    op.execute("DROP TABLE bookings")

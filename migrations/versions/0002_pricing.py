"""Цены, которые менеджер задал в админке, поверх data/courts.json.

Revision ID: 0002
Revises: 0001
"""

from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute(
        """
        CREATE TABLE pricing (
            id          INTEGER PRIMARY KEY
                        CONSTRAINT pricing_single_row CHECK (id = 1),   -- всегда одна строка
            data        JSONB NOT NULL,   -- {"tariffs": {...}, "peak": {"weekdays": [...], "weekends": [...]}}
            updated_at  TIMESTAMPTZ NOT NULL
        )
        """
    )


def downgrade() -> None:
    op.execute("DROP TABLE pricing")

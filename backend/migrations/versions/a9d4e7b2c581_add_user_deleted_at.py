"""add users.deleted_at (account deletion by anonymization)

Revision ID: a9d4e7b2c581
Revises: f7b2c5e80d39
Create Date: 2026-11-08 21:00:00.000000

Only ADDS a nullable column: existing rows get NULL (= not deleted),
so it is safe on a database that already holds data.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "a9d4e7b2c581"
down_revision: Union[str, Sequence[str], None] = "f7b2c5e80d39"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column("users", sa.Column("deleted_at", sa.DateTime(timezone=True), nullable=True))


def downgrade() -> None:
    op.drop_column("users", "deleted_at")
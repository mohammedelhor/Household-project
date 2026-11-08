"""one owner per household, enforced by the database

Revision ID: f7b2c5e80d39
Revises: e6a3b9d14c27
Create Date: 2026-11-08 10:00:00.000000

WHY
---
The service already keeps exactly one owner (ownership moves only by
transfer, the old owner is demoted first). This partial unique index makes the
DATABASE refuse a second owner too, so a future bug or a hand-written
UPDATE cannot break the rule.

It only ADDS an index. If a database somehow already holds a household with
two owners, creating the index fails (loudly, changing nothing): fix those
rows first. The check is:
    SELECT household_id FROM household_members
    WHERE role = 'owner' GROUP BY household_id HAVING count(*) > 1;
"""
from typing import Sequence, Union

from alembic import op


revision: str = "f7b2c5e80d39"
down_revision: Union[str, Sequence[str], None] = "e6a3b9d14c27"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_index(
        "uq_one_owner_per_household",
        "household_members",
        ["household_id"],
        unique=True,
        postgresql_where="role = 'owner'",
    )


def downgrade() -> None:
    op.drop_index("uq_one_owner_per_household", table_name="household_members")
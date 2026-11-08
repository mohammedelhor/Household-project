"""add household archiving and the membership event history

Revision ID: e6a3b9d14c27
Revises: c4d8f2a61b73
Create Date: 2026-11-07 14:00:00.000000

WHY
---
1. `households.archived_at`: a household whose last member left is archived,
   never deleted (the data layer learns from its history).
2. `household_membership_events`: who joined, left or changed role, kept
   forever. `household_members` stays "who belongs right now" (a row means
   access), so no permission query has to change.

This migration only ADDS: it changes no existing constraint and no existing
row, so it is safe to run on a database that already holds data.

AFTER running it on a database, run `scripts/setup_roles.py <env> --apply`
once more: it makes the new table insert-only for the API's role (the table is
listed in APPEND_ONLY there). Until then the API role could still update it.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = "e6a3b9d14c27"
down_revision: Union[str, Sequence[str], None] = "c4d8f2a61b73"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.add_column(
        "households",
        sa.Column("archived_at", sa.DateTime(timezone=True), nullable=True),
    )

    op.create_table(
        "household_membership_events",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("household_id", sa.Integer(), nullable=False),
        sa.Column("user_id", sa.Integer(), nullable=True),
        sa.Column("actor_user_id", sa.Integer(), nullable=True),
        sa.Column("event_type", sa.String(length=30), nullable=False),
        sa.Column("role", sa.String(length=20), nullable=True),
        sa.Column(
            "occurred_at",
            sa.DateTime(timezone=True),
            server_default=sa.text("now()"),
            nullable=False,
        ),
        sa.CheckConstraint(
            "event_type IN ('created', 'added', 'role_changed', 'removed', "
            "'left', 'ownership_transferred', 'archived')",
            name="ck_household_membership_event_type",
        ),
        sa.CheckConstraint(
            "role IS NULL OR role IN ('owner', 'admin', 'member')",
            name="ck_household_membership_event_role",
        ),
        sa.ForeignKeyConstraint(["household_id"], ["households.id"]),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="SET NULL"),
        sa.ForeignKeyConstraint(["actor_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_household_membership_events_household_id_occurred_at",
        "household_membership_events",
        ["household_id", "occurred_at"],
    )
    op.create_index(
        "ix_household_membership_events_user_id_occurred_at",
        "household_membership_events",
        ["user_id", "occurred_at"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_household_membership_events_user_id_occurred_at",
        table_name="household_membership_events",
    )
    op.drop_index(
        "ix_household_membership_events_household_id_occurred_at",
        table_name="household_membership_events",
    )
    op.drop_table("household_membership_events")
    op.drop_column("households", "archived_at")
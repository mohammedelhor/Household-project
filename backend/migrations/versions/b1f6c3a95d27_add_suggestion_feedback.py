"""add suggestion_feedback (people can dismiss a suggestion)

Revision ID: b1f6c3a95d27
Revises: a9d4e7b2c581
Create Date: 2026-11-12 12:00:00.000000

WHY
---
A person can tell us a suggestion is not needed ("not now", "never", "bought it
elsewhere"). Those answers are stored in a NEW table, one row per answer, and
are never edited (the newest row for a scope and product wins). See
SuggestionFeedback in backend/app/db/models.py.

This only CREATES a table, so it is safe on a database that already holds data.

AFTER RUNNING IT ON A DATABASE, re-run scripts/setup_roles.py for that
environment: the table is listed there as append-only, so the API role gets only
SELECT and INSERT on it.
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = "b1f6c3a95d27"
down_revision: Union[str, Sequence[str], None] = "a9d4e7b2c581"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "suggestion_feedback",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("scope_user_id", sa.Integer(), nullable=True),
        sa.Column("scope_household_id", sa.Integer(), nullable=True),
        sa.Column("product_id", sa.Integer(), nullable=False),
        sa.Column("action", sa.String(length=20), nullable=False),
        sa.Column("snooze_until", sa.DateTime(timezone=True), nullable=True),
        sa.Column("actor_user_id", sa.Integer(), nullable=True),
        sa.Column("occurred_at", sa.DateTime(timezone=True), server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint(
            """
            (scope_user_id IS NOT NULL AND scope_household_id IS NULL)
            OR
            (scope_user_id IS NULL AND scope_household_id IS NOT NULL)
            """,
            name="ck_suggestion_feedback_exactly_one_scope",
        ),
        sa.CheckConstraint(
            "action IN ('snoozed', 'never', 'bought_elsewhere', 'resumed')",
            name="ck_suggestion_feedback_action",
        ),
        sa.CheckConstraint(
            """
            (action = 'snoozed' AND snooze_until IS NOT NULL)
            OR
            (action <> 'snoozed' AND snooze_until IS NULL)
            """,
            name="ck_suggestion_feedback_snooze_until",
        ),
        sa.ForeignKeyConstraint(["scope_user_id"], ["users.id"]),
        sa.ForeignKeyConstraint(["scope_household_id"], ["households.id"]),
        sa.ForeignKeyConstraint(["product_id"], ["products.id"]),
        sa.ForeignKeyConstraint(["actor_user_id"], ["users.id"], ondelete="SET NULL"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index("ix_suggestion_feedback_user_product", "suggestion_feedback",
                    ["scope_user_id", "product_id", "occurred_at"])
    op.create_index("ix_suggestion_feedback_household_product", "suggestion_feedback",
                    ["scope_household_id", "product_id", "occurred_at"])


def downgrade() -> None:
    op.drop_index("ix_suggestion_feedback_household_product", table_name="suggestion_feedback")
    op.drop_index("ix_suggestion_feedback_user_product", table_name="suggestion_feedback")
    op.drop_table("suggestion_feedback")
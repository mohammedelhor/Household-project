"""add product_translations and product_aliases (product names in other languages)

Revision ID: c9a41e7d2b58
Revises: b1f6c3a95d27
Create Date: 2026-11-24 15:30:00.000000

WHY
---
The app now shows product names in Arabic (and later other languages).
products.name stays the stable English key. Two NEW tables hold the rest:

  product_translations  one DISPLAY name per (product, language)
  product_aliases       extra SEARCH words for a product (one product per word)

This only CREATES tables, so it is safe on a database that already holds data.
Nothing is loaded here: the names come from a separate, re-runnable loader
script, so a migration never depends on a CSV file.

AFTER RUNNING IT ON A DATABASE, re-run scripts/setup_roles.py for that
environment so the API role gets SELECT on the new tables (read only).
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op


revision: str = "c9a41e7d2b58"
down_revision: Union[str, Sequence[str], None] = "b1f6c3a95d27"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "product_translations",
        sa.Column("product_id", sa.Integer(), nullable=False),
        sa.Column("language", sa.String(length=10), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("normalized_name", sa.String(length=200), nullable=False),
        sa.Column("verification", sa.String(length=20), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True),
                  server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("length(trim(name)) > 0",
                           name="ck_product_translation_name_not_empty"),
        sa.CheckConstraint("length(trim(normalized_name)) > 0",
                           name="ck_product_translation_normalized_not_empty"),
        sa.CheckConstraint("verification IN ('data', 'known', 'verified')",
                           name="ck_product_translation_verification"),
        sa.CheckConstraint("length(language) BETWEEN 2 AND 3 AND language = lower(language)",
                           name="ck_product_translation_language_code"),
        sa.ForeignKeyConstraint(["product_id"], ["products.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("product_id", "language"),
        sa.UniqueConstraint("language", "normalized_name",
                            name="uq_product_translation_lang_name"),
    )

    op.create_table(
        "product_aliases",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("product_id", sa.Integer(), nullable=False),
        sa.Column("language", sa.String(length=10), nullable=False),
        sa.Column("alias", sa.String(length=200), nullable=False),
        sa.Column("normalized_alias", sa.String(length=200), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True),
                  server_default=sa.text("now()"), nullable=False),
        sa.CheckConstraint("length(trim(alias)) > 0",
                           name="ck_product_alias_not_empty"),
        sa.CheckConstraint("length(trim(normalized_alias)) > 0",
                           name="ck_product_alias_normalized_not_empty"),
        sa.CheckConstraint("length(language) BETWEEN 2 AND 3 AND language = lower(language)",
                           name="ck_product_alias_language_code"),
        sa.ForeignKeyConstraint(["product_id"], ["products.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("language", "normalized_alias",
                            name="uq_product_alias_lang_normalized"),
    )
    # Looking up all aliases of one product (and the FK cascade) uses this.
    op.create_index("ix_product_aliases_product_id", "product_aliases", ["product_id"])


def downgrade() -> None:
    # Reverse order: the index, then aliases, then translations.
    op.drop_index("ix_product_aliases_product_id", table_name="product_aliases")
    op.drop_table("product_aliases")
    op.drop_table("product_translations")
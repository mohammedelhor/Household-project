"""Seed the shared product catalog from a reviewed CSV file.

WHY A CATALOG SEED
------------------
Suggestions are built from purchases, and purchases are recorded against
PRODUCTS. A search-first "Add item" screen only helps if the product the
person wants already exists: with an empty catalog everyone creates their own
"milk" / "Milk " / "full cream milk", and one product's history gets split
across duplicates (which weakens every suggestion). A reviewed starting
catalog prevents that.

THE FILE (data/reference/catalog_seed.csv)
------------------------------------------
Three columns: name, category, default_unit. It is plain reviewed data, kept
in Git, so a change to the catalog is a visible, reviewable change.

SAFE TO RUN AGAIN
-----------------
Products are matched by their NORMALIZED name (the same rule the API uses),
so running the seed twice creates nothing the second time, and a product a
user already created is never overwritten or duplicated.

This module only does the work; scripts/seed_catalog.py is the command line.
"""

from __future__ import annotations

import csv
from dataclasses import dataclass, field
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.app.core.units import normalize_unit
from backend.app.db.models import Product
from backend.app.services.product_service import normalize_product_name

EXPECTED_COLUMNS = ("name", "category", "default_unit")


class CatalogFileError(ValueError):
    """The seed file is malformed. The message says which line and why."""


@dataclass(frozen=True)
class CatalogRow:
    name: str
    category: str
    default_unit: str


@dataclass
class SeedResult:
    created: list[str] = field(default_factory=list)
    already_there: list[str] = field(default_factory=list)


def load_rows(path: Path) -> list[CatalogRow]:
    """Read and VALIDATE the whole file before anything touches a database.

    A half-valid file must never be half-applied, so every problem is found
    first (unknown unit, empty name, a name repeated inside the file).
    """
    # utf-8-sig: Excel on Windows may add a byte-order mark to the first cell.
    with path.open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        if tuple(reader.fieldnames or ()) != EXPECTED_COLUMNS:
            raise CatalogFileError(
                f"Expected columns {EXPECTED_COLUMNS}, found {tuple(reader.fieldnames or ())}."
            )
        rows: list[CatalogRow] = []
        seen: dict[str, int] = {}
        for line_number, raw in enumerate(reader, start=2):  # line 1 is the header
            name = (raw["name"] or "").strip()
            category = (raw["category"] or "").strip()
            unit = (raw["default_unit"] or "").strip()
            if not name or not category or not unit:
                raise CatalogFileError(f"Line {line_number}: name, category and default_unit are all required.")
            try:
                unit = normalize_unit(unit)
            except ValueError as exc:
                raise CatalogFileError(f"Line {line_number}: {exc}") from exc
            key = normalize_product_name(name)
            if key in seen:
                raise CatalogFileError(
                    f"Line {line_number}: '{name}' repeats line {seen[key]} (same normalized name)."
                )
            seen[key] = line_number
            rows.append(CatalogRow(name=name, category=category, default_unit=unit))
    return rows


def seed_catalog(db: Session, rows: list[CatalogRow], *, apply: bool) -> SeedResult:
    """Create the products that do not exist yet.

    apply=False is a DRY RUN: it only reports what would be created and
    writes nothing. The caller commits (or rolls back) the transaction.

    WHY ONE BATCH, NOT create_product() PER ROW
    -------------------------------------------
    create_product() costs about four network round trips per product (check,
    savepoint, insert, release). Against a cloud database that is a few hundred
    milliseconds each, so 272 products took minutes and looked frozen. Here the
    existence check was already done in ONE query above, so all new products
    are added together and sent with ONE flush (SQLAlchemy batches the INSERTs).
    The file was already validated by load_rows (units, names, no duplicates),
    and the UNIQUE constraint is still the final guard: if someone created one
    of these names a moment ago, the flush fails as a whole and nothing is
    half-written; just run the script again.
    """
    existing = set(db.scalars(select(Product.normalized_name)).all())
    result = SeedResult()
    new_products: list[Product] = []
    for row in rows:
        key = normalize_product_name(row.name)
        if key in existing:
            result.already_there.append(row.name)
            continue
        result.created.append(row.name)
        new_products.append(
            Product(
                name=row.name,
                normalized_name=key,
                default_unit=row.default_unit,
                category=row.category,
            )
        )
    if apply and new_products:
        db.add_all(new_products)
        db.flush()
    return result
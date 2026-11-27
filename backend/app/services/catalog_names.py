"""Load Arabic display names and search aliases for catalog products.

WHERE THE NAMES COME FROM
-------------------------
data/reference/catalog_names_review.csv, one row per product. Each row carries
a STATUS saying how much we trust the Arabic name:

    data      backed by Open Food Facts counts          -> loaded
    known     a word nobody disputes (ملح, سكر)          -> loaded
    verified  confirmed by a native reviewer            -> loaded
    review    waiting for a reviewer                     -> NOT loaded
    pending   not researched yet                         -> NOT loaded
    hold      deliberately held back (dialect trap)      -> NOT loaded

Only the first three reach the database, so an unconfirmed guess can never be
shown to a user. When a reviewer confirms a name we change its status in the
CSV and run this loader again: it is SAFE TO RUN AGAIN (nothing is duplicated;
only what changed is written).

THE TWO TABLES
--------------
product_translations: ONE display name per (product, language), in correct
    spelling. `verification` copies the CSV status.
product_aliases: extra words people SEARCH with (عيران for لبن). Never shown.

An alias must lead to exactly ONE product, otherwise a search for it would be
ambiguous and purchase history could be attributed to the wrong product. This
module refuses any alias that equals another product's name or alias.

THE CSV IS THE SOURCE OF TRUTH for the products it loads: an alias deleted from
the CSV is deleted from the database on the next run. Products that are not
loaded (status review/pending/hold) are left exactly as they are.

This module only does the work; scripts/load_catalog_names.py is the command line.
"""

from __future__ import annotations

import csv
from collections import Counter
from dataclasses import dataclass, field
from pathlib import Path

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.app.core.names import normalize_arabic
from backend.app.db.models import Product, ProductAlias, ProductTranslation
from backend.app.services.product_service import normalize_product_name

LANGUAGE = "ar"
EXPECTED_COLUMNS = (
    "english_name",
    "category",
    "default_unit",
    "action",
    "ar_display",
    "ar_aliases",
    "status",
    "notes",
)
# Statuses that are trusted enough to reach the database.
LOADABLE_STATUSES = frozenset({"data", "known", "verified"})
ALL_STATUSES = LOADABLE_STATUSES | {"review", "pending", "hold"}
ALIAS_SEPARATOR = ";"
# How many problems an error message lists before saying "and N more".
MAX_PROBLEMS_SHOWN = 25


class CatalogNamesError(ValueError):
    """The names cannot be loaded. `problems` lists EVERY problem found, so the
    person fixes them in one pass instead of one run per error."""

    def __init__(self, problems: list[str]) -> None:
        self.problems = problems
        shown = problems[:MAX_PROBLEMS_SHOWN]
        extra = len(problems) - len(shown)
        text = "\n".join(shown)
        if extra > 0:
            text += f"\n... and {extra} more"
        super().__init__(text)


@dataclass(frozen=True)
class NameRow:
    """One loadable row (status data/known/verified), already cleaned."""

    line: int
    english_name: str
    display: str
    aliases: tuple[str, ...]
    status: str


@dataclass
class NamesFile:
    rows: list[NameRow]
    skipped: Counter  # status -> how many rows were NOT loaded because of it


@dataclass
class LoadResult:
    translations_created: list[str] = field(default_factory=list)
    translations_updated: list[str] = field(default_factory=list)
    translations_unchanged: int = 0
    aliases_added: int = 0
    aliases_updated: int = 0
    aliases_removed: int = 0
    aliases_unchanged: int = 0


# --------------------------------------------------------------------------
# Step 1: read and validate the FILE (no database involved)
# --------------------------------------------------------------------------
def load_name_rows(path: Path) -> NamesFile:
    """Read and validate the whole file before anything touches a database.

    Every problem is collected and reported together. Rows that are not
    loadable (review/pending/hold) are only counted, and are not checked for
    conflicts: they are not going into the database.
    """
    problems: list[str] = []
    rows: list[NameRow] = []
    skipped: Counter = Counter()
    seen_english: dict[str, int] = {}

    # utf-8-sig: Excel on Windows may add a byte-order mark to the first cell.
    with path.open(encoding="utf-8-sig", newline="") as handle:
        reader = csv.DictReader(handle)
        if tuple(reader.fieldnames or ()) != EXPECTED_COLUMNS:
            raise CatalogNamesError(
                [f"Expected columns {EXPECTED_COLUMNS}, found {tuple(reader.fieldnames or ())}."]
            )
        for line, raw in enumerate(reader, start=2):  # line 1 is the header
            # A comma too many/too few (a pasted line glued to the next one, a
            # missing trailing comma) shows up as a None key or None value.
            if None in raw or any(value is None for value in raw.values()):
                problems.append(f"Line {line}: wrong number of columns (a comma too many or too few).")
                continue

            english = raw["english_name"].strip()
            status = raw["status"].strip()
            if not english:
                problems.append(f"Line {line}: english_name is empty.")
                continue
            if status not in ALL_STATUSES:
                problems.append(f"Line {line} ({english}): unknown status '{status}'.")
                continue

            key = normalize_product_name(english)
            if key in seen_english:
                problems.append(f"Line {line}: '{english}' repeats line {seen_english[key]}.")
                continue
            seen_english[key] = line

            if status not in LOADABLE_STATUSES:
                skipped[status] += 1
                continue

            display = raw["ar_display"].strip()
            if not normalize_arabic(display):
                problems.append(f"Line {line} ({english}): status '{status}' needs an ar_display.")
                continue

            # Clean the aliases: strip, drop empties, drop duplicates inside
            # the row and any alias that is just the display name again.
            own_key = normalize_arabic(display)
            aliases: list[str] = []
            seen_alias: set[str] = {own_key}
            for alias in raw["ar_aliases"].split(ALIAS_SEPARATOR):
                alias = alias.strip()
                alias_key = normalize_arabic(alias)
                if not alias_key or alias_key in seen_alias:
                    continue
                seen_alias.add(alias_key)
                aliases.append(alias)

            rows.append(
                NameRow(
                    line=line,
                    english_name=english,
                    display=display,
                    aliases=tuple(aliases),
                    status=status,
                )
            )

    # Cross-row checks: every search word must lead to ONE product.
    owner_of: dict[str, tuple[str, str]] = {}  # normalized word -> (english name, "display"/"alias")
    for row in rows:
        words = [(row.display, "display")] + [(alias, "alias") for alias in row.aliases]
        for text, kind in words:
            key = normalize_arabic(text)
            if key in owner_of:
                other_name, other_kind = owner_of[key]
                problems.append(
                    f"Line {row.line}: {kind} '{text}' ({row.english_name}) collides with the "
                    f"{other_kind} of {other_name} (same search form)."
                )
            else:
                owner_of[key] = (row.english_name, kind)

    if problems:
        raise CatalogNamesError(problems)
    return NamesFile(rows=rows, skipped=skipped)


# --------------------------------------------------------------------------
# Step 2: compare with the DATABASE and write only what changed
# --------------------------------------------------------------------------
def load_names(db: Session, rows: list[NameRow], *, apply: bool) -> LoadResult:
    """Make the database match the loadable rows.

    apply=False is a DRY RUN: it computes the same report and writes nothing.
    The caller commits (or rolls back) the transaction.

    ALL-OR-NOTHING: every conflict is checked before the first write, and the
    writes happen in one transaction, so a problem never leaves a half-loaded
    catalog.
    """
    problems: list[str] = []

    # --- 1. Find each product. A missing one means the seed was not run. ---
    product_ids: dict[str, int] = {
        normalized: pid
        for pid, normalized in db.execute(select(Product.id, Product.normalized_name)).all()
    }
    pid_of: dict[str, int] = {}
    for row in rows:
        pid = product_ids.get(normalize_product_name(row.english_name))
        if pid is None:
            problems.append(
                f"Line {row.line}: product '{row.english_name}' is not in the database "
                f"(run scripts/seed_catalog.py first)."
            )
        else:
            pid_of[row.english_name] = pid
    if problems:
        raise CatalogNamesError(problems)
    loaded_pids = set(pid_of.values())

    # --- 2. What is already stored (one query each, not one per row). ---
    translations = {
        t.product_id: t
        for t in db.scalars(select(ProductTranslation).where(ProductTranslation.language == LANGUAGE))
    }
    aliases_by_product: dict[int, dict[str, ProductAlias]] = {}
    foreign_alias: dict[str, int] = {}  # alias of a product we are NOT loading
    for alias in db.scalars(select(ProductAlias).where(ProductAlias.language == LANGUAGE)):
        if alias.product_id in loaded_pids:
            aliases_by_product.setdefault(alias.product_id, {})[alias.normalized_alias] = alias
        else:
            foreign_alias[alias.normalized_alias] = alias.product_id
    foreign_display = {
        t.normalized_name: t.product_id for t in translations.values() if t.product_id not in loaded_pids
    }
    display_holder = {t.normalized_name: t.product_id for t in translations.values()}

    # --- 3. Conflicts with rows that stay untouched in the database. ---
    for row in rows:
        pid = pid_of[row.english_name]
        key = normalize_arabic(row.display)
        if key in foreign_display or key in foreign_alias:
            problems.append(
                f"Line {row.line}: display '{row.display}' ({row.english_name}) is already used "
                f"by another product in the database."
            )
        holder = display_holder.get(key)
        if holder is not None and holder != pid and holder in loaded_pids:
            # Two loaded products exchanging display names in one run would
            # hit the UNIQUE constraint half-way (UPDATEs are not ordered).
            problems.append(
                f"Line {row.line}: display '{row.display}' ({row.english_name}) is still the "
                f"display of another product that is also being changed. Change one of them "
                f"first, load, then the other."
            )
        for alias in row.aliases:
            alias_key = normalize_arabic(alias)
            if alias_key in foreign_display or alias_key in foreign_alias:
                problems.append(
                    f"Line {row.line}: alias '{alias}' ({row.english_name}) is already used "
                    f"by another product in the database."
                )
    if problems:
        raise CatalogNamesError(problems)

    # --- 4. Work out the plan (no writes yet). ---
    result = LoadResult()
    to_update: list[tuple[ProductTranslation, NameRow]] = []
    to_create: list[ProductTranslation] = []
    alias_deletes: list[ProductAlias] = []
    alias_updates: list[tuple[ProductAlias, str]] = []
    alias_creates: list[ProductAlias] = []

    for row in rows:
        pid = pid_of[row.english_name]
        key = normalize_arabic(row.display)

        current = translations.get(pid)
        if current is None:
            result.translations_created.append(row.english_name)
            to_create.append(
                ProductTranslation(
                    product_id=pid,
                    language=LANGUAGE,
                    name=row.display,
                    normalized_name=key,
                    verification=row.status,
                )
            )
        elif current.name != row.display or current.verification != row.status:
            result.translations_updated.append(row.english_name)
            to_update.append((current, row))
        else:
            result.translations_unchanged += 1

        # The CSV is the truth for a loaded product's aliases.
        stored = aliases_by_product.get(pid, {})
        wanted = {normalize_arabic(a): a for a in row.aliases}
        for alias_key, alias_obj in stored.items():
            if alias_key not in wanted:
                alias_deletes.append(alias_obj)
                result.aliases_removed += 1
        for alias_key, text in wanted.items():
            alias_obj = stored.get(alias_key)
            if alias_obj is None:
                alias_creates.append(
                    ProductAlias(product_id=pid, language=LANGUAGE, alias=text, normalized_alias=alias_key)
                )
                result.aliases_added += 1
            elif alias_obj.alias != text:
                alias_updates.append((alias_obj, text))
                result.aliases_updated += 1
            else:
                result.aliases_unchanged += 1

    # --- 5. Write. Deletes first, so an alias that MOVES from one product to
    #        another does not hit the UNIQUE constraint. ---
    if apply:
        for alias_obj in alias_deletes:
            db.delete(alias_obj)
        db.flush()
        for current, row in to_update:
            current.name = row.display
            current.normalized_name = normalize_arabic(row.display)
            current.verification = row.status
        for alias_obj, text in alias_updates:
            alias_obj.alias = text
        db.add_all(to_create)
        db.add_all(alias_creates)
        db.flush()
    return result
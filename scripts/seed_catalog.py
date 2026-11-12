"""Seed the product catalog on the DEV database from data/reference/catalog_seed.csv.

    uv run python scripts/seed_catalog.py            # look only (dry run)
    uv run python scripts/seed_catalog.py --apply    # create the missing products

SAFETY
------
* Dev only. It refuses to run unless the database labels itself 'dev' (the same
  check the other scripts use). Production is NOT supported on purpose: who may
  add products to the shared catalog is still an open decision.
* A dry run is the default; nothing is written without --apply.
* Safe to run again: existing products (matched by normalized name) are skipped.
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from dotenv import load_dotenv  # noqa: E402
from sqlalchemy import create_engine  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from backend.app.core.db_safety import check_environment  # noqa: E402
from backend.app.services.catalog_seed import CatalogFileError, load_rows, seed_catalog  # noqa: E402

DEFAULT_FILE = PROJECT_ROOT / "data" / "reference" / "catalog_seed.csv"


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--file", type=Path, default=DEFAULT_FILE)
    parser.add_argument("--apply", action="store_true", help="actually create the products")
    args = parser.parse_args()

    try:
        rows = load_rows(args.file)
    except CatalogFileError as exc:
        print(f"STOP: {exc}")
        return 1
    print(f"file        : {args.file.name}  ({len(rows)} products, {len({r.category for r in rows})} categories)")

    load_dotenv(PROJECT_ROOT / ".env")
    # The owner URL if there is one (products need INSERT), else the app URL.
    url = os.getenv("OWNER_DATABASE_URL") or os.getenv("DATABASE_URL")
    if not url:
        print("STOP: neither OWNER_DATABASE_URL nor DATABASE_URL is set (it should point to the dev database).")
        return 1

    ok, message = check_environment(url, "dev")
    print(f"database    : {message}")
    if not ok:
        print("STOP: this script only runs on the dev database.")
        return 1

    engine = create_engine(url)
    with Session(engine) as db:
        result = seed_catalog(db, rows, apply=args.apply)
        if args.apply:
            db.commit()

    verb = "created" if args.apply else "would create"
    print(f"{verb:<12}: {len(result.created)}")
    print(f"already there: {len(result.already_there)}")
    if not args.apply:
        print("Dry run only. Add --apply to write.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
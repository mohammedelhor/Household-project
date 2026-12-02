"""Load Arabic product names and search aliases from data/reference/catalog_names_review.csv.

    python scripts/load_catalog_names.py dev                # look only (dry run)
    python scripts/load_catalog_names.py dev --apply        # write

Environments: dev, test, synthetic, production.

HOW IT PICKS THE DATABASE
-------------------------
Like seed_catalog.py: OWNER_DATABASE_URL (or DATABASE_URL) from .env. The
app_runtime role may only READ the name tables, so writing needs the OWNER url.
Before anything else the script checks that the database LABELS itself with the
environment you typed (the same check the other scripts use), so typing 'dev'
while .env points at production stops here instead of writing to production.

SAFETY
------
* Dry run is the default; nothing is written without --apply.
* The whole file is validated first, and every conflict is checked before the
  first write. One transaction: all or nothing.
* Safe to run again: only what changed is written.
* Only names with status data/known/verified are loaded (see catalog_names.py).
* production --apply asks you to type the database host before it writes.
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
from sqlalchemy.engine import make_url  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from backend.app.core.db_safety import check_environment  # noqa: E402
from backend.app.services.catalog_names import (  # noqa: E402
    CatalogNamesError,
    load_name_rows,
    load_names,
)

DEFAULT_FILE = PROJECT_ROOT / "data" / "reference" / "catalog_names_review.csv"
ENVIRONMENTS = ("dev", "test", "synthetic", "production")
# The same variables scripts/setup_roles.py uses, so one environment name always
# means one database. The first variable that is set wins.
URL_VARIABLES = {
    "dev": ("OWNER_DATABASE_URL", "DATABASE_URL"),
    "test": ("TEST_DATABASE_URL",),
    "synthetic": ("SYNTHETIC_DATABASE_URL",),
    "production": ("PRODUCTION_URL",),
}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("environment", choices=ENVIRONMENTS)
    parser.add_argument("--file", type=Path, default=DEFAULT_FILE)
    parser.add_argument("--apply", action="store_true", help="actually write the names")
    args = parser.parse_args()

    # 1. The FILE first: a bad file must stop before any connection is made.
    try:
        parsed = load_name_rows(args.file)
    except CatalogNamesError as exc:
        print(f"STOP: the names file has problems:\n{exc}")
        return 1
    skipped = ", ".join(f"{status} {count}" for status, count in sorted(parsed.skipped.items())) or "none"
    print(f"file        : {args.file.name}")
    print(f"will load   : {len(parsed.rows)} names ({sum(len(r.aliases) for r in parsed.rows)} aliases)")
    print(f"not loaded  : {skipped}  (status review/pending/hold)")

    # 2. The DATABASE, and proof that it is the one you meant.
    load_dotenv(PROJECT_ROOT / ".env")
    url = next((os.getenv(name) for name in URL_VARIABLES[args.environment] if os.getenv(name)), None)
    if not url:
        print(f"STOP: none of {URL_VARIABLES[args.environment]} is set in .env.")
        return 1
    ok, message = check_environment(url, args.environment)
    print(f"database    : {message}")
    if not ok:
        print(f"STOP: the database is not labelled '{args.environment}'.")
        return 1

    if args.apply and args.environment == "production":
        host = make_url(url).host or ""
        typed = input(f"Production write. Type the database host ({host}) to continue: ").strip()
        if typed != host:
            print("STOP: host did not match. Nothing written.")
            return 1

    # 3. Compare and (maybe) write, in ONE transaction.
    engine = create_engine(url)
    with Session(engine) as db:
        try:
            result = load_names(db, parsed.rows, apply=args.apply)
        except CatalogNamesError as exc:
            db.rollback()
            print(f"STOP: nothing was written.\n{exc}")
            return 1
        if args.apply:
            db.commit()

    verb = "" if args.apply else "would "
    print(f"{verb}create names : {len(result.translations_created)}")
    print(f"{verb}update names : {len(result.translations_updated)}")
    print(f"names unchanged    : {result.translations_unchanged}")
    print(f"{verb}add aliases  : {result.aliases_added}")
    print(f"{verb}update aliases: {result.aliases_updated}")
    print(f"{verb}remove aliases: {result.aliases_removed}")
    print(f"aliases unchanged  : {result.aliases_unchanged}")
    if not args.apply:
        print("Dry run only. Add --apply to write.")
    return 0


if __name__ == "__main__":
    sys.exit(main())
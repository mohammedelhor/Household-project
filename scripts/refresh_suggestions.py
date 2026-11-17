"""Rebuild the suggestions from the purchases in the database (one command).

WHY
---
Suggestions are not stored in the database: they are computed from the
purchase history and published as a file that the API serves (see ml/refresh.py
for the reasoning). Run this whenever you want fresh suggestions, for example
after recording purchases in the app. Later a daily scheduled job runs the same
code, so nothing here is thrown away.

USE (from the project root)
---------------------------
    uv run python scripts/refresh_suggestions.py            # the dev database
    uv run python scripts/refresh_suggestions.py --env production

It reads SOURCE_DATABASE_URL from .env (the read-only `analytics_reader` role,
so this script cannot change any data) and writes:
    data/refresh/<env>/raw/     copies of the new events      (the extraction step)
    data/refresh/<env>/clean/   the cleaned, checked dataset  (the cleaning step)
    data/serving/suggestions.json                             (what the API reads)
All of them are ignored by Git.

WHY A FOLDER PER ENVIRONMENT
----------------------------
The extraction step remembers how far it has read (it is incremental). Dev
events and synthetic events must never share one memory, or the second run
would be confused by the first. So each environment gets its own folders.

NOTES
-----
* Events from the last few minutes are left for the next run on purpose (a
  safety lag so a half-finished transaction is never read), so a purchase you
  just made appears in the next refresh a few minutes later.
* A product needs at least TWO purchases in the same scope (user or
  household) before it gets a date: one gap is the minimum to estimate a rhythm.
* If you set SUGGESTIONS_PATH in .env for the sample file, REMOVE it: the API
  would keep reading the sample instead of this file.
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

from backend.app.core.db_safety import ENVIRONMENTS, check_environment  # noqa: E402
from ml.refresh import refresh_suggestions  # noqa: E402
from ml.suggest import DEFAULT_SERVING_PATH  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--env", choices=ENVIRONMENTS, default="dev",
                        help="which environment the source database must be (default: dev)")
    parser.add_argument("--raw-dir", type=Path, default=None, help="default: data/refresh/<env>/raw")
    parser.add_argument("--clean-dir", type=Path, default=None, help="default: data/refresh/<env>/clean")
    parser.add_argument("--serving-path", type=Path, default=DEFAULT_SERVING_PATH)
    parser.add_argument("--lag-minutes", type=int, default=5)
    parser.add_argument("--data-origin", choices=("real", "synthetic", "unknown"),
                        default=None, help="what the data is (default: DATA_ORIGIN, else unknown)")
    args = parser.parse_args()

    load_dotenv(PROJECT_ROOT / ".env")
    url = os.getenv("SOURCE_DATABASE_URL")
    if not url:
        print("STOP: SOURCE_DATABASE_URL is not set. Add it to .env (the analytics_reader URL).")
        return 1

    # Ask the DATABASE which environment it is (a wrong line in .env must not
    # make dev suggestions out of production data, or the reverse).
    ok, message = check_environment(url, args.env)
    if not ok:
        print(f"STOP: {message}")
        return 1

    base = PROJECT_ROOT / "data" / "refresh" / args.env
    raw_dir = args.raw_dir or base / "raw"
    clean_dir = args.clean_dir or base / "clean"

    engine = create_engine(url, pool_pre_ping=True)
    try:
        return refresh_suggestions(
            engine=engine, raw_dir=raw_dir, clean_dir=clean_dir,
            serving_path=args.serving_path, lag_minutes=args.lag_minutes,
            data_origin=args.data_origin or os.getenv("DATA_ORIGIN", "unknown"),
        )
    finally:
        engine.dispose()


if __name__ == "__main__":
    sys.exit(main())
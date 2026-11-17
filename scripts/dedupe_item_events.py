"""Remove item events that changed nothing (reviewed manual correction).

WHY
---
Before the row lock (fix/item-status-race), taps that reached the API within
milliseconds each wrote an event, so one purchase could have four 'purchased'
events. The cleaning step quarantines such an item as a WHOLE, which throws
away its real purchases too. This script finds the surplus events and, only
with --apply, deletes them so the history is valid again.

HOW IT STAYS SAFE
-----------------
* DRY RUN BY DEFAULT: without --apply it only prints what it WOULD delete.
* It connects as the OWNER role (OWNER_DATABASE_URL in .env): the API role
  cannot delete events by design (item_events is append-only).
* check_environment asks the DATABASE which environment it is, so a wrong URL
  cannot delete from production while you think it is dev.
* Only events that change nothing are deleted (rules shared with the cleaning
  step); items with anything stranger are listed and left untouched.
* --max-delete is a brake: if the plan is bigger than you expect, it stops.

USE (from the project root)
---------------------------
    uv run python scripts/dedupe_item_events.py             # look first
    uv run python scripts/dedupe_item_events.py --apply     # then do it
"""

from __future__ import annotations

import argparse
import os
import sys
from pathlib import Path

PROJECT_ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(PROJECT_ROOT))

from dotenv import load_dotenv  # noqa: E402
from sqlalchemy import create_engine, delete, select  # noqa: E402
from sqlalchemy.orm import Session  # noqa: E402

from backend.app.core.db_safety import ENVIRONMENTS, check_environment  # noqa: E402
from backend.app.db.event_admin import allow_event_correction, find_redundant_events  # noqa: E402
from backend.app.db.models import ItemEvent  # noqa: E402


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--env", choices=ENVIRONMENTS, default="dev",
                        help="which environment the database must be (default: dev)")
    parser.add_argument("--apply", action="store_true",
                        help="really delete (default: only show the plan)")
    parser.add_argument("--max-delete", type=int, default=50,
                        help="stop if the plan has more events than this (default: 50)")
    args = parser.parse_args()

    load_dotenv(PROJECT_ROOT / ".env")
    url = os.getenv("OWNER_DATABASE_URL")
    if not url:
        print("STOP: OWNER_DATABASE_URL is not set in .env (the owner role is needed to delete events).")
        return 1

    ok, message = check_environment(url, args.env)
    if not ok:
        print(f"STOP: {message}")
        return 1

    engine = create_engine(url, pool_pre_ping=True)
    try:
        with Session(engine) as db:
            rows = db.execute(select(
                ItemEvent.id, ItemEvent.item_id, ItemEvent.event_type, ItemEvent.occurred_at)).all()
            by_id = {row[0]: row for row in rows}
            ids, needs_a_human = find_redundant_events(rows)

            print(f"{len(rows)} events read from the {args.env} database.")
            for event_id in ids:
                _id, item_id, kind, when = by_id[event_id]
                print(f"  delete event {event_id:>6}  item {item_id:>6}  {kind:<9} {when:%Y-%m-%d %H:%M:%S.%f}")
            if needs_a_human:
                print(f"LEFT ALONE (needs a person to look): items {needs_a_human}")
            print(f"{len(ids)} redundant event(s) found.")

            if not ids:
                return 0
            if len(ids) > args.max_delete:
                print(f"STOP: {len(ids)} is more than --max-delete {args.max_delete}. "
                      "Check the plan, then raise the limit on purpose.")
                return 1
            if not args.apply:
                print("DRY RUN: nothing was changed. Add --apply to delete these events.")
                return 0

            allow_event_correction(db)          # deliberate, valid for this transaction only
            db.execute(delete(ItemEvent).where(ItemEvent.id.in_(ids)))
            db.commit()
            # print(f"DONE: {len(ids)} event(s) deleted.")
            print(f"DONE: {len(ids)} event(s) deleted.")
            # The extraction step keeps its own copies of events it has already
            # read (the table is meant to be append-only), so it would read the
            # deleted events again. After a deliberate correction, move the
            # old refresh folder aside so the next run re-extracts from scratch.
            print(f"NEXT: move data/refresh/{args.env} aside "
                  "(Rename-Item) and run scripts/refresh_suggestions.py again.")
            return 0
    finally:
        engine.dispose()


if __name__ == "__main__":
    sys.exit(main())
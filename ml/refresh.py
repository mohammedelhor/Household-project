"""Refresh the suggestions the API serves, from the purchases in the database.

    refresh_suggestions(engine, ...)  ->  0 on success, non-zero on failure

THE CHAIN (each step already existed; this file only joins them)
----------------------------------------------------------------
    database --extract--> raw files --clean--> clean run --suggest--> serving file
                                                                           |
                                                                the API reads this

WHY THE API DOES NOT STORE SUGGESTIONS IN THE DATABASE
------------------------------------------------------
What is STORED is the history (who bought what, when: `item_events`).
Suggestions are DERIVED from it, like a report. If we stored them too, there
would be two copies that can disagree. So they are recomputed from the history
and published as a file; the API only reads it (decision: nothing outside the
extraction step reads the database directly).

THE SAFETY RULE: A FAILED REFRESH LEAVES THE OLD FILE ALONE
-----------------------------------------------------------
The serving file is replaced only after EVERY earlier step succeeded. If the
database is unreachable or the quality gate fails, the previous suggestions
stay in place (they just grow older, and the app already shows a "stale"
warning). An empty or half-written file would be much worse.

This is what a scheduler (daily job) will run later; today you run it by hand.
"""

from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy.engine import Engine

from data_engineering.pipeline import run_pipeline
from ml.report import StaleInputError, load_published_dataset
from ml.suggest import build_serving_payload, suggest, write_serving_file


def publish_latest(raw_dir: Path, clean_dir: Path, serving_path: Path, *, now: datetime) -> int:
    """Turn the latest cleaned run into the serving file. Returns how many suggestions it holds."""
    events, manifest, names, list_scopes = load_published_dataset(raw_dir, clean_dir)
    results = suggest(events, names, list_scopes, as_of=now)
    payload = build_serving_payload(
        results,
        run_id=manifest["run_id"],
        fingerprint=manifest["inputs"]["fingerprint"],
        generated_at=now,
    )
    write_serving_file(serving_path, payload)
    return len(results)


def refresh_suggestions(
    *,
    engine: Engine,
    raw_dir: Path,
    clean_dir: Path,
    serving_path: Path,
    data_origin: str = "unknown",
    lag_minutes: int = 5,
    now: datetime | None = None,
) -> int:
    """Extract, clean, suggest, publish. Stops at the first failure (old file untouched)."""
    moment = now or datetime.now(timezone.utc)

    code = run_pipeline(
        engine=engine, raw_dir=raw_dir, clean_dir=clean_dir,
        lag_minutes=lag_minutes, now=moment, data_origin=data_origin,
    )
    if code != 0:
        print("\nREFRESH STOPPED: an earlier step failed. The suggestions file was NOT changed.")
        return code

    try:
        count = publish_latest(raw_dir, clean_dir, serving_path, now=moment)
    except (FileNotFoundError, StaleInputError) as exc:
        print(f"\nREFRESH STOPPED: {exc}. The suggestions file was NOT changed.")
        return 1

    print(f"\npublished {count} suggestion(s) for the API: {serving_path}")
    return 0
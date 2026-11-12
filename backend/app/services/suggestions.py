"""Serving the suggestions that the data pipeline published.

LAYERS
------
This module reads ONE JSON file. It does not import the ML or data-engineering
packages and does not query their sources: the file is the whole contract
(its shape is documented in ml/suggest.py). That keeps the backend usable
even if the ML layer is rewritten, as long as the file keeps its shape.

WHAT IS WORKED OUT HERE
-----------------------
`allowed_scopes` and `waiting` come from the caller. The file holds the
suggestions of EVERY scope; a user may see only their own personal scope and
their household's, so everything else is dropped here before anything is
returned (a test checks that another family's data never leaks).
`waiting` (scope -> product id -> list id) describes the user's current lists,
which change all day, so it is never read from the file.

The file holds the stable facts (expected DATE, typical gap, history_strength,
which only says how much history there was, never how likely the guess is).
`days_until` and `status` depend on today, so they are computed per request.
The rule below intentionally repeats ml.suggest.status_for (a tiny function is
cheaper than a shared package); a unit test fails if the two ever disagree.
"""

import json
from datetime import date, datetime, timedelta, timezone
from pathlib import Path
from typing import NamedTuple

from pydantic import BaseModel, ValidationError

from backend.app.schemas.suggestions import SuggestionRead, SuggestionsRead

SUPPORTED_SCHEMA_VERSION = 2      # v2: scope fields, `confidence` renamed `history_strength`
SOON_DAYS = 2


class SuggestionsUnavailableError(Exception):
    """No usable suggestions file (missing, unreadable, or an unknown format)."""


class _Dataset(BaseModel):
    run_id: str


class _Entry(BaseModel):
    scope_type: str
    scope_id: int
    product_id: int
    product_name: str
    last_purchase_date: date | None
    typical_gap_days: int | None
    expected_date: date | None
    history_strength: str
    gaps_used: int


class _File(BaseModel):
    schema_version: int
    generated_at: datetime
    as_of_date: date
    dataset: _Dataset
    suggestions: list[_Entry]
class FeedbackState(NamedTuple):
    """The newest answer a person gave about one (scope, product).

    Plain values on purpose, so this module needs no database: the caller
    (services/suggestion_feedback.py) turns rows into these.
    """
    action: str                       # snoozed | never | bought_elsewhere | resumed
    snooze_until: datetime | None
    occurred_at: datetime


def _aware(moment: datetime) -> datetime:
    """SQLite hands back naive datetimes; treat them as UTC like everything else."""
    return moment if moment.tzinfo else moment.replace(tzinfo=timezone.utc)


def is_hidden(feedback: FeedbackState | None, *, now: datetime, generated_at: datetime) -> bool:
    """Should a suggestion be left out because of what the person said?"""
    if feedback is None or feedback.action == "resumed":
        return False
    if feedback.action == "never":
        return True
    if feedback.action == "snoozed":
        return feedback.snooze_until is not None and now < _aware(feedback.snooze_until)
    if feedback.action == "bought_elsewhere":
        # The purchase is in the database at once, but the published file only
        # knows it after the next pipeline run. Until then the old file would
        # keep saying "overdue", which is exactly what the person corrected.
        return _aware(generated_at) <= _aware(feedback.occurred_at)
    return False

def status_for(days_until: int) -> str:
    if days_until < 0:
        return "overdue"
    return "due_soon" if days_until <= SOON_DAYS else "not_yet"


def load_suggestions(
    path: Path,
    *,
    today: date,
    now: datetime,
    stale_after_days: int,
    allowed_scopes: set[tuple[str, int]],
    waiting: dict[tuple[str, int], dict[int, int]] | None = None,
    feedback: dict[tuple[tuple[str, int], int], FeedbackState] | None = None,
) -> SuggestionsRead:
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
        parsed = _File.model_validate(raw)
    except (OSError, ValueError, ValidationError) as exc:
        # ValueError covers bad JSON; ValidationError covers a wrong shape.
        raise SuggestionsUnavailableError(exc.__class__.__name__) from exc

    if parsed.schema_version != SUPPORTED_SCHEMA_VERSION:
        raise SuggestionsUnavailableError(
            f"unsupported schema_version {parsed.schema_version}"
        )

    waiting = waiting or {}
    feedback = feedback or {}
    generated_at = parsed.generated_at
    if generated_at.tzinfo is None:
        generated_at = generated_at.replace(tzinfo=timezone.utc)

    items: list[SuggestionRead] = []
    for entry in parsed.suggestions:
        scope = (entry.scope_type, entry.scope_id)
        if scope not in allowed_scopes:
            continue                      # another family's data: never returned
        # What the person said ("not now", "never"...) is applied here, live.
        if is_hidden(feedback.get((scope, entry.product_id)), now=now, generated_at=generated_at):
            continue
        if entry.expected_date is None:
            days_until, status = None, "unknown"
        else:
            days_until = (entry.expected_date - today).days
            status = status_for(days_until)
        items.append(SuggestionRead(
            **entry.model_dump(), days_until=days_until, status=status,
            already_on_list=entry.product_id in waiting.get(scope, {}),
            on_list_id=waiting.get(scope, {}).get(entry.product_id),
        ))

    # Most urgent first (most overdue = smallest days_until); unknown last.
    items.sort(key=lambda s: (s.days_until is None, s.days_until or 0, s.product_name,
                              s.scope_type, s.scope_id))


    return SuggestionsRead(
        generated_at=generated_at,
        as_of_date=parsed.as_of_date,
        dataset_run_id=parsed.dataset.run_id,
        stale=now - generated_at > timedelta(days=stale_after_days),
        suggestions=items,
    )

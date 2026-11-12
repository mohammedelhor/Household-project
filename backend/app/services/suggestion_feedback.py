"""What people tell us about a suggestion ("not now", "never", "bought it elsewhere").

THE IDEA IN ONE PARAGRAPH
-------------------------
The suggestions file is published by the data pipeline and changes rarely, but a
person's answer must take effect IMMEDIATELY. So answers are stored in the
database (table suggestion_feedback, append-only) and applied at the moment the
suggestions are served (services/suggestions.py), exactly like "already on your
list". The published file is never edited.

WHICH ANSWER COUNTS
-------------------
For one (scope, product) the NEWEST row wins. Rows are never changed: saying
"never" and later "resume" is two rows, and both stay as history.

WHEN IS A SUGGESTION HIDDEN (see `is_hidden` in services/suggestions.py)
    snoozed           until snooze_until (7 days after the answer)
    never             until a later 'resumed'
    bought_elsewhere  until the published file was generated AFTER the answer,
                      because only then has the pipeline seen the purchase
    resumed           not hidden

"BOUGHT ELSEWHERE" IS A REAL PURCHASE
-------------------------------------
It is recorded through the normal shopping-list code (an item added to the given
list, then marked purchased), so item_events gets the same 'added' and
'purchased' events as any purchase and the data pipeline needs no new rule. The
person may give the quantity and unit; if not, 1 of the product's default unit.
"""

from __future__ import annotations

from datetime import datetime, timedelta
from decimal import Decimal
from typing import Literal

from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from backend.app.db.models import Product, ShoppingList, SuggestionFeedback
from backend.app.services.shopping_lists import (
    ProductNotFoundError,
    ShoppingListNotFoundError,
    add_shopping_list_item,
    update_item_status,
)
from backend.app.services.suggestion_lists import ScopeKey, scope_of_list, user_scopes
from backend.app.services.suggestions import FeedbackState

SNOOZE_DAYS = 7

# What the API accepts -> what is stored.
Action = Literal["snooze", "never", "bought_elsewhere", "resume"]
STORED_ACTION = {
    "snooze": "snoozed",
    "never": "never",
    "bought_elsewhere": "bought_elsewhere",
    "resume": "resumed",
}


class ScopeNotAllowedError(Exception):
    """The scope is not one of the user's own (personal, or their household)."""


class ListRequiredError(ValueError):
    """'Bought elsewhere' needs the list the purchase is recorded on."""


def _scope_columns(scope: ScopeKey) -> dict[str, int | None]:
    scope_type, scope_id = scope
    return {
        "scope_user_id": scope_id if scope_type == "user" else None,
        "scope_household_id": scope_id if scope_type == "household" else None,
    }


def record_feedback(
    db: Session,
    user_id: int,
    *,
    scope: ScopeKey,
    product_id: int,
    action: Action,
    now: datetime,
    list_id: int | None = None,
    quantity: Decimal | None = None,
    unit: str | None = None,
) -> SuggestionFeedback:
    """Store one answer. The caller commits (so the purchase and the answer are
    saved together or not at all)."""
    # 1. Only the person's own scopes. Checked first so nobody can probe which
    #    products another family has.
    if scope not in user_scopes(db, user_id):
        raise ScopeNotAllowedError("That scope does not belong to you.")

    # 2. The product must exist in the catalog.
    product = db.scalar(select(Product).where(Product.id == product_id, Product.is_active.is_(True)))
    if product is None:
        raise ProductNotFoundError(f"Active product {product_id} was not found.")

    # 3. "Bought elsewhere" = a real purchase, recorded on a list of THIS scope.
    if action == "bought_elsewhere":
        if list_id is None:
            raise ListRequiredError("list_id is required to record a purchase.")
        shopping_list = db.scalar(
            select(ShoppingList).where(
                ShoppingList.id == list_id,
                ShoppingList.archived_at.is_(None),
                or_(ShoppingList.owner_user_id.is_not(None), ShoppingList.household_id.is_not(None)),
            )
        )
        # The list must exist AND belong to the same scope as the suggestion,
        # otherwise a household purchase could be written onto a personal list.
        if shopping_list is None or scope_of_list(shopping_list.owner_user_id, shopping_list.household_id) != scope:
            raise ShoppingListNotFoundError(f"Shopping list {list_id} was not found.")

        item = add_shopping_list_item(
            db, shopping_list.id,
            quantity=quantity if quantity is not None else Decimal("1"),
            product_id=product.id,
            unit=unit,                       # None -> the product's default unit
            created_by_user_id=user_id,
        )
        update_item_status(db, item.id, "purchased", actor_user_id=user_id)

    row = SuggestionFeedback(
        **_scope_columns(scope),
        product_id=product.id,
        action=STORED_ACTION[action],
        snooze_until=now + timedelta(days=SNOOZE_DAYS) if action == "snooze" else None,
        actor_user_id=user_id,
        occurred_at=now,                    # the caller's clock, so tests can fix it
    )
    db.add(row)
    db.flush()
    return row


def latest_feedback(db: Session, scopes: set[ScopeKey]) -> dict[tuple[ScopeKey, int], SuggestionFeedback]:
    """(scope, product id) -> the NEWEST answer, for the given scopes only."""
    user_ids = [i for t, i in scopes if t == "user"]
    household_ids = [i for t, i in scopes if t == "household"]
    rows = db.scalars(
        select(SuggestionFeedback)
        .where(or_(
            SuggestionFeedback.scope_user_id.in_(user_ids),
            SuggestionFeedback.scope_household_id.in_(household_ids),
        ))
        .order_by(SuggestionFeedback.occurred_at, SuggestionFeedback.id)   # oldest first...
    ).all()
    newest: dict[tuple[ScopeKey, int], SuggestionFeedback] = {}
    for row in rows:                                                       # ...so the last one wins
        scope = ("user", row.scope_user_id) if row.scope_user_id is not None else ("household", row.scope_household_id)
        newest[(scope, row.product_id)] = row
    return newest


def feedback_states(rows: dict[tuple[ScopeKey, int], SuggestionFeedback]) -> dict[tuple[ScopeKey, int], FeedbackState]:
    """The small, database-free form that services/suggestions.py works with."""
    return {
        key: FeedbackState(action=row.action, snooze_until=row.snooze_until, occurred_at=row.occurred_at)
        for key, row in rows.items()
    }
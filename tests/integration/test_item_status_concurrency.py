"""Item status changes under REAL concurrent PostgreSQL transactions.

THE BUG THESE TESTS GUARD AGAINST
On a slow connection a user taps "purchased" a few times, or the app replays
queued taps when the network returns. The API then receives several identical
requests within milliseconds. Before the row lock, every one of them read the
OLD status, concluded "the status changed" and wrote an event: the history
showed four 'purchased' events (and five 'reverted') for ONE real action.
The data-quality gate rejected the whole dataset because of them.

Each scenario keeps one transaction open (holding the item's row lock) while a
second one acts on the same item from another connection, exactly like the
household concurrency tests next to this file.

The data is really committed (two connections cannot see each other's
uncommitted work), so the fixture cleans up after itself. item_events is
append-only, so its cleanup must say so explicitly (allow_event_correction).
"""
from decimal import Decimal
from uuid import uuid4

import pytest
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from backend.app.db.event_admin import allow_event_correction
from backend.app.db.models import ItemEvent, ShoppingList, ShoppingListItem, User
from backend.app.services.shopping_lists import (
    ShoppingListItemNotFoundError,
    ShoppingListNotFoundError,
    add_shopping_list_item,
    archive_shopping_list_item,
    archive_shopping_list,
    create_shopping_list,
    update_item_status,
)
# Same helper the household concurrency tests use: run `first`, keep its
# transaction (and lock) open until `second` is blocked on it, then commit.
from tests.integration.test_households_concurrency import _run_while_other_holds_the_lock


@pytest.fixture
def committed_item(test_engine):
    """A user, a personal list and one 'needed' item, all committed."""
    tag = uuid4().hex[:10]
    with Session(test_engine) as db:
        user = User(email=f"race-{tag}@example.com", password_hash="x")
        db.add(user)
        db.flush()
        shopping_list = create_shopping_list(db, "Race", owner_user_id=user.id)
        item = add_shopping_list_item(
            db, shopping_list.id, product_name="Race rice",
            quantity=Decimal("1"), unit="kg", created_by_user_id=user.id,
        )
        db.commit()
        ids = {"user": user.id, "list": shopping_list.id, "item": item.id}
    try:
        yield ids
    finally:
        with Session(test_engine) as db:
            allow_event_correction(db)      # item_events is append-only; cleanup is deliberate
            db.execute(delete(ItemEvent).where(ItemEvent.list_id == ids["list"]))
            db.execute(delete(ShoppingListItem).where(ShoppingListItem.list_id == ids["list"]))
            db.execute(delete(ShoppingList).where(ShoppingList.id == ids["list"]))
            db.execute(delete(User).where(User.id == ids["user"]))
            db.commit()


def _count_events(test_engine, item_id: int, event_type: str) -> int:
    with Session(test_engine) as db:
        return db.scalar(
            select(func.count()).select_from(ItemEvent).where(
                ItemEvent.item_id == item_id, ItemEvent.event_type == event_type))


@pytest.mark.integration
def test_two_simultaneous_purchases_record_exactly_one_event(test_engine, committed_item):
    ids = committed_item
    error = _run_while_other_holds_the_lock(
        test_engine,
        lambda db: update_item_status(db, ids["item"], "purchased", actor_user_id=ids["user"]),
        lambda db: update_item_status(db, ids["item"], "purchased", actor_user_id=ids["user"]),
    )

    assert error is None                         # the loser is silent: nothing to do, not an error
    assert _count_events(test_engine, ids["item"], "purchased") == 1


@pytest.mark.integration
def test_two_simultaneous_reverts_record_exactly_one_event(test_engine, committed_item):
    ids = committed_item
    with Session(test_engine) as db:             # start from "purchased"
        update_item_status(db, ids["item"], "purchased", actor_user_id=ids["user"])
        db.commit()

    error = _run_while_other_holds_the_lock(
        test_engine,
        lambda db: update_item_status(db, ids["item"], "needed", actor_user_id=ids["user"]),
        lambda db: update_item_status(db, ids["item"], "needed", actor_user_id=ids["user"]),
    )

    assert error is None
    assert _count_events(test_engine, ids["item"], "reverted") == 1


@pytest.mark.integration
def test_two_simultaneous_archives_record_exactly_one_event(test_engine, committed_item):
    ids = committed_item
    error = _run_while_other_holds_the_lock(
        test_engine,
        lambda db: archive_shopping_list_item(db, ids["item"], actor_user_id=ids["user"]),
        lambda db: archive_shopping_list_item(db, ids["item"], actor_user_id=ids["user"]),
    )

    # The loser re-reads after the lock is released, finds the item already
    # archived and is told so (the API turns this into a 404).
    assert isinstance(error, ShoppingListItemNotFoundError)
    assert _count_events(test_engine, ids["item"], "archived") == 1
@pytest.mark.integration
def test_two_simultaneous_list_archives_record_one_event_per_item(test_engine, committed_item):
    ids = committed_item
    error = _run_while_other_holds_the_lock(
        test_engine,
        lambda db: archive_shopping_list(db, ids["list"], actor_user_id=ids["user"]),
        lambda db: archive_shopping_list(db, ids["list"], actor_user_id=ids["user"]),
    )

    # The loser re-reads after the lock is released: the list is already archived.
    assert isinstance(error, ShoppingListNotFoundError)
    assert _count_events(test_engine, ids["item"], "archived") == 1


@pytest.mark.integration
def test_a_purchase_arriving_while_the_list_is_archived_is_refused(test_engine, committed_item):
    ids = committed_item
    error = _run_while_other_holds_the_lock(
        test_engine,
        lambda db: archive_shopping_list(db, ids["list"], actor_user_id=ids["user"]),
        lambda db: update_item_status(db, ids["item"], "purchased", actor_user_id=ids["user"]),
    )

    # No 'purchased' event may follow the 'archived' one.
    assert isinstance(error, ShoppingListItemNotFoundError)
    assert _count_events(test_engine, ids["item"], "purchased") == 0
    assert _count_events(test_engine, ids["item"], "archived") == 1
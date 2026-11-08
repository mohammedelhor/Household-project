"""Household rules under REAL concurrent PostgreSQL transactions.

The unit tests prove the rules one request at a time. These prove what no
unit test can: that two requests at the same moment cannot break them. Each
scenario holds one transaction open (so it keeps the household row locked)
while a second one tries to act on the same household from another connection.

The data is really committed (two connections cannot see each other's
uncommitted work), so every test cleans up after itself.
"""
import threading
from uuid import uuid4

import pytest
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from backend.app.db.models import (
    Household, HouseholdMember, HouseholdMembershipEvent, ShoppingList, User)
from backend.app.services.households import (
    HouseholdNotFoundError, add_member_by_email, change_role, create_household, leave_household, remove_member)


@pytest.fixture
def committed_family(test_engine):
    """A household with an owner and an admin ("manager"), plus a registered outsider, all committed."""
    tag = uuid4().hex[:10]
    with Session(test_engine) as db:
        owner = User(email=f"owner-{tag}@example.com", password_hash="x")
        manager = User(email=f"manager-{tag}@example.com", password_hash="x")
        newcomer = User(email=f"newcomer-{tag}@example.com", password_hash="x")
        db.add_all([owner, manager, newcomer])
        db.flush()
        household = create_household(db, "Concurrency", creator_user_id=owner.id)
        add_member_by_email(db, household.id, owner.id, manager.email)
        change_role(db, household.id, owner.id, manager.id, "admin")
        db.commit()
        ids = {"owner": owner.id, "manager": manager.id, "newcomer": newcomer.id,
               "newcomer_email": newcomer.email, "household": household.id}
    try:
        yield ids
    finally:
        with Session(test_engine) as db:
            db.execute(delete(HouseholdMembershipEvent).where(
                HouseholdMembershipEvent.household_id == ids["household"]))
            db.execute(delete(HouseholdMember).where(HouseholdMember.household_id == ids["household"]))
            db.execute(delete(ShoppingList).where(ShoppingList.household_id == ids["household"]))
            db.execute(delete(Household).where(Household.id == ids["household"]))
            db.execute(delete(User).where(User.id.in_([ids["owner"], ids["manager"], ids["newcomer"]])))
            db.commit()


def _run_while_other_holds_the_lock(test_engine, first, second):
    """Run `first` and keep its transaction OPEN (lock held) until `second` has
    started and had time to block; then commit `first`. Returns what `second` raised, if anything."""
    first_has_lock, second_started = threading.Event(), threading.Event()
    outcome = {}

    def holder():
        with Session(test_engine) as db:
            first(db)
            first_has_lock.set()
            second_started.wait(timeout=10)
            threading.Event().wait(0.5)      # let `second` reach the lock and block on it
            db.commit()

    def contender():
        first_has_lock.wait(timeout=10)
        with Session(test_engine) as db:
            try:
                second_started.set()
                second(db)
                db.commit()
            except Exception as exc:         # recorded, asserted by the test
                db.rollback()
                outcome["error"] = exc

    threads = [threading.Thread(target=holder), threading.Thread(target=contender)]
    for thread in threads:
        thread.start()
    for thread in threads:
        thread.join(timeout=30)
    return outcome.get("error")


@pytest.mark.integration
def test_two_managers_adding_the_same_person_at_once_add_them_exactly_once(test_engine, committed_family):
    ids = committed_family
    error = _run_while_other_holds_the_lock(
        test_engine,
        lambda db: add_member_by_email(db, ids["household"], ids["owner"], ids["newcomer_email"]),
        lambda db: add_member_by_email(db, ids["household"], ids["manager"], ids["newcomer_email"]),
    )

    assert error is None                                   # the loser is silent, not an error
    with Session(test_engine) as db:
        members = db.scalar(select(func.count()).select_from(HouseholdMember).where(
            HouseholdMember.user_id == ids["newcomer"]))
        added = db.scalar(select(func.count()).select_from(HouseholdMembershipEvent).where(
            HouseholdMembershipEvent.user_id == ids["newcomer"],
            HouseholdMembershipEvent.event_type == "added"))
    assert (members, added) == (1, 1)


@pytest.mark.integration
def test_adding_to_a_household_that_is_being_archived_is_refused(test_engine, committed_family):
    """The owner (alone) leaves -> household archived. A concurrent add must not slip in."""
    ids = committed_family
    with Session(test_engine) as db:                      # make the owner the only member
        remove_member(db, ids["household"], ids["owner"], ids["manager"])
        db.commit()

    error = _run_while_other_holds_the_lock(
        test_engine,
        lambda db: leave_household(db, ids["household"], ids["owner"]),
        lambda db: add_member_by_email(db, ids["household"], ids["owner"], ids["newcomer_email"]),
    )

    assert isinstance(error, HouseholdNotFoundError)
    with Session(test_engine) as db:
        assert db.get(Household, ids["household"]).archived_at is not None
        assert db.scalar(select(func.count()).select_from(HouseholdMember).where(
            HouseholdMember.household_id == ids["household"])) == 0
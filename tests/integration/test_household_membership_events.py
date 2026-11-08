"""The membership-history table and the household archive column, on PostgreSQL."""

import pytest
from sqlalchemy.exc import IntegrityError

from backend.app.db.models import Household, HouseholdMembershipEvent, User


def _household_and_user(db_session):
    user = User(email="events@example.com", password_hash="x")
    household = Household(name="Home")
    db_session.add_all([user, household])
    db_session.flush()
    return household, user


@pytest.mark.integration
def test_valid_event_is_stored_and_household_starts_unarchived(db_session):
    household, user = _household_and_user(db_session)
    event = HouseholdMembershipEvent(
        household_id=household.id, user_id=user.id, actor_user_id=user.id,
        event_type="created", role="owner")
    db_session.add(event)
    db_session.flush()

    assert event.id is not None
    assert household.archived_at is None


@pytest.mark.integration
@pytest.mark.parametrize("kwargs", [
    {"event_type": "kicked"},                       # not in the vocabulary
    {"event_type": "added", "role": "superadmin"},  # not a role
])
def test_database_refuses_unknown_event_type_or_role(db_session, kwargs):
    household, user = _household_and_user(db_session)
    db_session.add(HouseholdMembershipEvent(household_id=household.id, user_id=user.id, **kwargs))

    with pytest.raises(IntegrityError):
        db_session.flush()


@pytest.mark.integration
def test_deleting_a_user_keeps_the_history_and_blanks_the_user(db_session):
    household, user = _household_and_user(db_session)
    event = HouseholdMembershipEvent(
        household_id=household.id, user_id=user.id, actor_user_id=user.id,
        event_type="left", role="member")
    db_session.add(event)
    db_session.flush()

    db_session.delete(user)
    db_session.flush()
    db_session.refresh(event)

    assert event.user_id is None and event.actor_user_id is None
    assert event.event_type == "left"
@pytest.mark.integration
def test_database_refuses_a_second_owner_in_one_household(db_session):
    from backend.app.db.models import HouseholdMember

    household, first = _household_and_user(db_session)
    second = User(email="second@example.com", password_hash="x")
    db_session.add(second)
    db_session.flush()
    db_session.add(HouseholdMember(household_id=household.id, user_id=first.id, role="owner"))
    db_session.flush()

    # admin مقبول؛ مالك ثانٍ مرفوض
    db_session.add(HouseholdMember(household_id=household.id, user_id=second.id, role="owner"))
    with pytest.raises(IntegrityError):
        db_session.flush()
"""Household management rules, tested on the service (no HTTP).

Every rule from services/households.py has a test here: who may do what,
what is refused, what is recorded in the history, and what must NOT leak.
"""

from decimal import Decimal

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.app.db.models import (
    Base, Household, HouseholdMember, HouseholdMembershipEvent, ItemEvent, ShoppingList, User)
from backend.app.services.households import (
    HouseholdConflictError, HouseholdNotFoundError, HouseholdPermissionError,
    add_member_by_email, change_role, create_household, get_household_view,
    get_my_household_brief, leave_household, remove_member, transfer_ownership)
from backend.app.services.shopping_lists import add_shopping_list_item, create_shopping_list


@pytest.fixture
def db():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(bind=engine)
    session = sessionmaker(bind=engine, autoflush=False, autocommit=False)()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


def user(db, name):
    u = User(email=f"{name}@example.com", password_hash="x")
    db.add(u)
    db.flush()
    return u


def family(db):
    """owner + admin + member, all in one household."""
    owner, admin, member = user(db, "owner"), user(db, "admin"), user(db, "member")
    household = create_household(db, "Home", creator_user_id=owner.id)
    for u, role in ((admin, "admin"), (member, "member")):
        add_member_by_email(db, household.id, owner.id, u.email)
        if role == "admin":
            change_role(db, household.id, owner.id, u.id, "admin")
    return household, owner, admin, member


def roles(db, household):
    return {m.user_id: m.role for m in db.scalars(
        select(HouseholdMember).where(HouseholdMember.household_id == household.id))}


def events(db, household, *, kind=None):
    query = select(HouseholdMembershipEvent).where(
        HouseholdMembershipEvent.household_id == household.id).order_by(HouseholdMembershipEvent.id)
    return [e for e in db.scalars(query) if kind is None or e.event_type == kind]


# ---- creating ---------------------------------------------------------------

def test_creator_becomes_the_only_owner_and_it_is_recorded(db):
    owner = user(db, "owner")

    household = create_household(db, "  Home  ", creator_user_id=owner.id)

    assert household.name == "Home"
    assert roles(db, household) == {owner.id: "owner"}
    [event] = events(db, household)
    assert (event.event_type, event.user_id, event.actor_user_id, event.role) == (
        "created", owner.id, owner.id, "owner")


def test_a_user_cannot_create_a_second_household(db):
    owner = user(db, "owner")
    create_household(db, "One", creator_user_id=owner.id)

    with pytest.raises(HouseholdConflictError):
        create_household(db, "Two", creator_user_id=owner.id)


@pytest.mark.parametrize("name", ["", "   ", "x" * 101])
def test_household_name_is_validated(db, name):
    with pytest.raises(ValueError):
        create_household(db, name, creator_user_id=user(db, "owner").id)


# ---- adding by e-mail -------------------------------------------------------

def test_owner_and_admin_can_add_a_registered_user_as_a_plain_member(db):
    household, owner, admin, _ = family(db)
    first, second = user(db, "first"), user(db, "second")

    add_member_by_email(db, household.id, owner.id, "  FIRST@example.com ")
    add_member_by_email(db, household.id, admin.id, second.email)

    assert roles(db, household)[first.id] == "member"
    assert roles(db, household)[second.id] == "member"
    added = events(db, household, kind="added")
    assert {(e.user_id, e.actor_user_id) for e in added} >= {(first.id, owner.id), (second.id, admin.id)}


def test_plain_member_cannot_add(db):
    household, _, _, member = family(db)
    user(db, "newcomer")

    with pytest.raises(HouseholdPermissionError):
        add_member_by_email(db, household.id, member.id, "newcomer@example.com")


def test_outsider_gets_not_found_not_forbidden(db):
    household, *_ = family(db)
    outsider = user(db, "outsider")

    with pytest.raises(HouseholdNotFoundError):
        add_member_by_email(db, household.id, outsider.id, "x@example.com")


def test_unknown_or_unavailable_emails_change_nothing_and_say_nothing(db):
    """No exception, no row, no event: the caller cannot tell these cases apart."""
    household, owner, *_ = family(db)
    other_owner = user(db, "other-owner")
    create_household(db, "Other", creator_user_id=other_owner.id)   # already in another household
    before_roles, before_events = roles(db, household), len(events(db, household))

    add_member_by_email(db, household.id, owner.id, "nobody@example.com")        # not registered
    add_member_by_email(db, household.id, owner.id, other_owner.email)           # in another household
    add_member_by_email(db, household.id, owner.id, owner.email)                 # already in this one

    assert roles(db, household) == before_roles
    assert len(events(db, household)) == before_events


# ---- removing ---------------------------------------------------------------

def test_owner_removes_admin_and_member_and_history_keeps_the_role_they_held(db):
    household, owner, admin, member = family(db)

    remove_member(db, household.id, owner.id, admin.id)
    remove_member(db, household.id, owner.id, member.id)

    assert roles(db, household) == {owner.id: "owner"}
    removed = {(e.user_id, e.role, e.actor_user_id) for e in events(db, household, kind="removed")}
    assert removed == {(admin.id, "admin", owner.id), (member.id, "member", owner.id)}


def test_admin_removes_plain_members_only(db):
    household, owner, admin, member = family(db)
    other_admin = user(db, "other-admin")
    add_member_by_email(db, household.id, owner.id, other_admin.email)
    change_role(db, household.id, owner.id, other_admin.id, "admin")

    with pytest.raises(HouseholdPermissionError):
        remove_member(db, household.id, admin.id, other_admin.id)   # another admin
    with pytest.raises(HouseholdPermissionError):
        remove_member(db, household.id, admin.id, owner.id)         # the owner
    remove_member(db, household.id, admin.id, member.id)            # a plain member: allowed

    assert member.id not in roles(db, household)


def test_plain_member_cannot_remove_anyone(db):
    household, owner, admin, member = family(db)

    with pytest.raises(HouseholdPermissionError):
        remove_member(db, household.id, member.id, admin.id)


def test_remove_rejects_self_and_strangers(db):
    household, owner, admin, _ = family(db)
    stranger = user(db, "stranger")

    with pytest.raises(HouseholdConflictError):
        remove_member(db, household.id, owner.id, owner.id)
    with pytest.raises(HouseholdNotFoundError):
        remove_member(db, household.id, owner.id, stranger.id)


# ---- roles and ownership ----------------------------------------------------

def test_only_the_owner_changes_roles_and_only_to_admin_or_member(db):
    household, owner, admin, member = family(db)

    change_role(db, household.id, owner.id, member.id, "admin")
    assert roles(db, household)[member.id] == "admin"
    change_role(db, household.id, owner.id, member.id, "member")
    assert roles(db, household)[member.id] == "member"

    with pytest.raises(HouseholdPermissionError):
        change_role(db, household.id, admin.id, member.id, "admin")
    with pytest.raises(ValueError):
        change_role(db, household.id, owner.id, member.id, "owner")     # owner changes only by transfer
    with pytest.raises(HouseholdConflictError):
        change_role(db, household.id, owner.id, owner.id, "admin")      # the owner cannot demote themselves


def test_changing_to_the_same_role_records_nothing(db):
    household, owner, _, member = family(db)
    before = len(events(db, household))

    change_role(db, household.id, owner.id, member.id, "member")

    assert len(events(db, household)) == before


def test_transfer_swaps_owner_and_admin_in_one_step_and_keeps_exactly_one_owner(db):
    household, owner, admin, member = family(db)

    transfer_ownership(db, household.id, owner.id, member.id)

    assert roles(db, household) == {owner.id: "admin", admin.id: "admin", member.id: "owner"}
    assert list(roles(db, household).values()).count("owner") == 1
    transfer_events = events(db, household, kind="ownership_transferred")
    assert [(e.user_id, e.actor_user_id, e.role) for e in transfer_events] == [(member.id, owner.id, "owner")]
    assert any(e.user_id == owner.id and e.role == "admin" for e in events(db, household, kind="role_changed"))


def test_transfer_is_owner_only_and_needs_a_real_other_member(db):
    household, owner, admin, _ = family(db)
    stranger = user(db, "stranger")

    with pytest.raises(HouseholdPermissionError):
        transfer_ownership(db, household.id, admin.id, owner.id)
    with pytest.raises(HouseholdConflictError):
        transfer_ownership(db, household.id, owner.id, owner.id)
    with pytest.raises(HouseholdNotFoundError):
        transfer_ownership(db, household.id, owner.id, stranger.id)


# ---- leaving ----------------------------------------------------------------

@pytest.mark.parametrize("who", ["admin", "member"])
def test_admin_and_member_can_leave_and_the_household_stays_active(db, who):
    household, owner, admin, member = family(db)
    leaver = {"admin": admin, "member": member}[who]

    leave_household(db, household.id, leaver.id)

    assert leaver.id not in roles(db, household)
    assert db.get(Household, household.id).archived_at is None
    left = events(db, household, kind="left")
    assert [(e.user_id, e.role) for e in left] == [(leaver.id, who)]
    assert get_my_household_brief(db, leaver.id) is None


def test_owner_with_other_members_must_transfer_first(db):
    household, owner, *_ = family(db)

    with pytest.raises(HouseholdConflictError):
        leave_household(db, household.id, owner.id)

    assert owner.id in roles(db, household)


def test_last_owner_leaving_archives_the_household_and_its_list_but_keeps_history(db):
    owner = user(db, "owner")
    household = create_household(db, "Home", creator_user_id=owner.id)
    shopping_list = create_shopping_list(db, "Weekly", household_id=household.id)
    item = add_shopping_list_item(db, shopping_list.id, product_name="Rice", quantity=Decimal("2"),
                                  unit="kg", created_by_user_id=owner.id)

    leave_household(db, household.id, owner.id)

    assert db.get(Household, household.id).archived_at is not None
    assert roles(db, household) == {}
    assert db.get(ShoppingList, shopping_list.id).archived_at is not None
    # nothing was deleted: the item and ALL its events are still there
    assert db.get(type(item), item.id) is not None
    assert {e.event_type for e in db.scalars(select(ItemEvent).where(ItemEvent.item_id == item.id))} == {
        "added", "archived"}
    assert [e.event_type for e in events(db, household)] == ["created", "archived", "left"]
    # and the user is free to start or join another household
    assert get_my_household_brief(db, owner.id) is None
    create_household(db, "Fresh start", creator_user_id=owner.id)


def test_an_archived_household_is_gone_for_every_operation(db):
    owner = user(db, "owner")
    household = create_household(db, "Home", creator_user_id=owner.id)
    leave_household(db, household.id, owner.id)
    other = user(db, "other")

    for call in (
        lambda: add_member_by_email(db, household.id, other.id, "x@example.com"),
        lambda: remove_member(db, household.id, other.id, owner.id),
        lambda: leave_household(db, household.id, other.id),
        lambda: get_household_view(db, household.id, other.id),
    ):
        with pytest.raises(HouseholdNotFoundError):
            call()


# ---- reading ----------------------------------------------------------------

def test_view_lists_members_owner_first_with_my_role(db):
    household, owner, admin, member = family(db)

    view = get_household_view(db, household.id, member.id)

    assert view.my_role == "member" and view.name == "Home"
    assert [(m.user_id, m.role) for m in view.members] == [
        (owner.id, "owner"), (admin.id, "admin"), (member.id, "member")]
    assert view.members[0].email == "owner@example.com"


def test_outsider_cannot_view_and_brief_matches_membership(db):
    household, owner, *_ = family(db)
    outsider = user(db, "outsider")

    with pytest.raises(HouseholdNotFoundError):
        get_household_view(db, household.id, outsider.id)
    assert get_my_household_brief(db, outsider.id) is None
    assert get_my_household_brief(db, owner.id) == (household.id, "Home", "owner")
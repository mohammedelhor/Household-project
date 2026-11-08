"""Household management: who belongs to a household and what each role may do.

HOW TO READ THIS FILE
---------------------
* Like services/shopping_lists.py, every function only FLUSHES. The route
  commits (or rolls back), so a change and its history row are saved together
  or not at all.
* `household_members` says who belongs RIGHT NOW: a row means access, no row
  means none (so a permission query that forgets a filter fails closed).
  `household_membership_events` keeps the STORY, append-only.
* A household has exactly ONE owner. The owner changes only through
  `transfer_ownership`, never through a role change.

THE RULES (decided with the project owner)
------------------------------------------
                          owner   admin   member
  see the members          yes     yes     yes
  add a member (email)     yes     yes     no
  remove a plain member    yes     yes     no
  remove an admin          yes     no      no
  change roles / transfer  yes     no      no
  leave                    only if alone (see leave_household)   yes   yes

NOT-A-MEMBER vs NOT-ALLOWED
---------------------------
Someone who is NOT in the household gets "not found" (404): the API must not
reveal which households exist. A member who lacks the role gets "forbidden"
(403): they already know the household exists.

CONCURRENCY
-----------
Every function that depends on the current roles first LOCKS the household row
(`SELECT ... FOR UPDATE`). Two requests on the same household then run one
after the other, so "two admins removing each other" or "owner leaves while
ownership is being transferred" cannot interleave. The locks are always taken
in the same order (household first), so they cannot deadlock. SQLite (used by
the unit tests) ignores FOR UPDATE, which is fine: it has one writer anyway.
"""

from __future__ import annotations

from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.db.models import (
    Household,
    HouseholdMember,
    HouseholdMembershipEvent,
    ShoppingList,
    User,
)
from backend.app.services.shopping_lists import archive_shopping_list

OWNER, ADMIN, MEMBER = "owner", "admin", "member"
MANAGERS = (OWNER, ADMIN)           # may add members
ASSIGNABLE_ROLES = (ADMIN, MEMBER)  # roles that change_role may give (never owner)


class HouseholdNotFoundError(Exception):
    """No such household for this user (it does not exist, is archived, or they are not in it).
    Also used for a member that is not in the household. The API answers 404."""


class HouseholdPermissionError(Exception):
    """The user is a member but their role does not allow this. The API answers 403."""


class HouseholdConflictError(Exception):
    """The request is valid but conflicts with the current state. The API answers 409."""


@dataclass(frozen=True)
class MemberView:
    user_id: int
    email: str
    role: str
    joined_at: datetime


@dataclass(frozen=True)
class HouseholdView:
    id: int
    name: str
    my_role: str
    members: list[MemberView]


# ---- small helpers ----------------------------------------------------------


def _record_event(
    db: Session,
    household_id: int,
    event_type: str,
    *,
    user_id: int | None,
    actor_user_id: int | None,
    role: str | None,
) -> None:
    """Append one row to the membership history, in the caller's transaction.

    `role` is the role concerned: the NEW role for created/added/role_changed/
    ownership_transferred, the role the person HELD for removed/left, and None
    for archived. One helper, so no code path can forget to leave a trace.
    """
    db.add(
        HouseholdMembershipEvent(
            household_id=household_id,
            user_id=user_id,
            actor_user_id=actor_user_id,
            event_type=event_type,
            role=role,
        )
    )


def _lock_household(db: Session, household_id: int) -> Household:
    """Lock the household row for this transaction and return it (active ones only)."""
    household = db.scalar(
        select(Household)
        .where(Household.id == household_id, Household.archived_at.is_(None))
        .with_for_update()
    )
    if household is None:
        raise HouseholdNotFoundError("Household not found.")
    return household


def _membership(db: Session, household_id: int, user_id: int) -> HouseholdMember | None:
    return db.scalar(
        select(HouseholdMember).where(
            HouseholdMember.household_id == household_id,
            HouseholdMember.user_id == user_id,
        )
    )


def _locked_actor(db: Session, household_id: int, actor_user_id: int) -> tuple[Household, HouseholdMember]:
    """Lock the household and return it with the ACTOR's membership.
    Not a member -> HouseholdNotFoundError (same answer as "no such household")."""
    household = _lock_household(db, household_id)
    actor = _membership(db, household_id, actor_user_id)
    if actor is None:
        raise HouseholdNotFoundError("Household not found.")
    return household, actor


def _clean_name(name: str) -> str:
    name = name.strip()
    if not name:
        raise ValueError("Household name cannot be empty.")
    if len(name) > 100:
        raise ValueError("Household name cannot exceed 100 characters.")
    return name


# ---- reading ----------------------------------------------------------------


def get_my_household_brief(db: Session, user_id: int) -> tuple[int, str, str] | None:
    """(household id, name, my role) for GET /auth/me, or None when I am in no household."""
    row = db.execute(
        select(Household.id, Household.name, HouseholdMember.role)
        .join(HouseholdMember, HouseholdMember.household_id == Household.id)
        .where(HouseholdMember.user_id == user_id, Household.archived_at.is_(None))
    ).first()
    return None if row is None else (row[0], row[1], row[2])


def get_household_view(db: Session, household_id: int, user_id: int) -> HouseholdView:
    """The household with all its members, for any member of it."""
    household = db.scalar(
        select(Household).where(Household.id == household_id, Household.archived_at.is_(None))
    )
    me = _membership(db, household_id, user_id)
    if household is None or me is None:
        raise HouseholdNotFoundError("Household not found.")

    rows = db.execute(
        select(HouseholdMember.user_id, User.email, HouseholdMember.role, HouseholdMember.joined_at)
        .join(User, User.id == HouseholdMember.user_id)
        .where(HouseholdMember.household_id == household_id)
        .order_by(HouseholdMember.joined_at, HouseholdMember.id)
    ).all()
    # Owner first, then admins, then members; ties keep the order they joined in.
    rank = {OWNER: 0, ADMIN: 1, MEMBER: 2}
    members = sorted(
        (MemberView(user_id=r[0], email=r[1], role=r[2], joined_at=r[3]) for r in rows),
        key=lambda m: rank[m.role],
    )
    return HouseholdView(id=household.id, name=household.name, my_role=me.role, members=members)


# ---- creating and joining ---------------------------------------------------


def create_household(db: Session, name: str, *, creator_user_id: int) -> Household:
    """Create a household; the creator becomes its owner.

    A user can be in ONE household only. The pre-check gives a clear message
    in the normal case; the database constraint `uq_household_member_user` is
    the real arbiter when two requests race (the loser hits IntegrityError).
    """
    name = _clean_name(name)

    if _membership_of_user(db, creator_user_id) is not None:
        raise HouseholdConflictError("You already belong to a household.")

    try:
        # A SAVEPOINT: if the constraint fires, only this block is undone and
        # the caller's session stays usable.
        with db.begin_nested():
            household = Household(name=name)
            db.add(household)
            db.flush()
            db.add(HouseholdMember(household_id=household.id, user_id=creator_user_id, role=OWNER))
            db.flush()
    except IntegrityError as exc:
        raise HouseholdConflictError("You already belong to a household.") from exc

    _record_event(db, household.id, "created",
                  user_id=creator_user_id, actor_user_id=creator_user_id, role=OWNER)
    db.flush()
    return household


def _membership_of_user(db: Session, user_id: int) -> HouseholdMember | None:
    return db.scalar(select(HouseholdMember).where(HouseholdMember.user_id == user_id))


def add_member_by_email(db: Session, household_id: int, actor_user_id: int, email: str) -> None:
    """Add an already-registered user to the household as a plain member.

    RETURNS NOTHING, ON PURPOSE. The caller answers the same "request received"
    whatever happened: no such account, account already in a household (this
    one or another), or success. So this endpoint cannot be used to find out
    which e-mail addresses are registered. The manager sees the outcome in the
    member list. Only a non-manager is refused, and that does not depend on
    the e-mail.
    """
    household, actor = _locked_actor(db, household_id, actor_user_id)
    if actor.role not in MANAGERS:
        raise HouseholdPermissionError("Only household owners and admins can add members.")

    target = db.scalar(select(User).where(User.email == email.strip().lower()))
    if target is None or _membership_of_user(db, target.id) is not None:
        return  # silently nothing: see the docstring

    try:
        with db.begin_nested():
            db.add(HouseholdMember(household_id=household.id, user_id=target.id, role=MEMBER))
            db.flush()
    except IntegrityError:
        return  # another request added them first: same silent answer

    _record_event(db, household.id, "added",
                  user_id=target.id, actor_user_id=actor_user_id, role=MEMBER)
    db.flush()


# ---- changing who is in, and with which role --------------------------------


def remove_member(db: Session, household_id: int, actor_user_id: int, target_user_id: int) -> None:
    """Remove someone else. Owners remove admins and members; admins only plain members."""
    household, actor = _locked_actor(db, household_id, actor_user_id)

    if target_user_id == actor_user_id:
        raise HouseholdConflictError("To leave the household use the leave endpoint.")

    target = _membership(db, household.id, target_user_id)
    if target is None:
        raise HouseholdNotFoundError("Member not found.")

    if actor.role == OWNER:
        pass  # may remove admins and members; the owner is the actor, so never the target here
    elif actor.role == ADMIN and target.role == MEMBER:
        pass
    else:
        raise HouseholdPermissionError("Your role does not allow removing this member.")

    held_role = target.role
    db.delete(target)
    _record_event(db, household.id, "removed",
                  user_id=target_user_id, actor_user_id=actor_user_id, role=held_role)
    db.flush()


def change_role(db: Session, household_id: int, actor_user_id: int, target_user_id: int, new_role: str) -> None:
    """Make a member an admin or a plain member. Owner only; never touches the owner's own role."""
    household, actor = _locked_actor(db, household_id, actor_user_id)
    if actor.role != OWNER:
        raise HouseholdPermissionError("Only the household owner can change roles.")

    if new_role not in ASSIGNABLE_ROLES:
        raise ValueError(f"Role must be one of {ASSIGNABLE_ROLES}; use transfer-ownership to change the owner.")
    if target_user_id == actor_user_id:
        raise HouseholdConflictError("The owner's role changes only by transferring ownership.")

    target = _membership(db, household.id, target_user_id)
    if target is None:
        raise HouseholdNotFoundError("Member not found.")

    if target.role == new_role:
        return  # nothing to change, nothing to record

    target.role = new_role
    _record_event(db, household.id, "role_changed",
                  user_id=target_user_id, actor_user_id=actor_user_id, role=new_role)
    db.flush()


def transfer_ownership(db: Session, household_id: int, actor_user_id: int, new_owner_user_id: int) -> None:
    """Hand ownership to another member; the old owner becomes an admin.

    ONE transaction, so there is never a moment with two owners or none.
    The old owner is demoted FIRST and flushed, then the new owner is
    promoted: that order also keeps a future "one owner per household" unique
    index happy, because each statement is checked on its own.
    """
    household, actor = _locked_actor(db, household_id, actor_user_id)
    if actor.role != OWNER:
        raise HouseholdPermissionError("Only the household owner can transfer ownership.")
    if new_owner_user_id == actor_user_id:
        raise HouseholdConflictError("You are already the owner.")

    target = _membership(db, household.id, new_owner_user_id)
    if target is None:
        raise HouseholdNotFoundError("Member not found.")

    actor.role = ADMIN
    db.flush()
    target.role = OWNER
    db.flush()

    # Two events, so the history alone can rebuild every role at any moment.
    _record_event(db, household.id, "role_changed",
                  user_id=actor_user_id, actor_user_id=actor_user_id, role=ADMIN)
    _record_event(db, household.id, "ownership_transferred",
                  user_id=new_owner_user_id, actor_user_id=actor_user_id, role=OWNER)
    db.flush()


def leave_household(db: Session, household_id: int, user_id: int) -> None:
    """Leave the household.

    * Admin or plain member: just leave.
    * Owner with other members: refused, transfer ownership first.
    * Owner who is the LAST member: leave, and the household is ARCHIVED
      together with its active shopping list (archived, never deleted: the
      history stays). Without this the user would stay stuck in a household
      they no longer use, because a user can be in only one household.
      All of it happens in this one transaction.
    """
    household, me = _locked_actor(db, household_id, user_id)

    if me.role == OWNER:
        others = db.scalar(
            select(func.count()).select_from(HouseholdMember).where(
                HouseholdMember.household_id == household.id,
                HouseholdMember.user_id != user_id,
            )
        )
        if others:
            raise HouseholdConflictError("Transfer ownership to another member before leaving.")

        active_list_id = db.scalar(
            select(ShoppingList.id).where(
                ShoppingList.household_id == household.id,
                ShoppingList.archived_at.is_(None),
            )
        )
        if active_list_id is not None:
            archive_shopping_list(db, active_list_id, actor_user_id=user_id)

        household.archived_at = datetime.now(timezone.utc)
        _record_event(db, household.id, "archived", user_id=None, actor_user_id=user_id, role=None)

    held_role = me.role
    db.delete(me)
    _record_event(db, household.id, "left", user_id=user_id, actor_user_id=user_id, role=held_role)
    db.flush()
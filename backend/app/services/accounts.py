"""Account management: change password, delete account.

WHY "DELETE" ANONYMIZES INSTEAD OF REMOVING THE ROW
---------------------------------------------------
`item_events` is APPEND-ONLY (a trigger forbids updating/deleting its rows),
so removing the user would force ON DELETE SET NULL on it, which the trigger
refuses. The row stays, with everything PERSONAL scrubbed:
    e-mail        -> deleted-<id>@deleted.invalid  (unique, never a real address)
    password hash -> hash of a random value nobody knows
    deleted_at    -> now
"""

import secrets
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.app.core.security import hash_password, verify_password
from backend.app.db.models import HouseholdMember, ShoppingList, User
from backend.app.services.households import leave_household
from backend.app.services.shopping_lists import archive_shopping_list


class WrongPasswordError(Exception):
    """The password given to confirm a sensitive action was not the account's."""


def _require_password(user: User, password: str) -> None:
    if not verify_password(password, user.password_hash):
        raise WrongPasswordError("The password is incorrect.")


def change_password(db: Session, user: User, current_password: str, new_password: str) -> None:
    """Replace the password. Tokens already issued stay valid until they expire
    (they are not stored server-side)."""
    _require_password(user, current_password)
    if new_password == current_password:
        raise ValueError("The new password must be different from the current one.")
    user.password_hash = hash_password(new_password)
    db.flush()


def delete_account(db: Session, user: User, password: str) -> None:
    """ONE transaction (the caller commits or rolls back everything):
      1. check the password again;
      2. leave the household (an owner with other members gets
         HouseholdConflictError and NOTHING changes; the last member archives it);
      3. archive the personal list(s);
      4. scrub personal data and set deleted_at.
    """
    _require_password(user, password)

    membership = db.scalar(select(HouseholdMember).where(HouseholdMember.user_id == user.id))
    if membership is not None:
        leave_household(db, membership.household_id, user.id)

    personal_list_ids = db.scalars(
        select(ShoppingList.id).where(
            ShoppingList.owner_user_id == user.id,
            ShoppingList.archived_at.is_(None),
        )
    ).all()
    for list_id in personal_list_ids:
        archive_shopping_list(db, list_id, actor_user_id=user.id)

    user.email = f"deleted-{user.id}@deleted.invalid"
    user.password_hash = hash_password(secrets.token_urlsafe(32))  # unusable
    user.deleted_at = datetime.now(timezone.utc)
    db.flush()
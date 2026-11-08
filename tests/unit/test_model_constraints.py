"""The unit CHECK constraints must be part of the MODELS, not only of the migrations.

WHY THIS TEST EXISTS
--------------------
A CheckConstraint only becomes part of a table if it is passed to the table:
inside `__table_args__` (or as a Column argument). Written as a loose statement
in the class body it creates an object that is thrown away, so SQLAlchemy's
metadata never learns about it. The migration still adds the constraint to
PostgreSQL, so the real database stays protected and nothing visibly breaks,
but the model no longer describes the database (and `alembic check` cannot
notice: it does not compare CHECK constraints). This test looks at the metadata
itself, so a misplaced constraint fails here.
"""
import pytest

from backend.app.core.units import SUPPORTED_UNITS
from backend.app.db.models import(
    Base, Household, HouseholdMembershipEvent, ItemEvent, Product, ShoppingListItem)

# table -> the unit constraint it must carry
UNIT_CONSTRAINTS = [
    (ShoppingListItem, "ck_shopping_list_item_unit_supported"),
    (Product, "ck_product_default_unit_supported"),
    (ItemEvent, "ck_item_event_unit_supported"),
]


def _check_texts(model) -> dict[str, str]:
    return {c.name: str(c.sqltext) for c in model.__table__.constraints
            if c.name and c.__class__.__name__ == "CheckConstraint"}


@pytest.mark.parametrize("model, name", UNIT_CONSTRAINTS)
def test_the_unit_constraint_is_on_the_table(model, name):
    assert name in _check_texts(model)


@pytest.mark.parametrize("model, name", UNIT_CONSTRAINTS)
def test_the_unit_constraint_lists_every_supported_unit(model, name):
    text = _check_texts(model)[name]
    for unit in SUPPORTED_UNITS:
        assert f"'{unit}'" in text


def test_every_named_check_in_the_models_belongs_to_a_table():
    """No constraint is registered twice or on the wrong table: each name is unique."""
    names = [c.name for table in Base.metadata.tables.values()
             for c in table.constraints if c.name]
    assert len(names) == len(set(names))
def test_membership_event_checks_are_on_the_table_and_list_every_event_type():
    """The event vocabulary lives in the DATABASE too: a typo in code cannot be stored."""
    checks = _check_texts(HouseholdMembershipEvent)
    for event_type in ("created", "added", "role_changed", "removed",
                       "left", "ownership_transferred", "archived"):
        assert f"'{event_type}'" in checks["ck_household_membership_event_type"]
    for role in ("owner", "admin", "member"):
        assert f"'{role}'" in checks["ck_household_membership_event_role"]


def test_household_can_be_archived_but_has_no_delete_path():
    # archived_at exists and is optional; membership history never cascades from a household.
    assert Household.__table__.c.archived_at.nullable
    foreign_keys = HouseholdMembershipEvent.__table__.c.household_id.foreign_keys
    assert all(fk.ondelete is None for fk in foreign_keys)
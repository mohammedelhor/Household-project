
from datetime import datetime
from decimal import Decimal

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Numeric,
    String,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import (
    DeclarativeBase,
    Mapped,
    mapped_column,
    relationship,
)
from backend.app.core.units import SUPPORTED_UNITS

def _unit_check_sql(column: str) -> str:
    """Build `column IN ('g', 'kg', ...)` from the single list of supported units.

    Why: the app already validates units (core/units.py), but the data
    engineering layer reads the database directly. A CHECK constraint makes
    the database itself refuse a bad unit, whoever the writer is.
    NOTE: migrations must keep a frozen literal copy of this list so old
    migrations never change when this list grows.
    """
    quoted = ", ".join(f"'{u}'" for u in sorted(SUPPORTED_UNITS))
    return f"{column} IN ({quoted})"

class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(
        primary_key=True,
        autoincrement=True,
    )

    email: Mapped[str] = mapped_column(
        String(255),
        unique=True,
        nullable=False,
        index=True,
    )

    password_hash: Mapped[str] = mapped_column(
        String(255),
        nullable=False,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    # Set when the person deletes their account. The row is KEPT but its
    # personal data (e-mail, password) is scrubbed: other tables point at the
    # user id, and item_events is append-only, so the row cannot simply be
    # removed. A deleted user can no longer sign in or use an old token.
    deleted_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    


class Household(Base):
    __tablename__ = "households"

    id: Mapped[int] = mapped_column(
        primary_key=True,
        autoincrement=True,
    )

    name: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )
    # An archived household is finished: it keeps its history (lists, item
    # events) but takes no new members or lists. It is never deleted, because
    # the data layer learns from its history. Set when its LAST member leaves,
    # so an archived household has no members (see services/households.py).
    archived_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )


    memberships: Mapped[list["HouseholdMember"]] = relationship(
        back_populates="household",
    )

    shopping_lists: Mapped[list["ShoppingList"]] = relationship(
        back_populates="household",
    )


class HouseholdMember(Base):
    __tablename__ = "household_members"

    __table_args__ = (
        UniqueConstraint(
            "household_id",
            "user_id",
            name="uq_household_member",
        ),
        UniqueConstraint(
            "user_id",
            name="uq_household_member_user",
        ),
        CheckConstraint(
            "role IN ('owner', 'admin', 'member')",
            name="ck_household_member_role",
        ),
        # مالك واحد على الأكثر لكل أسرة، تفرضه قاعدة البيانات نفسها
        # (فهرس فريد جزئي: ينظر فقط إلى الصفوف التي role='owner').
        # الخدمة تضمن ذلك أصلاً؛ هذا يمنع أي خطأ مستقبلي أو كتابة مباشرة.
        Index(
            "uq_one_owner_per_household",
            "household_id",
            unique=True,
            postgresql_where=text("role = 'owner'"),
            # اختبارات الوحدة تعمل على SQLite وتحتاج شرطها الخاص؛
            # بدونه يصبح معنى الفهرس "عضو واحد لكل أسرة".
            sqlite_where=text("role = 'owner'"),
        ),
    )

    id: Mapped[int] = mapped_column(
        primary_key=True,
        autoincrement=True,
    )

    household_id: Mapped[int] = mapped_column(
        ForeignKey("households.id", ondelete="CASCADE"),
        nullable=False,
    )

    user_id: Mapped[int] = mapped_column(
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
    )

    role: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="member",
    )

    joined_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    household: Mapped["Household"] = relationship(
        back_populates="memberships",
    )

    user: Mapped["User"] = relationship()
class HouseholdMembershipEvent(Base):
    """Append-only history of who joined, left or changed role in a household.

    WHY A SEPARATE TABLE
    `household_members` answers ONE question: "who belongs to this household
    right now?". Every permission check reads it, so a row there MEANS access
    and a missing row means none (it fails closed). Leaving deletes the row.
    That keeps the permission checks simple, but it would erase the story.
    This table keeps the story: rows are only ever INSERTED, never updated or
    deleted (the API's database role has no UPDATE/DELETE right on it).

    `user_id` is the member the event is about; `actor_user_id` is who did it
    (they differ when an admin removes someone). Both become NULL, not deleted
    events, if a user account is ever deleted. `role` is the member's role
    AFTER the event (NULL when no member is involved, e.g. `archived`).
    """

    __tablename__ = "household_membership_events"

    __table_args__ = (
        CheckConstraint(
            "event_type IN ('created', 'added', 'role_changed', 'removed', "
            "'left', 'ownership_transferred', 'archived')",
            name="ck_household_membership_event_type",
        ),
        CheckConstraint(
            "role IS NULL OR role IN ('owner', 'admin', 'member')",
            name="ck_household_membership_event_role",
        ),
        Index(
            "ix_household_membership_events_household_id_occurred_at",
            "household_id",
            "occurred_at",
        ),
        Index(
            "ix_household_membership_events_user_id_occurred_at",
            "user_id",
            "occurred_at",
        ),
    )

    id: Mapped[int] = mapped_column(
        primary_key=True,
        autoincrement=True,
    )

    household_id: Mapped[int] = mapped_column(
        ForeignKey("households.id"),
        nullable=False,
    )

    user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    actor_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    event_type: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
    )

    role: Mapped[str | None] = mapped_column(
        String(20),
        nullable=True,
    )

    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

class Product(Base):
    __tablename__ = "products"

    __table_args__ = (
        CheckConstraint(
            "length(trim(name)) > 0",
            name="ck_product_name_not_empty",
        ),
        CheckConstraint(
            "length(trim(normalized_name)) > 0",
            name="ck_product_normalized_name_not_empty",
        ),
        UniqueConstraint(
            "normalized_name",
            name="uq_product_normalized_name",
        ),
        CheckConstraint(
            f"default_unit IS NULL OR {_unit_check_sql('default_unit')}",
            name="ck_product_default_unit_supported",
        ),
    )

    id: Mapped[int] = mapped_column(
        primary_key=True,
        autoincrement=True,
    )

    name: Mapped[str] = mapped_column(
        String(200),
        nullable=False,
    )

    normalized_name: Mapped[str] = mapped_column(
        String(200),
        nullable=False,
    )

    default_unit: Mapped[str | None] = mapped_column(
        String(30),
        nullable=True,
    )

    category: Mapped[str | None] = mapped_column(
        String(100),
        nullable=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    is_active: Mapped[bool] = mapped_column(
        nullable=False,
        default=True,
        server_default=text("true"),
    )

    shopping_list_items: Mapped[list["ShoppingListItem"]] = relationship(
        back_populates="product",
    )
class ProductTranslation(Base):
    """The name a product SHOWS in one language.

    WHY a separate table (and not a column on products)?
      - A new language is just new ROWS; no schema change, no migration.
      - `products.name` stays the stable English key everything else
        (purchase history, predictions, seeds) points to via product_id.
    One row per (product, language), so a product has one display name
    per language.
    """

    __tablename__ = "product_translations"

    __table_args__ = (
        CheckConstraint(
            "length(trim(name)) > 0",
            name="ck_product_translation_name_not_empty",
        ),
        CheckConstraint(
            "length(trim(normalized_name)) > 0",
            name="ck_product_translation_normalized_not_empty",
        ),
        # Only names that are backed by something: data = seen on real
        # packaging, known = a standard word, verified = a native reviewer
        # confirmed it. 'review' is never stored.
        CheckConstraint(
            "verification IN ('data', 'known', 'verified')",
            name="ck_product_translation_verification",
        ),
        # A language code like 'ar' or 'en' (lower case, 2-3 letters).
        CheckConstraint(
            "length(language) BETWEEN 2 AND 3 AND language = lower(language)",
            name="ck_product_translation_language_code",
        ),
        # Two different products must NOT show the same name in one language,
        # otherwise the user sees two identical rows and cannot tell them apart.
        UniqueConstraint(
            "language",
            "normalized_name",
            name="uq_product_translation_lang_name",
        ),
    )

    product_id: Mapped[int] = mapped_column(
        ForeignKey("products.id", ondelete="CASCADE"),
        primary_key=True,
    )

    language: Mapped[str] = mapped_column(
        String(10),
        primary_key=True,
    )

    name: Mapped[str] = mapped_column(
        String(200),
        nullable=False,
    )

    # The search form (Arabic: no diacritics, unified alef/yaa/taa marbuta).
    normalized_name: Mapped[str] = mapped_column(
        String(200),
        nullable=False,
    )

    verification: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )


class ProductAlias(Base):
    """Another word people SEARCH with for a product (never shown as its name).

    Example: product 'Eggplant' -> aliases 'aubergine', 'brinjal'.
    The key rule: an alias points to exactly ONE product per language
    (the unique constraint below), so a search word can never be ambiguous.
    """

    __tablename__ = "product_aliases"

    __table_args__ = (
        CheckConstraint(
            "length(trim(alias)) > 0",
            name="ck_product_alias_not_empty",
        ),
        CheckConstraint(
            "length(trim(normalized_alias)) > 0",
            name="ck_product_alias_normalized_not_empty",
        ),
        CheckConstraint(
            "length(language) BETWEEN 2 AND 3 AND language = lower(language)",
            name="ck_product_alias_language_code",
        ),
        UniqueConstraint(
            "language",
            "normalized_alias",
            name="uq_product_alias_lang_normalized",
        ),
    )

    id: Mapped[int] = mapped_column(
        primary_key=True,
        autoincrement=True,
    )

    product_id: Mapped[int] = mapped_column(
        ForeignKey("products.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )

    language: Mapped[str] = mapped_column(
        String(10),
        nullable=False,
    )

    alias: Mapped[str] = mapped_column(
        String(200),
        nullable=False,
    )

    normalized_alias: Mapped[str] = mapped_column(
        String(200),
        nullable=False,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

class ShoppingList(Base):
    __tablename__ = "shopping_lists"

    __table_args__ = (
        CheckConstraint(
            """
            (owner_user_id IS NOT NULL AND household_id IS NULL)
            OR
            (owner_user_id IS NULL AND household_id IS NOT NULL)
            """,
            name="ck_shopping_list_exactly_one_owner",
        ),
        
        Index(
            "uq_personal_shopping_list_per_user",
            "owner_user_id",
            unique=True,
            postgresql_where=text(
                "owner_user_id IS NOT NULL AND archived_at IS NULL"
            ),
        ),
        Index(
            "uq_shared_shopping_list_per_household",
            "household_id",
            unique=True,
            postgresql_where=text(
                "household_id IS NOT NULL AND archived_at IS NULL"
            ),
        ),

    
    )

    id: Mapped[int] = mapped_column(
        primary_key=True,
        autoincrement=True,
    )

    owner_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id"),
        nullable=True,
    )

    household_id: Mapped[int | None] = mapped_column(
        ForeignKey("households.id"),
        nullable=True,
    )

    name: Mapped[str] = mapped_column(
        String(100),
        nullable=False,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    archived_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    owner: Mapped["User | None"] = relationship()

    household: Mapped["Household | None"] = relationship(
        back_populates="shopping_lists",
    )

    items: Mapped[list["ShoppingListItem"]] = relationship(
        back_populates="shopping_list",
    )


class ShoppingListItem(Base):
    __tablename__ = "shopping_list_items"

    __table_args__ = (
        CheckConstraint(
            "quantity > 0",
            name="ck_shopping_list_item_quantity_positive",
        ),
        CheckConstraint(
            "status IN ('needed', 'purchased')",
            name="ck_shopping_list_item_status",
        ),
        CheckConstraint(
            _unit_check_sql("unit"),
            name="ck_shopping_list_item_unit_supported",
        ),
    )

    id: Mapped[int] = mapped_column(
        primary_key=True,
        autoincrement=True,
    )

    list_id: Mapped[int] = mapped_column(
        ForeignKey("shopping_lists.id"),
        nullable=False,
        index=True,
    )
    product_id: Mapped[int | None] = mapped_column(
    ForeignKey(
        "products.id",
        ondelete="SET NULL",
        name="fk_shopping_list_items_product_id_products",
    ),
    nullable=True,
    index=True,
    )
    product_name: Mapped[str] = mapped_column(
        String(200),
        nullable=False,
    )

    quantity: Mapped[Decimal] = mapped_column(
        Numeric(12, 3),
        nullable=False,
    )

    unit: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
    )

    status: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
        default="needed",
    )
    
    created_by_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    archived_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True),
        nullable=True,
    )

    shopping_list: Mapped["ShoppingList"] = relationship(
        back_populates="items",
    )

    product: Mapped["Product | None"] = relationship(
        back_populates="shopping_list_items",
    )
    created_by: Mapped["User | None"] = relationship()
    events: Mapped[list["ItemEvent"]] = relationship(
        back_populates="item",
    )
    @property
    def category(self) -> str | None:
        """Aisle/category of the linked product (None for free-text items)."""
        return self.product.category if self.product is not None else None
    
class ItemEvent(Base):
    """Append-only history of what happened to a shopping-list item.

    WHY THIS TABLE EXISTS
    ShoppingListItem only stores the *current* state (status = needed /
    purchased). The data engineering layer needs the *history*: "rice was
    bought on the 3rd, again on the 19th" => consumption rate. A status
    column overwrites itself, so history would be lost. Rows here are only
    ever INSERTED, never updated or deleted.
    This is enforced by a database trigger (migration c4d8f2a61b73); the only exception is
    the ON DELETE SET NULL of product_id / actor_user_id. See backend/app/db/event_admin.py
    for the explicit correction path.

    Denormalized on purpose (product_id, quantity, unit, list_id are copied
    from the item at event time): analytics should not need to join back to
    mutable rows, and the values must stay as they were when it happened.
    """

    __tablename__ = "item_events"

    __table_args__ = (
        CheckConstraint(
            "event_type IN ('added', 'purchased', 'reverted', 'archived')",
            name="ck_item_event_type",
        ),
        CheckConstraint(
            "quantity > 0",
            name="ck_item_event_quantity_positive",
        ),
        CheckConstraint(
            _unit_check_sql("unit"),
            name="ck_item_event_unit_supported",
        ),
        # Typical DE query: "all events of this product over time".
        Index(
            "ix_item_events_product_id_occurred_at",
            "product_id",
            "occurred_at",
        ),
    )

    id: Mapped[int] = mapped_column(
        primary_key=True,
        autoincrement=True,
    )

    item_id: Mapped[int] = mapped_column(
        ForeignKey("shopping_list_items.id"),
        nullable=False,
        index=True,
    )

    # Copied from the item (see class docstring). Nullable because custom
    # items have no catalog product, and a deleted product must not delete
    # history.
    product_id: Mapped[int | None] = mapped_column(
        ForeignKey("products.id", ondelete="SET NULL"),
        nullable=True,
    )

    list_id: Mapped[int] = mapped_column(
        ForeignKey("shopping_lists.id"),
        nullable=False,
        index=True,
    )

    event_type: Mapped[str] = mapped_column(
        String(20),
        nullable=False,
    )

    quantity: Mapped[Decimal] = mapped_column(
        Numeric(12, 3),
        nullable=False,
    )

    unit: Mapped[str] = mapped_column(
        String(30),
        nullable=False,
    )

    actor_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    item: Mapped["ShoppingListItem"] = relationship(
        back_populates="events",
    )


class SuggestionFeedback(Base):
    """What a person told us about a suggestion: "not now", "never", "bought it
    elsewhere", or "start suggesting it again".

    APPEND-ONLY, like item_events. A later answer does not edit an earlier one;
    it is a NEW row, and the NEWEST row for a (scope, product) is the one that
    counts. Why: the history of "we suggested it and the person said no" is the
    most honest signal we will ever get about our own mistakes (it can later
    help evaluate and train suggestions), so it must never be rewritten.
    The real guard is privilege: scripts/setup_roles.py grants the API only
    SELECT and INSERT on this table.

    SCOPE
    -----
    Like a shopping list, a row belongs to EXACTLY ONE scope: a user (personal
    suggestions) or a household. Saying "never suggest milk" in the household
    scope must not hide the user's personal milk suggestion, and the other way
    round, because suggestions are per scope and never pooled.

    ACTIONS
    -------
    snoozed           hide until `snooze_until` (required for this action only)
    never             hide until a later 'resumed'
    bought_elsewhere  the purchase itself is recorded in item_events (through the
                      normal shopping-list code); this row only hides the
                      suggestion until the published file has caught up
    resumed           cancels an earlier 'snoozed' or 'never'
    """

    __tablename__ = "suggestion_feedback"

    __table_args__ = (
        CheckConstraint(
            """
            (scope_user_id IS NOT NULL AND scope_household_id IS NULL)
            OR
            (scope_user_id IS NULL AND scope_household_id IS NOT NULL)
            """,
            name="ck_suggestion_feedback_exactly_one_scope",
        ),
        CheckConstraint(
            "action IN ('snoozed', 'never', 'bought_elsewhere', 'resumed')",
            name="ck_suggestion_feedback_action",
        ),
        # A snooze needs an end date; no other action may carry one.
        CheckConstraint(
            """
            (action = 'snoozed' AND snooze_until IS NOT NULL)
            OR
            (action <> 'snoozed' AND snooze_until IS NULL)
            """,
            name="ck_suggestion_feedback_snooze_until",
        ),
        Index("ix_suggestion_feedback_user_product", "scope_user_id", "product_id", "occurred_at"),
        Index("ix_suggestion_feedback_household_product", "scope_household_id", "product_id", "occurred_at"),
    )

    id: Mapped[int] = mapped_column(primary_key=True, autoincrement=True)

    scope_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), nullable=True)
    scope_household_id: Mapped[int | None] = mapped_column(ForeignKey("households.id"), nullable=True)

    product_id: Mapped[int] = mapped_column(ForeignKey("products.id"), nullable=False)

    action: Mapped[str] = mapped_column(String(20), nullable=False)

    snooze_until: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)

    # Who answered (a household has several people). If the account is deleted
    # the row stays, only the name is dropped (same rule as item_events).
    actor_user_id: Mapped[int | None] = mapped_column(
        ForeignKey("users.id", ondelete="SET NULL"), nullable=True
    )

    occurred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
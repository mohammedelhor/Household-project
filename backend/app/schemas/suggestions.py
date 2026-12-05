"""Response shapes of the suggestions endpoint."""

from datetime import date, datetime
from typing import Literal
from decimal import Decimal


from pydantic import BaseModel, Field

Status = Literal["overdue", "due_soon", "not_yet", "unknown"]
ScopeType = Literal["household", "user"]
HistoryStrength = Literal["none", "short", "moderate", "long"]


class SuggestionRead(BaseModel):
    scope_type: ScopeType           # whose rhythm this is: a household or the user alone
    scope_id: int
    product_id: int
    product_name: str
    display_name: str | None = None  # the name to SHOW (?lang=ar); falls back to product_name
    last_purchase_date: date | None
    typical_gap_days: int | None
    expected_date: date | None
    days_until: int | None          # negative = overdue; worked out from TODAY
    status: Status                  # worked out from TODAY
    # How much history stands behind the date. NOT a probability of being right.
    history_strength: HistoryStrength
    gaps_used: int
    # Worked out from the user's CURRENT lists (not from the published file):
    already_on_list: bool = False   # an item of this product is waiting to be bought
    on_list_id: int | None = None   # the list it is on (the oldest such item's list)


class SuggestionsRead(BaseModel):
    generated_at: datetime
    as_of_date: date
    dataset_run_id: str
    stale: bool                     # the file is older than the configured limit
    suggestions: list[SuggestionRead]


class FeedbackCreate(BaseModel):
    """A person's answer about one suggestion."""
    scope_type: ScopeType
    scope_id: int
    product_id: int
    # snooze = "not right now" (7 days) | never = "stop suggesting this"
    # bought_elsewhere = "I bought it somewhere else" (a real purchase)
    # resume = "start suggesting it again"
    action: Literal["snooze", "never", "bought_elsewhere", "resume"]
    # Only for bought_elsewhere: the list the purchase is recorded on, and
    # optionally how much (default: 1 of the product's default unit).
    list_id: int | None = None
    quantity: Decimal | None = Field(default=None, gt=0)
    unit: str | None = None


class FeedbackRead(BaseModel):
    scope_type: ScopeType
    scope_id: int
    product_id: int
    action: Literal["snoozed", "never", "bought_elsewhere", "resumed"]
    snooze_until: datetime | None
    occurred_at: datetime


class HiddenSuggestionRead(BaseModel):
    """A suggestion the person switched off and could switch back on."""
    scope_type: ScopeType
    scope_id: int
    product_id: int
    product_name: str
    display_name: str | None = None  # the name to SHOW (?lang=ar); falls back to product_name
    action: Literal["snoozed", "never"]
    snooze_until: datetime | None
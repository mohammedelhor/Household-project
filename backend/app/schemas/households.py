"""Request and response shapes for household management."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


class HouseholdCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)

    @field_validator("name")
    @classmethod
    def strip_name(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Household name cannot be empty.")
        return value


class MemberAdd(BaseModel):
    """Who to add: the e-mail of an account that is already registered."""

    email: EmailStr

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.strip().lower()


class RoleChange(BaseModel):
    # "owner" is deliberately NOT allowed: ownership moves only through
    # POST .../transfer-ownership, so a household always has exactly one owner.
    role: Literal["admin", "member"]


class OwnershipTransfer(BaseModel):
    user_id: int = Field(gt=0)


class MemberRead(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    user_id: int
    email: EmailStr
    role: Literal["owner", "admin", "member"]
    joined_at: datetime


class HouseholdRead(BaseModel):
    """The household as the caller sees it: members, and the caller's own role
    (so a screen knows which buttons to offer without asking again)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    name: str
    my_role: Literal["owner", "admin", "member"]
    members: list[MemberRead]


class HouseholdBrief(BaseModel):
    """The short form inside GET /auth/me: just enough to know "am I in a household, and as what"."""

    id: int
    name: str
    role: Literal["owner", "admin", "member"]


class RequestReceived(BaseModel):
    """The ONE answer to "add this e-mail", whatever happened (see add_member_by_email)."""

    detail: str = "Request received. Check the member list for the result."
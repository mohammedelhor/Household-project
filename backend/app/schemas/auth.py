
from pydantic import BaseModel, ConfigDict, EmailStr, Field, field_validator


from backend.app.schemas.households import HouseholdBrief


class UserRegister(BaseModel):
    email: EmailStr
    password: str = Field(min_length=12, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.strip().lower()


class UserLogin(BaseModel):
    email: EmailStr
    password: str = Field(min_length=1, max_length=128)

    @field_validator("email")
    @classmethod
    def normalize_email(cls, value: str) -> str:
        return value.strip().lower()


class UserResponse(BaseModel):
    id: int
    email: EmailStr

    model_config = ConfigDict(from_attributes=True)
    

class CurrentUserResponse(UserResponse):
    """GET /auth/me: المستخدم + أسرته (null = ليس في أسرة)."""
    household: HouseholdBrief | None = None

class PasswordChange(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)
    new_password: str = Field(min_length=12, max_length=128)


class AccountDelete(BaseModel):
    # Re-typing the password proves it is really the owner, not someone
    # holding an unlocked phone.
    password: str = Field(min_length=1, max_length=128)

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"

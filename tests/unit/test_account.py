"""Change password and delete account, end to end through the real auth.

Unlike test_households_routes.py, nothing here replaces `get_current_user`:
people register and sign in for real, so "an old token stops working after the
account is deleted" is tested for real too.
"""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.app.db.database import get_db
from backend.app.db.models import Base, Household, HouseholdMembershipEvent, ShoppingList, User
from backend.app.main import app

PASSWORD = "correct-horse-battery"
NEW_PASSWORD = "another-long-password-1"
AUTH = "/api/v1/auth"


@pytest.fixture
def env():
    # In-memory SQLite shared by every request in the test (StaticPool keeps
    # ONE connection, otherwise each connection would see an empty database).
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    db = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)()
    previous = app.dependency_overrides.copy()

    def override_get_db():
        yield db

    # Only the database is replaced; the real get_current_user stays.
    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as client:
            yield client, db
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(previous)
        db.close()
        Base.metadata.drop_all(engine)
        engine.dispose()


def sign_up(client, email) -> dict:
    """Register and sign in; return the Authorization header."""
    assert client.post(f"{AUTH}/register", json={"email": email, "password": PASSWORD}).status_code == 201
    token = client.post(f"{AUTH}/login", json={"email": email, "password": PASSWORD}).json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


# ---- change password ---------------------------------------------------------

def test_change_password_then_only_the_new_one_signs_in(env):
    client, _ = env
    headers = sign_up(client, "a@example.com")

    response = client.post(f"{AUTH}/change-password", headers=headers,
                           json={"current_password": PASSWORD, "new_password": NEW_PASSWORD})

    assert response.status_code == 204
    assert client.post(f"{AUTH}/login", json={"email": "a@example.com", "password": PASSWORD}).status_code == 401
    assert client.post(f"{AUTH}/login", json={"email": "a@example.com", "password": NEW_PASSWORD}).status_code == 200


def test_wrong_current_password_is_403_not_401(env):
    # 401 would make the front end think the session ended and sign the person out.
    client, _ = env
    headers = sign_up(client, "a@example.com")

    response = client.post(f"{AUTH}/change-password", headers=headers,
                           json={"current_password": "not-my-password", "new_password": NEW_PASSWORD})

    assert response.status_code == 403
    assert client.post(f"{AUTH}/login", json={"email": "a@example.com", "password": PASSWORD}).status_code == 200


@pytest.mark.parametrize("new_password, expected", [
    (PASSWORD, 422),       # same as the current one
    ("short", 422),        # under 12 characters
])
def test_unacceptable_new_password_is_422(env, new_password, expected):
    client, _ = env
    headers = sign_up(client, "a@example.com")

    response = client.post(f"{AUTH}/change-password", headers=headers,
                           json={"current_password": PASSWORD, "new_password": new_password})

    assert response.status_code == expected


def test_account_endpoints_need_a_signed_in_user(env):
    client, _ = env

    assert client.post(f"{AUTH}/change-password",
                       json={"current_password": "x", "new_password": NEW_PASSWORD}).status_code == 401
    assert client.post(f"{AUTH}/delete-account", json={"password": "x"}).status_code == 401


# ---- delete account ----------------------------------------------------------

def test_wrong_password_deletes_nothing(env):
    client, db = env
    headers = sign_up(client, "a@example.com")

    response = client.post(f"{AUTH}/delete-account", headers=headers, json={"password": "not-my-password"})

    assert response.status_code == 403
    assert db.scalar(select(User).where(User.email == "a@example.com")).deleted_at is None


def test_deleted_account_is_anonymized_and_locked_out(env):
    client, db = env
    headers = sign_up(client, "a@example.com")
    client.post("/api/v1/shopping-lists", headers=headers, json={"name": "Weekly"})

    response = client.post(f"{AUTH}/delete-account", headers=headers, json={"password": PASSWORD})

    assert response.status_code == 204
    user = db.scalar(select(User).where(User.deleted_at.is_not(None)))
    assert user.email == f"deleted-{user.id}@deleted.invalid"        # no personal data left
    assert "a@example.com" not in user.email
    assert client.get(f"{AUTH}/me", headers=headers).status_code == 401   # the OLD token is dead
    assert client.post(f"{AUTH}/login", json={"email": "a@example.com", "password": PASSWORD}).status_code == 401
    assert db.scalar(select(ShoppingList).where(ShoppingList.owner_user_id == user.id)).archived_at is not None


def test_the_email_can_be_registered_again_after_deletion(env):
    client, _ = env
    headers = sign_up(client, "a@example.com")
    client.post(f"{AUTH}/delete-account", headers=headers, json={"password": PASSWORD})

    response = client.post(f"{AUTH}/register", json={"email": "a@example.com", "password": PASSWORD})

    assert response.status_code == 201


def test_a_plain_member_just_leaves_the_household(env):
    client, db = env
    owner = sign_up(client, "owner@example.com")
    member = sign_up(client, "member@example.com")
    household_id = client.post("/api/v1/households", headers=owner, json={"name": "Home"}).json()["id"]
    client.post(f"/api/v1/households/{household_id}/members", headers=owner, json={"email": "member@example.com"})

    response = client.post(f"{AUTH}/delete-account", headers=member, json={"password": PASSWORD})

    assert response.status_code == 204
    members = client.get("/api/v1/households/me", headers=owner).json()["members"]
    assert [m["email"] for m in members] == ["owner@example.com"]
    assert db.scalar(select(Household)).archived_at is None          # the household goes on


def test_the_last_member_archives_the_household(env):
    client, db = env
    headers = sign_up(client, "a@example.com")
    household_id = client.post("/api/v1/households", headers=headers, json={"name": "Home"}).json()["id"]

    response = client.post(f"{AUTH}/delete-account", headers=headers, json={"password": PASSWORD})

    assert response.status_code == 204
    assert db.get(Household, household_id).archived_at is not None
    events = db.scalars(select(HouseholdMembershipEvent.event_type)).all()
    assert "archived" in events and "left" in events              # the history is kept


def test_an_owner_with_other_members_must_transfer_first_and_nothing_changes(env):
    client, db = env
    owner = sign_up(client, "owner@example.com")
    sign_up(client, "member@example.com")
    household_id = client.post("/api/v1/households", headers=owner, json={"name": "Home"}).json()["id"]
    client.post(f"/api/v1/households/{household_id}/members", headers=owner, json={"email": "member@example.com"})
    client.post("/api/v1/shopping-lists", headers=owner, json={"name": "Mine"})

    response = client.post(f"{AUTH}/delete-account", headers=owner, json={"password": PASSWORD})

    assert response.status_code == 409
    assert db.scalar(select(User).where(User.email == "owner@example.com")).deleted_at is None
    assert client.get(f"{AUTH}/me", headers=owner).status_code == 200            # still signed in
    assert db.scalar(select(ShoppingList).where(ShoppingList.name == "Mine")).archived_at is None  # all-or-nothing
"""Household endpoints over HTTP: status codes, bodies and what must NOT leak.

The rules themselves are tested in test_households_service.py; here we check
that they reach the client correctly (404 vs 403 vs 409, uniform answers, ...).
"""

import pytest
from fastapi.testclient import TestClient

from backend.app.main import app
from tests.unit.test_shopping_routes import api_env, make_user  # noqa: F401  (fixture)

BASE = "/api/v1/households"


class World:
    """A tiny helper: several users, and `as_(user)` to act as one of them."""

    def __init__(self, client, db, active_user):
        self.client, self.db, self.active = client, db, active_user

    def user(self, name):
        user = make_user(f"{name}@example.com")
        self.db.add(user)
        self.db.commit()
        return user

    def as_(self, user):
        self.active["user"] = user
        return self.client


@pytest.fixture
def world(api_env):
    return World(*api_env)


def make_family(world):
    """owner (creates) + admin + member, returns (household_id, owner, admin, member)."""
    owner, admin, member = world.user("owner"), world.user("admin"), world.user("member")
    client = world.as_(owner)
    household_id = client.post(BASE, json={"name": "Home"}).json()["id"]
    client.post(f"{BASE}/{household_id}/members", json={"email": admin.email})
    client.post(f"{BASE}/{household_id}/members", json={"email": member.email})
    client.patch(f"{BASE}/{household_id}/members/{admin.id}", json={"role": "admin"})
    return household_id, owner, admin, member


def roles_of(response):
    return {m["email"].split("@")[0]: m["role"] for m in response.json()["members"]}


# ---- create and read --------------------------------------------------------

def test_create_returns_the_household_with_me_as_owner(world):
    owner = world.user("owner")

    response = world.as_(owner).post(BASE, json={"name": "  Home "})

    assert response.status_code == 201
    body = response.json()
    assert (body["name"], body["my_role"]) == ("Home", "owner")
    assert [(m["email"], m["role"]) for m in body["members"]] == [("owner@example.com", "owner")]


def test_second_household_is_a_conflict_and_bad_names_are_422(world):
    owner = world.user("owner")
    client = world.as_(owner)
    client.post(BASE, json={"name": "One"})

    assert client.post(BASE, json={"name": "Two"}).status_code == 409
    assert world.as_(world.user("fresh")).post(BASE, json={"name": "   "}).status_code == 422


def test_read_my_household_and_404_when_in_none(world):
    household_id, owner, admin, member = make_family(world)

    mine = world.as_(member).get(f"{BASE}/me")
    assert mine.status_code == 200
    assert mine.json()["my_role"] == "member"
    assert roles_of(mine) == {"owner": "owner", "admin": "admin", "member": "member"}
    assert world.as_(world.user("loner")).get(f"{BASE}/me").status_code == 404


@pytest.mark.parametrize("method, path, body", [
    ("post", BASE, {"name": "x"}),
    ("get", f"{BASE}/me", None),
    ("post", f"{BASE}/1/members", {"email": "a@example.com"}),
    ("delete", f"{BASE}/1/members/me", None),
    ("delete", f"{BASE}/1/members/2", None),
    ("patch", f"{BASE}/1/members/2", {"role": "admin"}),
    ("post", f"{BASE}/1/transfer-ownership", {"user_id": 2}),
])
def test_every_endpoint_requires_authentication(method, path, body):
    response = getattr(TestClient(app), method)(path, **({"json": body} if body else {}))

    assert response.status_code == 401


# ---- adding by e-mail: ONE answer for every outcome -------------------------

def test_adding_answers_identically_whatever_happened(world):
    household_id, owner, *_ = make_family(world)
    free = world.user("free")
    elsewhere = world.user("elsewhere")
    world.as_(elsewhere).post(BASE, json={"name": "Other"})
    client = world.as_(owner)

    answers = [
        client.post(f"{BASE}/{household_id}/members", json={"email": email})
        for email in ("nobody@example.com", elsewhere.email, owner.email, free.email)
    ]

    assert {(r.status_code, r.text) for r in answers} == {(answers[0].status_code, answers[0].text)}
    assert answers[0].status_code == 202
    # ...and only the member list tells the manager what really happened:
    emails = {m["email"] for m in client.get(f"{BASE}/me").json()["members"]}
    assert free.email in emails and "nobody@example.com" not in emails and elsewhere.email not in emails


def test_adding_is_refused_for_plain_members_and_hidden_from_outsiders(world):
    household_id, owner, admin, member = make_family(world)
    outsider = world.user("outsider")

    assert world.as_(member).post(f"{BASE}/{household_id}/members",
                                  json={"email": "x@example.com"}).status_code == 403
    assert world.as_(outsider).post(f"{BASE}/{household_id}/members",
                                    json={"email": "x@example.com"}).status_code == 404
    assert world.as_(admin).post(f"{BASE}/{household_id}/members",
                                 json={"email": "x@example.com"}).status_code == 202


def test_malformed_email_is_422(world):
    household_id, owner, *_ = make_family(world)

    assert world.as_(owner).post(f"{BASE}/{household_id}/members", json={"email": "not-an-email"}).status_code == 422


# ---- removing, roles, ownership --------------------------------------------

def test_remove_member_rules(world):
    household_id, owner, admin, member = make_family(world)

    assert world.as_(admin).delete(f"{BASE}/{household_id}/members/{owner.id}").status_code == 403
    assert world.as_(member).delete(f"{BASE}/{household_id}/members/{admin.id}").status_code == 403
    assert world.as_(owner).delete(f"{BASE}/{household_id}/members/{owner.id}").status_code == 409   # use leave
    assert world.as_(owner).delete(f"{BASE}/{household_id}/members/9999").status_code == 404
    assert world.as_(admin).delete(f"{BASE}/{household_id}/members/{member.id}").status_code == 204
    assert member.email.split("@")[0] not in roles_of(world.as_(owner).get(f"{BASE}/me"))


def test_change_role_rules(world):
    household_id, owner, admin, member = make_family(world)

    changed = world.as_(owner).patch(f"{BASE}/{household_id}/members/{member.id}", json={"role": "admin"})
    assert changed.status_code == 200 and roles_of(changed)["member"] == "admin"
    assert world.as_(admin).patch(f"{BASE}/{household_id}/members/{member.id}",
                                  json={"role": "member"}).status_code == 403
    # "owner" is not a role you can give: only transfer-ownership moves it
    assert world.as_(owner).patch(f"{BASE}/{household_id}/members/{member.id}",
                                  json={"role": "owner"}).status_code == 422


def test_transfer_ownership(world):
    household_id, owner, admin, member = make_family(world)

    assert world.as_(admin).post(f"{BASE}/{household_id}/transfer-ownership",
                                 json={"user_id": member.id}).status_code == 403
    done = world.as_(owner).post(f"{BASE}/{household_id}/transfer-ownership", json={"user_id": member.id})

    assert done.status_code == 200
    assert done.json()["my_role"] == "admin"                       # the old owner is now an admin
    assert roles_of(done) == {"owner": "admin", "admin": "admin", "member": "owner"}


# ---- leaving ----------------------------------------------------------------

def test_leaving_a_household(world):
    household_id, owner, admin, member = make_family(world)

    assert world.as_(member).delete(f"{BASE}/{household_id}/members/me").status_code == 204   # "me" is not parsed as a number
    assert world.as_(member).get(f"{BASE}/me").status_code == 404
    # the owner still has people with them: must transfer first
    assert world.as_(owner).delete(f"{BASE}/{household_id}/members/me").status_code == 409


def test_last_owner_leaving_archives_everything_and_frees_the_user(world):
    owner = world.user("owner")
    client = world.as_(owner)
    household_id = client.post(BASE, json={"name": "Home"}).json()["id"]
    client.post(f"/api/v1/households/{household_id}/shopping-list", json={"name": "Weekly"})

    assert client.delete(f"{BASE}/{household_id}/members/me").status_code == 204

    assert client.get(f"{BASE}/me").status_code == 404
    assert client.get("/api/v1/shopping-lists").json() == []                # its list is archived
    assert client.get(f"{BASE}/{household_id}/members/me").status_code in (404, 405)
    assert client.post(BASE, json={"name": "Fresh start"}).status_code == 201   # no longer stuck


# ---- /auth/me ---------------------------------------------------------------

def test_auth_me_reports_the_household_and_role(world):
    household_id, owner, admin, member = make_family(world)

    mine = world.as_(admin).get("/api/v1/auth/me").json()
    alone = world.as_(world.user("alone")).get("/api/v1/auth/me").json()

    assert mine["household"] == {"id": household_id, "name": "Home", "role": "admin"}
    assert alone["household"] is None
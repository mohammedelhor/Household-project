"""People can dismiss a suggestion: 'not now', 'never', 'bought elsewhere', 'resume'.

Same style as test_suggestions_api.py: the published file is written by hand,
the database is in memory, the clock is fixed so "7 days later" can be tested.
"""
import json
from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.app.api.routes.auth import get_current_user
from backend.app.api.routes.suggestions import get_now
from backend.app.core.config import settings
from backend.app.db.database import get_db
from backend.app.db.models import (
    Base, Household, HouseholdMember, ItemEvent, Product, ShoppingList, SuggestionFeedback, User,
)
from backend.app.main import app

NOW = datetime(2026, 11, 1, 12, tzinfo=timezone.utc)


def entry(product_id, name, expected, scope=("user", 1)):
    return {"scope_type": scope[0], "scope_id": scope[1], "product_id": product_id,
            "product_name": name, "last_purchase_date": "2026-10-20", "typical_gap_days": 5,
            "expected_date": expected, "history_strength": "long", "gaps_used": 8}


def payload(*entries, generated_at=NOW):
    return {"schema_version": 2, "generated_at": generated_at.isoformat(),
            "as_of_date": generated_at.date().isoformat(),
            "dataset": {"run_id": "r1", "input_fingerprint": "f" * 64}, "suggestions": list(entries)}


@pytest.fixture
def db():
    engine = create_engine("sqlite+pysqlite:///:memory:", connect_args={"check_same_thread": False},
                           poolclass=StaticPool)
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)()
    yield session
    session.close()
    engine.dispose()


@pytest.fixture
def world(db):
    """me (id 1) with a personal list and a household (id 1) list; another user
    (id 2) with their own personal list; products Milk (1) and Rice (2)."""
    me = User(email="me@example.com", password_hash="x")
    other = User(email="other@example.com", password_hash="x")
    db.add_all([me, other])
    db.flush()
    household = Household(name="Home")
    db.add(household)
    db.flush()
    db.add(HouseholdMember(household_id=household.id, user_id=me.id, role="owner"))
    milk = Product(name="Milk", normalized_name="milk", default_unit="liter")
    rice = Product(name="Rice", normalized_name="rice", default_unit="kg")
    my_list = ShoppingList(owner_user_id=me.id, name="Mine")
    home_list = ShoppingList(household_id=household.id, name="Home")
    other_list = ShoppingList(owner_user_id=other.id, name="Theirs")
    db.add_all([milk, rice, my_list, home_list, other_list])
    db.commit()
    return {"me": me, "other": other, "household": household, "milk": milk, "rice": rice,
            "my_list": my_list, "home_list": home_list, "other_list": other_list}


@pytest.fixture
def api(tmp_path, monkeypatch, db, world):
    path = tmp_path / "s.json"
    monkeypatch.setattr(settings, "suggestions_path", path)
    clock = {"now": NOW}
    previous = app.dependency_overrides.copy()
    app.dependency_overrides[get_current_user] = lambda: world["me"]
    app.dependency_overrides[get_db] = lambda: db
    app.dependency_overrides[get_now] = lambda: clock["now"]
    path.write_text(json.dumps(payload(
        entry(1, "Milk", "2026-10-30"),
        entry(2, "Rice", "2026-10-31"),
        entry(1, "Milk", "2026-10-30", scope=("household", 1)),
    )), encoding="utf-8")
    try:
        yield TestClient(app), clock, path
    finally:
        app.dependency_overrides.clear()
        app.dependency_overrides.update(previous)


def shown(http):
    return sorted((s["product_name"], s["scope_type"]) for s in http.get("/api/v1/suggestions").json()["suggestions"])


def answer(http, **body):
    base = {"scope_type": "user", "scope_id": 1, "product_id": 1}
    return http.post("/api/v1/suggestions/feedback", json={**base, **body})


def test_without_any_answer_everything_is_shown(api):
    http, _, _ = api
    assert shown(http) == [("Milk", "household"), ("Milk", "user"), ("Rice", "user")]


def test_snooze_hides_for_seven_days_then_it_comes_back(api):
    http, clock, _ = api
    assert answer(http, action="snooze").status_code == 201
    assert ("Milk", "user") not in shown(http)

    clock["now"] = NOW + timedelta(days=6, hours=23)
    assert ("Milk", "user") not in shown(http)
    clock["now"] = NOW + timedelta(days=7, minutes=1)
    assert ("Milk", "user") in shown(http)


def test_never_hides_until_resume(api):
    http, clock, _ = api
    answer(http, action="never")
    clock["now"] = NOW + timedelta(days=400)
    assert ("Milk", "user") not in shown(http)

    clock["now"] = NOW + timedelta(days=401)
    answer(http, action="resume")
    assert ("Milk", "user") in shown(http)


def test_the_newest_answer_wins_and_nothing_is_overwritten(api, db):
    http, clock, _ = api
    answer(http, action="snooze")
    clock["now"] = NOW + timedelta(hours=1)
    answer(http, action="never")
    rows = db.scalars(select(SuggestionFeedback).order_by(SuggestionFeedback.id)).all()
    assert [r.action for r in rows] == ["snoozed", "never"]          # history kept
    assert ("Milk", "user") not in shown(http)


def test_an_answer_in_one_scope_does_not_hide_the_other_scope(api):
    http, _, _ = api
    answer(http, scope_type="household", scope_id=1, action="never")
    assert ("Milk", "household") not in shown(http)
    assert ("Milk", "user") in shown(http)           # the personal milk is untouched


def test_other_scopes_and_unknown_products_are_404(api):
    http, _, _ = api
    assert answer(http, scope_id=2, action="never").status_code == 404                  # someone else's personal scope
    assert answer(http, scope_type="household", scope_id=99, action="never").status_code == 404
    assert answer(http, product_id=999, action="never").status_code == 404


def test_bought_elsewhere_records_a_real_purchase_and_hides_until_the_file_catches_up(api, db, world):
    http, clock, path = api
    r = answer(http, action="bought_elsewhere", list_id=world["my_list"].id, quantity="2")
    assert r.status_code == 201

    # A real purchase: the same two events as any purchase, with the person's quantity.
    events = db.scalars(select(ItemEvent).order_by(ItemEvent.id)).all()
    assert [(e.event_type, e.product_id, float(e.quantity), e.unit) for e in events] == [
        ("added", 1, 2.0, "liter"), ("purchased", 1, 2.0, "liter")]

    assert ("Milk", "user") not in shown(http)       # the file is older than the answer

    # The pipeline runs again AFTER the answer: the new file knows the purchase.
    later = NOW + timedelta(hours=2)
    clock["now"] = later
    path.write_text(json.dumps(payload(entry(1, "Milk", "2026-11-08"), generated_at=later)), encoding="utf-8")
    assert ("Milk", "user") in shown(http)


def test_bought_elsewhere_needs_a_list_of_the_same_scope(api, world):
    http, _, _ = api
    assert answer(http, action="bought_elsewhere").status_code == 422                       # no list
    assert answer(http, action="bought_elsewhere", list_id=world["other_list"].id).status_code == 404   # not mine
    assert answer(http, action="bought_elsewhere", list_id=world["home_list"].id).status_code == 404    # wrong scope


def test_a_failed_purchase_leaves_no_answer_behind(api, db, world):
    http, _, _ = api
    r = answer(http, action="bought_elsewhere", list_id=world["my_list"].id, unit="bag")      # unsupported unit
    assert r.status_code == 422
    assert db.scalars(select(SuggestionFeedback)).all() == []
    assert db.scalars(select(ItemEvent)).all() == []


def test_hidden_lists_only_what_is_switched_off(api):
    http, clock, _ = api
    answer(http, action="never")                                      # Milk, personal
    answer(http, product_id=2, action="snooze")                       # Rice, 7 days
    got = http.get("/api/v1/suggestions/hidden").json()
    assert [(h["product_name"], h["action"]) for h in got] == [("Milk", "never"), ("Rice", "snoozed")]

    clock["now"] = NOW + timedelta(days=8)                            # the snooze has ended
    got = http.get("/api/v1/suggestions/hidden").json()
    assert [h["product_name"] for h in got] == ["Milk"]


def test_the_database_refuses_a_malformed_answer(db, world):
    """The table protects itself: a snooze without an end date, and a row with two scopes."""
    base = dict(product_id=world["milk"].id, occurred_at=NOW)
    for bad in (dict(scope_user_id=1, action="snoozed"),                                  # no end date
                dict(scope_user_id=1, action="never", snooze_until=NOW),                  # end date on a non-snooze
                dict(scope_user_id=1, scope_household_id=1, action="never"),              # two scopes
                dict(action="never"),                                                     # no scope
                dict(scope_user_id=1, action="maybe")):                                   # unknown action
        db.add(SuggestionFeedback(**base, **bad))
        with pytest.raises(IntegrityError):
            db.commit()
        db.rollback()
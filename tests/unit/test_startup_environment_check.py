"""The API refuses to start on a database of another environment (no real database used)."""

import pytest
from fastapi.testclient import TestClient

from backend.app import main
from backend.app.core.config import settings
from backend.app.core.db_safety import EnvironmentMismatch


def test_startup_is_refused_when_the_database_says_it_is_another_environment(monkeypatch):
    monkeypatch.setattr(settings, "expected_db_environment", "production")

    def fake_require(url, expected):
        assert expected == "production"
        raise EnvironmentMismatch("WRONG DATABASE: expected 'production' but this database says it is 'dev'")

    monkeypatch.setattr(main, "require_environment", fake_require)

    with pytest.raises(EnvironmentMismatch):
        with TestClient(main.app):
            pass


def test_startup_checks_nothing_when_no_environment_is_expected(monkeypatch):
    monkeypatch.setattr(settings, "expected_db_environment", None)
    monkeypatch.setattr(main, "require_environment",
                        lambda *_: pytest.fail("must not ask the database"))

    with TestClient(main.app) as client:
        assert client.get("/health").status_code == 200
"""Settings shared by every UNIT test.

WHY THIS FILE EXISTS
--------------------
Several unit tests start the whole app with `with TestClient(app)`, and
starting the app runs its startup check: when the developer's `.env` sets
EXPECTED_DB_ENVIRONMENT, the API connects to the REAL database to read its
label. Unit tests must never depend on the developer's `.env` or on the
network (that made one test run take minutes on Neon, and would fail offline).
So for unit tests the startup check is switched off here; the check itself is
tested, with a fake database, in test_startup_environment_check.py.
"""

import pytest

from backend.app.core.config import settings


@pytest.fixture(autouse=True)
def no_startup_database_check(monkeypatch):
    monkeypatch.setattr(settings, "expected_db_environment", None)
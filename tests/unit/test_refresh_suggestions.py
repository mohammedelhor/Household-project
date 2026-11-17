"""The refresh chain: database -> extract -> clean -> suggest -> serving file.

Runs on SQLite with the synthetic generator (no external services), like
test_pipeline.py. The two things that matter most are tested here:
  1. a good run produces a file the API can read, and
  2. a FAILED run leaves the previous file exactly as it was.
"""
import json
from datetime import datetime, timezone

import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool

from backend.app.db.models import Base
from data_engineering.synthetic_data import PRODUCT_PROFILES, generate_history, write_to_database
from ml.refresh import refresh_suggestions

END = datetime(2026, 10, 31, tzinfo=timezone.utc)
NOW = datetime(2026, 11, 1, tzinfo=timezone.utc)


@pytest.fixture
def engine():
    engine = create_engine("sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool)
    Base.metadata.create_all(engine)
    items = generate_history(PRODUCT_PROFILES, end=END, days=180, seed=42)
    with Session(engine) as session:
        write_to_database(session, items)
        session.commit()
    yield engine
    engine.dispose()


def paths(tmp_path):
    return dict(raw_dir=tmp_path / "raw", clean_dir=tmp_path / "clean",
                serving_path=tmp_path / "serving" / "suggestions.json")


def test_publishes_a_file_the_api_can_read(engine, tmp_path):
    code = refresh_suggestions(engine=engine, now=NOW, **paths(tmp_path))

    assert code == 0
    payload = json.loads((tmp_path / "serving" / "suggestions.json").read_text(encoding="utf-8"))
    assert payload["schema_version"] == 2          # the version the API expects
    assert payload["generated_at"].startswith("2026-11-01")
    assert len(payload["suggestions"]) > 0
    first = payload["suggestions"][0]
    assert {"scope_type", "scope_id", "product_id", "expected_date", "history_strength"} <= set(first)


def test_a_failed_run_leaves_the_old_file_untouched(tmp_path, capsys):
    serving = tmp_path / "serving" / "suggestions.json"
    serving.parent.mkdir(parents=True)
    serving.write_text('{"old": true}', encoding="utf-8")
    broken = create_engine("sqlite://")            # no tables: the first query fails

    code = refresh_suggestions(engine=broken, now=NOW, **paths(tmp_path))

    assert code != 0
    assert serving.read_text(encoding="utf-8") == '{"old": true}'
    assert "NOT changed" in capsys.readouterr().out


def test_running_twice_gives_the_same_suggestions(engine, tmp_path):
    refresh_suggestions(engine=engine, now=NOW, **paths(tmp_path))
    first = json.loads((tmp_path / "serving" / "suggestions.json").read_text(encoding="utf-8"))
    refresh_suggestions(engine=engine, now=NOW, **paths(tmp_path))
    second = json.loads((tmp_path / "serving" / "suggestions.json").read_text(encoding="utf-8"))

    assert first["suggestions"] == second["suggestions"]
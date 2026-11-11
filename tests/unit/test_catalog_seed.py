"""The catalog seed: the real file is valid, and seeding is safe to repeat."""

from pathlib import Path

import pytest
from sqlalchemy import create_engine, func, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from backend.app.db.models import Base, Product
from backend.app.services.catalog_seed import CatalogFileError, load_rows, seed_catalog
from backend.app.services.product_service import create_product

SEED_FILE = Path(__file__).resolve().parents[2] / "data" / "reference" / "catalog_seed.csv"


@pytest.fixture
def db():
    engine = create_engine(
        "sqlite+pysqlite:///:memory:",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    session = sessionmaker(bind=engine, autoflush=False, expire_on_commit=False)()
    try:
        yield session
    finally:
        session.close()
        engine.dispose()


def write_csv(tmp_path, text):
    path = tmp_path / "c.csv"
    path.write_text(text, encoding="utf-8")
    return path


# ---- the real file -----------------------------------------------------------

def test_the_real_catalog_is_valid_and_has_at_least_200_products():
    rows = load_rows(SEED_FILE)  # raises if any line is bad (unit, empty, duplicate)
    assert len(rows) >= 200


def test_every_category_has_several_products():
    rows = load_rows(SEED_FILE)
    counts: dict[str, int] = {}
    for row in rows:
        counts[row.category] = counts.get(row.category, 0) + 1
    assert all(n >= 3 for n in counts.values()), counts


# ---- file validation ---------------------------------------------------------

def test_unknown_unit_is_reported_with_its_line(tmp_path):
    path = write_csv(tmp_path, "name,category,default_unit\nMilk,Dairy,liter\nRice,Grains,bag\n")
    with pytest.raises(CatalogFileError, match="Line 3"):
        load_rows(path)


def test_a_name_repeated_in_different_spelling_is_rejected(tmp_path):
    path = write_csv(tmp_path, "name,category,default_unit\nMilk,Dairy,liter\n  MILK ,Dairy,liter\n")
    with pytest.raises(CatalogFileError, match="repeats line 2"):
        load_rows(path)


def test_missing_cell_and_wrong_columns_are_rejected(tmp_path):
    with pytest.raises(CatalogFileError, match="required"):
        load_rows(write_csv(tmp_path, "name,category,default_unit\nMilk,,liter\n"))
    with pytest.raises(CatalogFileError, match="Expected columns"):
        load_rows(write_csv(tmp_path, "name,unit\nMilk,liter\n"))


def test_a_byte_order_mark_from_excel_is_tolerated(tmp_path):
    path = tmp_path / "c.csv"
    path.write_bytes(b"\xef\xbb\xbfname,category,default_unit\nMilk,Dairy,liter\n")
    assert len(load_rows(path)) == 1


# ---- seeding -----------------------------------------------------------------

def test_dry_run_writes_nothing(db):
    rows = load_rows(SEED_FILE)
    result = seed_catalog(db, rows, apply=False)
    assert len(result.created) == len(rows)
    assert db.scalar(select(func.count()).select_from(Product)) == 0


def test_apply_creates_everything_and_a_second_run_creates_nothing(db):
    rows = load_rows(SEED_FILE)
    first = seed_catalog(db, rows, apply=True)
    db.commit()
    second = seed_catalog(db, rows, apply=True)
    db.commit()

    assert len(first.created) == len(rows)
    assert second.created == []
    assert len(second.already_there) == len(rows)
    assert db.scalar(select(func.count()).select_from(Product)) == len(rows)


def test_a_product_a_user_already_made_is_not_duplicated_or_changed(db):
    create_product(db, "  milk ", default_unit="kg")  # same normalized name as "Milk"
    db.commit()
    rows = load_rows(SEED_FILE)

    result = seed_catalog(db, rows, apply=True)
    db.commit()

    assert "Milk" in result.already_there
    milk = db.scalar(select(Product).where(Product.normalized_name == "milk"))
    assert milk.default_unit == "kg"  # the existing one was left alone
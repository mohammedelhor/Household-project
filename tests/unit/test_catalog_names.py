"""Tests for Arabic normalization and the catalog-names loader.

These run on an in-memory SQLite database that THIS FILE creates, so they do
not depend on any shared fixture and never touch Neon. Constraints are tested
on PostgreSQL by the integration tests.
"""

from __future__ import annotations

from pathlib import Path

import pytest
from sqlalchemy import create_engine, select
from sqlalchemy.orm import Session

from backend.app.core.names import normalize_arabic
from backend.app.db.models import Base, Product, ProductAlias, ProductTranslation
from backend.app.services.catalog_names import (
    CatalogNamesError,
    load_name_rows,
    load_names,
)
from backend.app.services.product_service import normalize_product_name

HEADER = "english_name,category,default_unit,action,ar_display,ar_aliases,status,notes\n"


def write_csv(tmp_path: Path, *lines: str) -> Path:
    path = tmp_path / "names.csv"
    path.write_text(HEADER + "\n".join(lines) + "\n", encoding="utf-8")
    return path


@pytest.fixture()
def db():
    engine = create_engine("sqlite://")
    Base.metadata.create_all(engine)
    with Session(engine) as session:
        for name in ("Milk", "Laban", "Salt", "Flour", "Tahini"):
            session.add(
                Product(name=name, normalized_name=normalize_product_name(name), default_unit="piece", category="X")
            )
        session.commit()
        yield session


# ---------------------------------------------------------------- normalization
@pytest.mark.parametrize(
    ("typed", "expected"),
    [
        ("الحليب", "حليب"),  # leading ال dropped
        ("حَلِيب", "حليب"),  # diacritics removed
        ("مكرونــة", "مكرونه"),  # tatweel removed, ة -> ه
        ("أرز", "ارز"),  # hamza unified
        ("إندومي", "اندومي"),
        ("فاصوليا خضراء", "فاصوليا خضراء"),
        ("ال", "ال"),  # too short to strip
        ("الم", "الم"),
        ("  عيران   لبن ", "عيران لبن"),  # whitespace collapsed
        ("ذرى", "ذري"),  # ى -> ي
    ],
)
def test_normalize_arabic(typed, expected):
    assert normalize_arabic(typed) == expected


def test_normalize_arabic_variants_meet():
    assert normalize_arabic("الطحينة") == normalize_arabic("طحينه") == normalize_arabic("طَحِينَة")


# --------------------------------------------------------------------- the file
def test_only_trusted_statuses_are_loaded(tmp_path):
    path = write_csv(
        tmp_path,
        "Milk,Dairy,liter,existing,حليب,,data,",
        "Salt,Pantry,kg,existing,ملح,,known,",
        "Laban,Dairy,liter,new,لبن,عيران,verified,",
        "Flour,Pantry,kg,existing,دقيق,طحين,review,",
        "Tahini,Pantry,kg,existing,,,pending,",
    )
    parsed = load_name_rows(path)
    assert [r.english_name for r in parsed.rows] == ["Milk", "Salt", "Laban"]
    assert dict(parsed.skipped) == {"review": 1, "pending": 1}
    assert parsed.rows[2].aliases == ("عيران",)


def test_alias_equal_to_own_display_is_dropped(tmp_path):
    path = write_csv(tmp_path, "Milk,Dairy,liter,existing,حليب,الحليب;لبن حليب,data,")
    assert load_name_rows(path).rows[0].aliases == ("لبن حليب",)


def test_unloaded_rows_do_not_cause_conflicts(tmp_path):
    # The review row reuses the word of a loaded row; it is not loaded, so no clash.
    path = write_csv(
        tmp_path,
        "Milk,Dairy,liter,existing,حليب,,data,",
        "Laban,Dairy,liter,new,حليب,,review,",
    )
    assert len(load_name_rows(path).rows) == 1


def test_same_display_twice_is_rejected(tmp_path):
    path = write_csv(
        tmp_path,
        "Milk,Dairy,liter,existing,حليب,,data,",
        "Laban,Dairy,liter,new,الحليب,,data,",
    )
    with pytest.raises(CatalogNamesError, match="collides"):
        load_name_rows(path)


def test_alias_equal_to_another_display_is_rejected(tmp_path):
    path = write_csv(
        tmp_path,
        "Milk,Dairy,liter,existing,حليب,,data,",
        "Laban,Dairy,liter,new,لبن,حليب,data,",
    )
    with pytest.raises(CatalogNamesError, match="collides"):
        load_name_rows(path)


def test_all_problems_reported_together(tmp_path):
    path = write_csv(
        tmp_path,
        "Milk,Dairy,liter,existing,,,data,",  # missing display
        "Salt,Pantry,kg,existing,ملح,,maybe,",  # unknown status
        "Flour,Pantry,kg,existing,دقيق,,data",  # one column short
    )
    with pytest.raises(CatalogNamesError) as info:
        load_name_rows(path)
    assert len(info.value.problems) == 3


def test_wrong_header_is_rejected(tmp_path):
    path = tmp_path / "bad.csv"
    path.write_text("name,category\nMilk,Dairy\n", encoding="utf-8")
    with pytest.raises(CatalogNamesError, match="Expected columns"):
        load_name_rows(path)


# ------------------------------------------------------------------ the database
def rows_of(tmp_path, *lines):
    return load_name_rows(write_csv(tmp_path, *lines)).rows


def test_dry_run_writes_nothing(db, tmp_path):
    rows = rows_of(tmp_path, "Milk,Dairy,liter,existing,حليب,لبن حليب,data,")
    result = load_names(db, rows, apply=False)
    assert result.translations_created == ["Milk"]
    assert result.aliases_added == 1
    assert db.scalars(select(ProductTranslation)).all() == []
    assert db.scalars(select(ProductAlias)).all() == []


def test_apply_creates_then_second_run_changes_nothing(db, tmp_path):
    rows = rows_of(
        tmp_path,
        "Milk,Dairy,liter,existing,حليب,,data,",
        "Laban,Dairy,liter,new,لبن,عيران;روب,data,",
    )
    first = load_names(db, rows, apply=True)
    db.commit()
    assert len(first.translations_created) == 2 and first.aliases_added == 2

    second = load_names(db, rows, apply=True)
    db.commit()
    assert second.translations_created == [] and second.translations_updated == []
    assert second.translations_unchanged == 2
    assert second.aliases_added == 0 and second.aliases_removed == 0 and second.aliases_unchanged == 2
    assert len(db.scalars(select(ProductTranslation)).all()) == 2
    assert len(db.scalars(select(ProductAlias)).all()) == 2


def test_stored_normalized_form_is_the_search_key(db, tmp_path):
    load_names(db, rows_of(tmp_path, "Tahini,P,kg,existing,طحينة,,data,"), apply=True)
    db.commit()
    stored = db.scalars(select(ProductTranslation)).one()
    assert stored.name == "طحينة"  # display keeps the correct spelling
    assert stored.normalized_name == "طحينه"  # search key is normalized
    assert stored.language == "ar" and stored.verification == "data"


def test_verification_upgrade_updates_the_row(db, tmp_path):
    load_names(db, rows_of(tmp_path, "Milk,Dairy,liter,existing,حليب,,data,"), apply=True)
    db.commit()
    result = load_names(db, rows_of(tmp_path, "Milk,Dairy,liter,existing,حليب,,verified,"), apply=True)
    db.commit()
    assert result.translations_updated == ["Milk"]
    assert db.scalars(select(ProductTranslation)).one().verification == "verified"


def test_display_rename_updates_in_place(db, tmp_path):
    load_names(db, rows_of(tmp_path, "Flour,P,kg,existing,طحين,,data,"), apply=True)
    db.commit()
    load_names(db, rows_of(tmp_path, "Flour,P,kg,existing,دقيق,طحين,data,"), apply=True)
    db.commit()
    stored = db.scalars(select(ProductTranslation)).one()
    assert (stored.name, stored.normalized_name) == ("دقيق", "دقيق")
    assert db.scalars(select(ProductAlias)).one().alias == "طحين"


def test_alias_removed_from_csv_is_removed_from_db(db, tmp_path):
    load_names(db, rows_of(tmp_path, "Laban,D,liter,new,لبن,عيران;روب,data,"), apply=True)
    db.commit()
    result = load_names(db, rows_of(tmp_path, "Laban,D,liter,new,لبن,عيران,data,"), apply=True)
    db.commit()
    assert result.aliases_removed == 1
    assert [a.alias for a in db.scalars(select(ProductAlias))] == ["عيران"]


def test_alias_can_move_between_products(db, tmp_path):
    load_names(db, rows_of(tmp_path, "Milk,D,liter,existing,حليب,,data,", "Laban,D,liter,new,لبن,روب,data,"), apply=True)
    db.commit()
    load_names(db, rows_of(tmp_path, "Milk,D,liter,existing,حليب,روب,data,", "Laban,D,liter,new,لبن,,data,"), apply=True)
    db.commit()
    alias = db.scalars(select(ProductAlias)).one()
    milk_id = db.scalar(select(Product.id).where(Product.name == "Milk"))
    assert alias.product_id == milk_id


def test_missing_product_stops_everything(db, tmp_path):
    rows = rows_of(
        tmp_path,
        "Milk,Dairy,liter,existing,حليب,,data,",
        "Ghost,Dairy,liter,new,شبح,,data,",
    )
    with pytest.raises(CatalogNamesError, match="seed_catalog"):
        load_names(db, rows, apply=True)
    assert db.scalars(select(ProductTranslation)).all() == []  # nothing half-applied


def test_conflict_with_a_product_not_in_this_run(db, tmp_path):
    load_names(db, rows_of(tmp_path, "Milk,D,liter,existing,حليب,,data,"), apply=True)
    db.commit()
    # Laban now claims "حليب" (as display) while Milk is not part of this run.
    with pytest.raises(CatalogNamesError, match="already used"):
        load_names(db, rows_of(tmp_path, "Laban,D,liter,new,الحليب,,data,"), apply=True)


def test_alias_conflict_with_existing_display(db, tmp_path):
    load_names(db, rows_of(tmp_path, "Milk,D,liter,existing,حليب,,data,"), apply=True)
    db.commit()
    with pytest.raises(CatalogNamesError, match="already used"):
        load_names(db, rows_of(tmp_path, "Laban,D,liter,new,لبن,حليب,data,"), apply=True)


def test_status_downgrade_leaves_stored_names_alone(db, tmp_path):
    load_names(db, rows_of(tmp_path, "Milk,D,liter,existing,حليب,,data,"), apply=True)
    db.commit()
    # Row moved back to 'review': not loaded, so the stored name is untouched.
    rows = rows_of(tmp_path, "Milk,D,liter,existing,حليب,,review,")
    assert rows == []
    load_names(db, rows, apply=True)
    db.commit()
    assert db.scalars(select(ProductTranslation)).one().name == "حليب"
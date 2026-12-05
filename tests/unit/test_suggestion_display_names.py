"""?lang= on /suggestions and /suggestions/hidden.

The published suggestions file carries the English `product_name`. The Arabic
name is looked up at read time by product_id, so a name verified after the file
was built still shows, and a product with no Arabic name falls back to English.
"""

from backend.app.core.names import normalize_arabic
from backend.app.db.models import Product, ProductTranslation
from backend.app.services.product_service import normalize_product_name

from tests.unit.test_suggestions_api import (  # noqa: F401  (fixtures and helpers)
    client, db, entry, file_payload, me, publish,
)


def _product(db, english, arabic=None):
    product = Product(name=english, normalized_name=normalize_product_name(english))
    db.add(product)
    db.flush()
    if arabic:
        db.add(ProductTranslation(
            product_id=product.id, language="ar", name=arabic,
            normalized_name=normalize_arabic(arabic), verification="data",
        ))
    db.commit()
    return product


def test_suggestions_show_the_arabic_name_when_asked(client, db):
    http, path = client
    milk = _product(db, "Milk", "حليب")
    publish(path, file_payload(entry(milk.id, "Milk", "2026-10-30")))

    item = http.get("/api/v1/suggestions", params={"lang": "ar"}).json()["suggestions"][0]

    assert item["display_name"] == "حليب"
    assert item["product_name"] == "Milk"


def test_suggestions_without_lang_show_the_english_name(client, db):
    http, path = client
    milk = _product(db, "Milk", "حليب")
    publish(path, file_payload(entry(milk.id, "Milk", "2026-10-30")))

    assert http.get("/api/v1/suggestions").json()["suggestions"][0]["display_name"] == "Milk"


def test_a_suggestion_without_an_arabic_name_falls_back_to_english(client, db):
    http, path = client
    soap = _product(db, "Soap")
    publish(path, file_payload(entry(soap.id, "Soap", "2026-10-30")))

    assert http.get("/api/v1/suggestions", params={"lang": "ar"}).json()["suggestions"][0]["display_name"] == "Soap"


def test_a_product_missing_from_the_catalog_does_not_break_the_page(client, db):
    http, path = client
    publish(path, file_payload(entry(9999, "Ghost", "2026-10-30")))

    response = http.get("/api/v1/suggestions", params={"lang": "ar"})

    assert response.status_code == 200
    assert response.json()["suggestions"][0]["display_name"] == "Ghost"


def test_hidden_suggestions_show_the_arabic_name(client, db, me):
    http, path = client
    milk = _product(db, "Milk", "حليب")
    answer = http.post("/api/v1/suggestions/feedback", json={
        "scope_type": "user", "scope_id": me.id, "product_id": milk.id, "action": "never",
    })
    assert answer.status_code == 201

    hidden = http.get("/api/v1/suggestions/hidden", params={"lang": "ar"}).json()

    assert [(h["product_name"], h["display_name"]) for h in hidden] == [("Milk", "حليب")]

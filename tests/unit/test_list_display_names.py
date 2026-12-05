"""?lang= on the shopping-list endpoints: the name to SHOW for each item.

A list item stores `product_name` as it was when the item was added, and a
`product_id` when it came from the catalog. The Arabic name is looked up at
READ time by product_id, so a name that is verified later appears on lists that
already exist, and free-text items (no product_id) keep what the person typed.
"""

from backend.app.core.names import normalize_arabic
from backend.app.db.models import Product, ProductTranslation, ShoppingList, ShoppingListItem
from backend.app.services.product_service import normalize_product_name

from tests.unit.test_shopping_routes import api_env, make_user  # noqa: F401  (fixture)


def _setup(db, active_user):
    owner = make_user("owner@example.com")
    db.add(owner)
    db.flush()
    shopping_list = ShoppingList(name="Groceries", owner_user_id=owner.id)
    db.add(shopping_list)
    db.commit()
    active_user["user"] = owner
    return owner, shopping_list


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


def _item(db, owner, shopping_list, name, product=None):
    item = ShoppingListItem(
        list_id=shopping_list.id, product_id=product.id if product else None,
        product_name=name, quantity=1, unit="piece", status="needed",
        created_by_user_id=owner.id,
    )
    db.add(item)
    db.commit()
    return item


def test_items_show_the_arabic_name_when_asked(api_env):
    client, db, active_user = api_env
    owner, shopping_list = _setup(db, active_user)
    milk = _product(db, "Milk", "حليب")
    _item(db, owner, shopping_list, "Milk", milk)

    item = client.get(f"/api/v1/shopping-lists/{shopping_list.id}/items", params={"lang": "ar"}).json()[0]

    assert item["display_name"] == "حليب"
    assert item["product_name"] == "Milk"      # the stored name is never rewritten


def test_without_lang_the_display_name_is_the_stored_name(api_env):
    client, db, active_user = api_env
    owner, shopping_list = _setup(db, active_user)
    _item(db, owner, shopping_list, "Milk", _product(db, "Milk", "حليب"))

    item = client.get(f"/api/v1/shopping-lists/{shopping_list.id}/items").json()[0]

    assert item["display_name"] == "Milk"


def test_free_text_and_untranslated_items_keep_their_name(api_env):
    client, db, active_user = api_env
    owner, shopping_list = _setup(db, active_user)
    _item(db, owner, shopping_list, "my special sauce")                       # no product_id
    _item(db, owner, shopping_list, "Shampoo", _product(db, "Shampoo"))       # no Arabic name yet

    items = client.get(f"/api/v1/shopping-lists/{shopping_list.id}/items", params={"lang": "ar"}).json()

    assert {i["product_name"]: i["display_name"] for i in items} == {
        "my special sauce": "my special sauce", "Shampoo": "Shampoo",
    }


def test_a_name_verified_later_shows_on_an_existing_list(api_env):
    client, db, active_user = api_env
    owner, shopping_list = _setup(db, active_user)
    rice = _product(db, "Rice")
    _item(db, owner, shopping_list, "Rice", rice)
    url = f"/api/v1/shopping-lists/{shopping_list.id}/items"
    assert client.get(url, params={"lang": "ar"}).json()[0]["display_name"] == "Rice"

    db.add(ProductTranslation(product_id=rice.id, language="ar", name="رز",
                              normalized_name="رز", verification="verified"))
    db.commit()

    assert client.get(url, params={"lang": "ar"}).json()[0]["display_name"] == "رز"


def test_adding_an_item_returns_its_display_name(api_env):
    client, db, active_user = api_env
    _, shopping_list = _setup(db, active_user)
    milk = _product(db, "Milk", "حليب")

    response = client.post(
        f"/api/v1/shopping-lists/{shopping_list.id}/items", params={"lang": "ar"},
        json={"product_id": milk.id, "quantity": "1", "unit": "liter"},
    )

    assert response.status_code == 201
    assert response.json()["display_name"] == "حليب"
    assert response.json()["product_name"] == "Milk"


def test_changing_status_returns_its_display_name(api_env):
    client, db, active_user = api_env
    owner, shopping_list = _setup(db, active_user)
    item = _item(db, owner, shopping_list, "Milk", _product(db, "Milk", "حليب"))

    response = client.patch(
        f"/api/v1/shopping-list-items/{item.id}/status", params={"lang": "ar"},
        json={"status": "purchased"},
    )

    assert response.status_code == 200
    assert response.json()["display_name"] == "حليب"


def test_lang_is_validated_on_lists_too(api_env):
    client, db, active_user = api_env
    _, shopping_list = _setup(db, active_user)

    response = client.get(f"/api/v1/shopping-lists/{shopping_list.id}/items", params={"lang": "arabic-egypt"})

    assert response.status_code == 422

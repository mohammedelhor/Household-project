"""Shopping-list items expose their product's category.

WHY: the printed/shared list is grouped by aisle (Dairy, Produce...).
The category lives on Product, so the API derives it for each item
instead of copying it (a copy could go stale). Free-text items have no
product, so their category is null and clients show them under "Other".
"""
from tests.unit.test_shopping_routes import api_env, make_user  # noqa: F401
from backend.app.db.models import Product, ShoppingList, ShoppingListItem


def test_items_include_category_from_product(api_env):
    client, db, active_user = api_env
    owner = make_user("cat-owner@example.com")
    db.add(owner)
    db.flush()

    product = Product(name="Milk", normalized_name="milk", category="Dairy", default_unit="liter")
    shopping_list = ShoppingList(name="Groceries", owner_user_id=owner.id)
    db.add_all([product, shopping_list])
    db.flush()
    db.add_all(
        [
            ShoppingListItem(
                list_id=shopping_list.id, product_id=product.id,
                product_name="Milk", quantity=1, unit="liter",
                status="needed", created_by_user_id=owner.id,
            ),
            ShoppingListItem(
                list_id=shopping_list.id, product_name="Birthday candles",
                quantity=1, unit="piece", status="needed",
                created_by_user_id=owner.id,
            ),
        ]
    )
    db.commit()
    active_user["user"] = owner

    rows = client.get(
        f"/api/v1/shopping-lists/{shopping_list.id}/items"
    ).json()
    by_name = {r["product_name"]: r["category"] for r in rows}

    assert by_name == {"Milk": "Dairy", "Birthday candles": None}
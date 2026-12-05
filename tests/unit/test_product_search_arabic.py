"""GET /products?search=: finding products by their ARABIC name or search alias.

The catalog keeps one canonical English name per product, plus (per language) a
display name and search aliases (product_translations / product_aliases). These
tests pin down what a person typing Arabic must get, and that English search
and the English fallback are unchanged.
"""

from backend.app.core.names import has_arabic, normalize_arabic, search_forms
from backend.app.db.models import Product, ProductAlias, ProductTranslation
from backend.app.services.product_service import normalize_product_name

from tests.unit.test_shopping_routes import api_env, make_user  # noqa: F401  (fixture)


def _login(db, active_user):
    user = make_user("a@example.com")
    db.add(user)
    db.commit()
    active_user["user"] = user


def _product(db, english, arabic=None, aliases=(), *, status="data"):
    """A catalog product, optionally with an Arabic display name and aliases."""
    product = Product(name=english, normalized_name=normalize_product_name(english))
    db.add(product)
    db.flush()
    if arabic:
        db.add(ProductTranslation(
            product_id=product.id, language="ar", name=arabic,
            normalized_name=normalize_arabic(arabic), verification=status,
        ))
    for alias in aliases:
        db.add(ProductAlias(
            product_id=product.id, language="ar", alias=alias,
            normalized_alias=normalize_arabic(alias),
        ))
    db.commit()
    return product


def _search(client, text, **params):
    return client.get("/api/v1/products", params={"search": text, **params})


def _names(response):
    return [item["name"] for item in response.json()]


# ------------------------------------------------------------------ helpers
def test_has_arabic():
    assert has_arabic("حليب")
    assert has_arabic("milk حليب")
    assert not has_arabic("milk 2%")


def test_search_forms_adds_a_loose_form_for_unfinished_article():
    # "الحل" is not yet 5 letters, so the strict key keeps "ال"; the loose form drops it.
    assert search_forms("الحل") == ("الحل", "حل")
    assert search_forms("حليب") == ("حليب",)
    assert search_forms("   ") == ()


# ------------------------------------------------------------------- search
def test_arabic_display_name_finds_the_product(api_env):
    client, db, active_user = api_env
    _login(db, active_user)
    _product(db, "Milk", "حليب")
    _product(db, "Rice", "رز")

    assert _names(_search(client, "حليب")) == ["Milk"]


def test_article_diacritics_and_ta_marbuta_do_not_matter(api_env):
    client, db, active_user = api_env
    _login(db, active_user)
    _product(db, "Tahini", "طحينة")

    for typed in ("الطحينة", "طحينه", "طَحِينَة", "طحين"):
        assert _names(_search(client, typed)) == ["Tahini"], typed


def test_unfinished_word_with_article_still_matches(api_env):
    client, db, active_user = api_env
    _login(db, active_user)
    _product(db, "Milk", "حليب")

    # The person is typing "الحليب": at "الحل" the strict key would miss.
    assert _names(_search(client, "الحل")) == ["Milk"]


def test_alias_finds_the_product_but_is_never_the_display_name(api_env):
    client, db, active_user = api_env
    _login(db, active_user)
    _product(db, "Laban", "لبن", aliases=("عيران",))

    response = _search(client, "عيران", lang="ar")

    assert _names(response) == ["Laban"]
    assert response.json()[0]["display_name"] == "لبن"


def test_arabic_search_works_in_an_english_ui(api_env):
    client, db, active_user = api_env
    _login(db, active_user)
    _product(db, "Milk", "حليب")

    response = _search(client, "حليب", lang="en")

    assert response.json()[0]["display_name"] == "Milk"


def test_names_that_start_with_the_text_come_first(api_env):
    client, db, active_user = api_env
    _login(db, active_user)
    _product(db, "Condensed milk", "حليب مكثف")
    _product(db, "Milk", "حليب")
    _product(db, "Chocolate milk", "شوكولاتة بحليب")

    # exact ("حليب") first, then the one that STARTS with it, then the one that only contains it
    assert _names(_search(client, "حليب")) == ["Milk", "Condensed milk", "Chocolate milk"]


def test_exact_match_comes_before_longer_names_that_start_the_same(api_env):
    client, db, active_user = api_env
    _login(db, active_user)
    # English names chosen so the ALPHABETICAL order would put "Condensed milk" first.
    _product(db, "Condensed milk", "حليب مكثف")
    _product(db, "Milk", "حليب")
    _product(db, "Evaporated milk", "حليب مبخر")

    assert _names(_search(client, "حليب"))[0] == "Milk"
    assert _names(_search(client, "الحليب"))[0] == "Milk"   # same word with the article


def test_exact_alias_comes_first(api_env):
    client, db, active_user = api_env
    _login(db, active_user)
    _product(db, "Laban", "لبن", aliases=("عيران",))
    _product(db, "Ayran drink", "عيران بالنعناع")

    assert _names(_search(client, "عيران"))[0] == "Laban"


def test_exact_english_name_comes_first(api_env):
    client, db, active_user = api_env
    _login(db, active_user)
    _product(db, "Milk powder")
    _product(db, "Milk")

    assert _names(_search(client, "milk"))[0] == "Milk"


def test_english_search_is_unchanged_and_ignores_the_arabic_tables(api_env):
    client, db, active_user = api_env
    _login(db, active_user)
    _product(db, "Milk", "حليب")
    _product(db, "Buttermilk")

    assert _names(_search(client, "mil")) == ["Milk", "Buttermilk"]


def test_inactive_product_is_not_found_by_its_arabic_name(api_env):
    client, db, active_user = api_env
    _login(db, active_user)
    product = _product(db, "Old thing", "قديم")
    product.is_active = False
    db.commit()

    assert _search(client, "قديم").json() == []


def test_percent_in_arabic_search_is_not_a_wildcard(api_env):
    client, db, active_user = api_env
    _login(db, active_user)
    _product(db, "Milk", "حليب")

    assert _search(client, "ح%").json() == []


# ------------------------------------------------------------ display name
def test_display_name_is_the_translation_when_asked(api_env):
    client, db, active_user = api_env
    _login(db, active_user)
    _product(db, "Milk", "حليب")

    item = _search(client, "milk", lang="ar").json()[0]

    assert item["name"] == "Milk"            # canonical key, never translated
    assert item["display_name"] == "حليب"


def test_untranslated_product_falls_back_to_english(api_env):
    client, db, active_user = api_env
    _login(db, active_user)
    _product(db, "Shampoo")                   # no Arabic name yet

    item = _search(client, "shampoo", lang="ar").json()[0]

    assert item["display_name"] == "Shampoo"


def test_without_lang_the_display_name_is_english(api_env):
    client, db, active_user = api_env
    _login(db, active_user)
    _product(db, "Milk", "حليب")

    assert _search(client, "milk").json()[0]["display_name"] == "Milk"


def test_lang_is_validated(api_env):
    client, db, active_user = api_env
    _login(db, active_user)

    assert _search(client, "milk", lang="arabic-egypt").status_code == 422


def test_read_one_product_also_has_a_display_name(api_env):
    client, db, active_user = api_env
    _login(db, active_user)
    product = _product(db, "Milk", "حليب")

    item = client.get(f"/api/v1/products/{product.id}", params={"lang": "ar"}).json()

    assert item["display_name"] == "حليب"


import re
import unicodedata

from sqlalchemy import case, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session
from backend.app.core.units import normalize_unit

from backend.app.core.names import has_arabic, search_forms
from backend.app.db.models import Product, ProductAlias, ProductTranslation

class ProductAlreadyExistsError(ValueError):
    """A product with the same normalized name already exists.

    Subclasses ValueError so existing `except ValueError` callers keep
    working, but the API can now tell "duplicate" (409) from "invalid
    input" (422) by TYPE instead of searching the message text.
    """

def normalize_product_name(name: str) -> str:
    """Normalize a product name for consistent matching."""
    if not isinstance(name, str):
        raise TypeError("Product name must be a string.")

    normalized = unicodedata.normalize("NFKC", name)
    normalized = re.sub(r"\s+", " ", normalized).strip().casefold()

    if not normalized:
        raise ValueError("Product name cannot be empty.")

    return normalized



def create_product(
    db: Session,
    name: str,
    default_unit: str | None = None,
    category: str | None = None,
) -> Product:
    """Create a product without committing the caller's transaction."""
    normalized_name = normalize_product_name(name)

    clean_name = name.strip()
    if len(clean_name) > 200:
        raise ValueError("Product name cannot exceed 200 characters.")

    if default_unit is not None:
        default_unit = default_unit.strip() or None

        if default_unit is not None:
            default_unit = normalize_unit(default_unit)
    
    if category is not None:
        category = category.strip() or None
        if category is not None and len(category) > 100:
            raise ValueError("Category cannot exceed 100 characters.")

    existing_product = db.scalar(
        select(Product).where(
            Product.normalized_name == normalized_name
        )
    )

    if existing_product is not None:
        raise ProductAlreadyExistsError(
            "A product with this name already exists."
        )

    product = Product(
        name=clean_name,
        normalized_name=normalized_name,
        default_unit=default_unit,
        category=category,
    )

    # Two requests can pass the "already exists?" check above at the same
    # time; the UNIQUE constraint then rejects the second INSERT. We run the
    # INSERT inside a SAVEPOINT (begin_nested) so only this insert is undone.
    # The old code called db.rollback(), which also threw away the caller's
    # other pending work, contradicting this function's own docstring.
    
    try:
        with db.begin_nested():
            db.add(product)
            db.flush()
    except IntegrityError as exc:
        raise ProductAlreadyExistsError(
            "A product with this name already exists."
        ) from exc

    return product

def get_product_by_id(db: Session, product_id: int) -> Product | None:
    """Return a product by its ID, or None if it does not exist."""
    return db.get(Product, product_id)


def get_product_by_name(db: Session, name: str) -> Product | None:
    """Find a product using its normalized name."""
    normalized_name = normalize_product_name(name)

    return db.scalar(
        select(Product).where(
            Product.normalized_name == normalized_name
        )
    )
def search_products(
    db: Session,
    search: str | None = None,
    *,
    limit: int = 20,
    offset: int = 0,
) -> list[Product]:
    """Active products, optionally filtered by a piece of the name.

    WHY ON `normalized_name`: that column is what makes two spellings the
    same product ("  Milk" / "milk"), and the unique constraint is on it. The
    search text goes through the SAME normalization, so the catalog and the
    search always agree on what "the same" means.

    ARABIC: when the text contains Arabic letters, the product is also found
    through its Arabic display name (product_translations) and through its
    search aliases (product_aliases, e.g. "عيران" finds Laban). Both tables hold
    a NORMALIZED form (core/names.py), and the text is normalized the same way,
    so "الحليب", "حليب" and "حَلِيب" all land on the same product. English
    search is exactly as before: the Arabic tables are not even touched.

    ORDER: three ranks. An EXACT match first ("حليب" -> the product called
    exactly that, before "حليب مكثف"), then names that START with the text
    ("mil" -> "milk" before "buttermilk"), then the rest. Inside a rank:
    alphabetical, then id, so the order is stable and paging never skips or
    repeats a row.

    `autoescape=True` makes %, _ and \\ in the user's text plain characters,
    not wildcards (otherwise searching "%" would list the whole catalog).
    Raises ValueError when the text normalizes to nothing (only spaces).
    """

    statement = select(Product).where(Product.is_active.is_(True))

    if search is not None:
        term = normalize_product_name(search)
        matches = Product.normalized_name.contains(term, autoescape=True)
        starts_with = Product.normalized_name.startswith(term, autoescape=True)
        exact = Product.normalized_name == term

        if has_arabic(search):
            forms = search_forms(search)
            translated = ProductTranslation.language == "ar"
            aliased = ProductAlias.language == "ar"
            by_name = select(ProductTranslation.product_id).where(
                translated,
                or_(*(ProductTranslation.normalized_name.contains(f, autoescape=True) for f in forms)),
            )
            by_alias = select(ProductAlias.product_id).where(
                aliased,
                or_(*(ProductAlias.normalized_alias.contains(f, autoescape=True) for f in forms)),
            )
            name_starts = select(ProductTranslation.product_id).where(
                translated,
                or_(*(ProductTranslation.normalized_name.startswith(f, autoescape=True) for f in forms)),
            )
            alias_starts = select(ProductAlias.product_id).where(
                aliased,
                or_(*(ProductAlias.normalized_alias.startswith(f, autoescape=True) for f in forms)),
            )
            name_is = select(ProductTranslation.product_id).where(
                translated, ProductTranslation.normalized_name.in_(forms)
            )
            alias_is = select(ProductAlias.product_id).where(
                aliased, ProductAlias.normalized_alias.in_(forms)
            )
            matches = or_(matches, Product.id.in_(by_name), Product.id.in_(by_alias))
            starts_with = or_(starts_with, Product.id.in_(name_starts), Product.id.in_(alias_starts))
            exact = or_(exact, Product.id.in_(name_is), Product.id.in_(alias_is))

        statement = statement.where(matches).order_by(
            case((exact, 0), (starts_with, 1), else_=2)
        )

    statement = (
        statement.order_by(Product.normalized_name, Product.id)
        .limit(limit)
        .offset(offset)
    )
    return list(db.scalars(statement).all())


def localized_names(db: Session, product_ids: list[int], language: str | None) -> dict[int, str]:
    """{product_id: display name} in `language`, for the products that have one.

    ONE query for the whole page (not one per product). Products without a
    translation are simply absent: the caller falls back to the English name,
    so an untranslated product still shows up instead of disappearing.
    English is the canonical name, so asking for it needs no query at all.
    """
    if not product_ids or not language or language == "en":
        return {}
    rows = db.execute(
        select(ProductTranslation.product_id, ProductTranslation.name).where(
            ProductTranslation.language == language,
            ProductTranslation.product_id.in_(product_ids),
        )
    ).all()
    return {product_id: name for product_id, name in rows}


def with_display_names(db: Session, reads: list, language: str | None) -> list:
    """Fill `display_name` on response objects that carry a product.

    `reads` are the pydantic objects an endpoint is about to return (list items,
    suggestions...). Each has `product_id` (None for free-text items) and
    `product_name`. The name to show is the translation in `language`; when
    there is none (a free-text item, an untranslated product, English) it is
    `product_name`, so the screen always has something to show.

    ONE query for the whole response. `product_name` itself is never touched:
    on a list item it is the name as it was WHEN THE ITEM WAS ADDED, and the
    client still needs it as the stable fallback.
    """
    names = localized_names(
        db, [r.product_id for r in reads if r.product_id is not None], language
    )
    for read in reads:
        read.display_name = names.get(read.product_id, read.product_name)
    return reads

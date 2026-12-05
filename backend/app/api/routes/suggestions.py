from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from backend.app.api.lang import Lang, clean_lang
from backend.app.api.routes.auth import get_current_user
from backend.app.core.config import settings
from backend.app.db.database import get_db
from backend.app.db.models import Product, User
from backend.app.schemas.suggestions import (
    FeedbackCreate,
    FeedbackRead,
    HiddenSuggestionRead,
    SuggestionsRead,
)
from backend.app.services.product_service import with_display_names
from backend.app.services.shopping_lists import ProductNotFoundError, ShoppingListNotFoundError
from backend.app.services.suggestion_feedback import (
    ListRequiredError,
    ScopeNotAllowedError,
    feedback_states,
    latest_feedback,
    record_feedback,
)
from backend.app.services.suggestion_lists import products_waiting_on_lists, user_scopes
from backend.app.services.suggestions import (
    SuggestionsUnavailableError,
    load_suggestions,
)

router = APIRouter()


def get_now() -> datetime:
    """The current moment. A dependency so tests can fix the clock."""
    return datetime.now(timezone.utc)


@router.get("/suggestions", response_model=SuggestionsRead)
def read_suggestions(
    lang: Lang = None,
    now: datetime = Depends(get_now),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> SuggestionsRead:
    scopes = user_scopes(db, current_user.id)
    try:
        result = load_suggestions(
            settings.suggestions_path,
            today=now.date(),            # UTC date, like every date in the data layer
            now=now,
            stale_after_days=settings.suggestions_stale_after_days,
            allowed_scopes=scopes,
            waiting=products_waiting_on_lists(db, current_user.id),
            # What the person answered ("not now", "never"...) applies at once.
            feedback=feedback_states(latest_feedback(db, scopes)),
        )
        # The published file carries the English name; the screen asks for its language.
        with_display_names(db, result.suggestions, clean_lang(lang))
        return result
    except SuggestionsUnavailableError:
        # No paths or parser details in the response: they are for the logs,
        # not for a client.
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Suggestions are not available yet.",
        )


@router.post("/suggestions/feedback", response_model=FeedbackRead, status_code=status.HTTP_201_CREATED)
def answer_suggestion(
    payload: FeedbackCreate,
    now: datetime = Depends(get_now),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> FeedbackRead:
    """Tell us a suggestion is not needed (or that it may come back).

    Errors never reveal whether a scope or list exists for someone else:
    a scope that is not yours and a list that is not found are both a plain 404.
    """
    try:
        row = record_feedback(
            db, current_user.id,
            scope=(payload.scope_type, payload.scope_id),
            product_id=payload.product_id,
            action=payload.action,
            now=now,
            list_id=payload.list_id,
            quantity=payload.quantity,
            unit=payload.unit,
        )
        db.commit()           # the purchase (if any) and the answer: all or nothing
    except (ScopeNotAllowedError, ShoppingListNotFoundError, ProductNotFoundError):
        db.rollback()
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Not found.")
    except ListRequiredError as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))
    except ValueError as exc:      # e.g. a unit the product cannot use
        db.rollback()
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc))

    return FeedbackRead(
        scope_type=payload.scope_type, scope_id=payload.scope_id, product_id=row.product_id,
        action=row.action, snooze_until=row.snooze_until, occurred_at=row.occurred_at,
    )


@router.get("/suggestions/hidden", response_model=list[HiddenSuggestionRead])
def read_hidden_suggestions(
    lang: Lang = None,
    now: datetime = Depends(get_now),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> list[HiddenSuggestionRead]:
    """Products the person switched off ('not now' still running, or 'never'),
    so the screen can offer to turn them back on."""
    newest = latest_feedback(db, user_scopes(db, current_user.id))
    names = {
        pid: name
        for pid, name in db.execute(select(Product.id, Product.name).where(Product.id.in_({k[1] for k in newest})))
    } if newest else {}
    hidden: list[HiddenSuggestionRead] = []
    for (scope, product_id), row in newest.items():
        if row.action == "never":
            pass
        elif row.action == "snoozed":
            until = row.snooze_until if row.snooze_until.tzinfo else row.snooze_until.replace(tzinfo=now.tzinfo)
            if now >= until:
                continue
        else:
            continue          # resumed / bought_elsewhere are not "switched off"
        hidden.append(HiddenSuggestionRead(
            scope_type=scope[0], scope_id=scope[1], product_id=product_id,
            product_name=names.get(product_id, ""), action=row.action, snooze_until=row.snooze_until,
        ))
    hidden.sort(key=lambda h: (h.product_name, h.scope_type, h.scope_id))
    return with_display_names(db, hidden, clean_lang(lang))
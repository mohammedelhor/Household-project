"""Household management endpoints. The rules live in services/households.py;
this file only translates HTTP <-> service calls and errors."""

from typing import Callable, TypeVar

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.api.routes.auth import get_current_user
from backend.app.db.database import get_db
from backend.app.db.models import User
from backend.app.schemas.households import (
    HouseholdCreate,
    HouseholdRead,
    MemberAdd,
    OwnershipTransfer,
    RequestReceived,
    RoleChange,
)
from backend.app.services.households import (
    HouseholdConflictError,
    HouseholdNotFoundError,
    HouseholdPermissionError,
    HouseholdView,
    add_member_by_email,
    change_role,
    create_household,
    get_household_view,
    get_my_household_brief,
    leave_household,
    remove_member,
    transfer_ownership,
)

router = APIRouter()

T = TypeVar("T")


def _run(db: Session, work: Callable[[], T]) -> T:
    """Run one service call and COMMIT, turning service errors into HTTP errors.

    One place for the translation, so every endpoint answers the same way:
      not a member / no such member -> 404 (never reveals which households exist)
      member without the role       -> 403
      conflicts with current state  -> 409
      invalid input                 -> 422
    Anything that fails rolls the whole transaction back: the change and its
    history row are saved together or not at all.
    """
    try:
        result = work()
        db.commit()
        return result
    except HouseholdNotFoundError as exc:
        db.rollback()
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc
    except HouseholdPermissionError as exc:
        db.rollback()
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except HouseholdConflictError as exc:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT, detail="The operation conflicts with existing data."
        ) from exc
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc


def _view(db: Session, household_id: int, user_id: int) -> HouseholdView:
    try:
        return get_household_view(db, household_id, user_id)
    except HouseholdNotFoundError as exc:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail=str(exc)) from exc


@router.post("/households", response_model=HouseholdRead, status_code=status.HTTP_201_CREATED)
def create_household_endpoint(
    data: HouseholdCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> HouseholdView:
    household = _run(db, lambda: create_household(db, data.name, creator_user_id=current_user.id))
    return _view(db, household.id, current_user.id)


@router.get("/households/me", response_model=HouseholdRead)
def read_my_household(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> HouseholdView:
    brief = get_my_household_brief(db, current_user.id)
    if brief is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, detail="You are not in a household.")
    return _view(db, brief[0], current_user.id)


@router.post(
    "/households/{household_id}/members",
    response_model=RequestReceived,
    status_code=status.HTTP_202_ACCEPTED,
)
def add_member_endpoint(
    household_id: int,
    data: MemberAdd,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> RequestReceived:
    # Same answer whether the account exists, is free, or not: see the service.
    _run(db, lambda: add_member_by_email(db, household_id, current_user.id, data.email))
    return RequestReceived()


# "/members/me" must be declared BEFORE "/members/{user_id}": otherwise the
# word "me" would be tried as a number and rejected with 422.
@router.delete("/households/{household_id}/members/me", status_code=status.HTTP_204_NO_CONTENT)
def leave_household_endpoint(
    household_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Response:
    _run(db, lambda: leave_household(db, household_id, current_user.id))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.delete("/households/{household_id}/members/{user_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_member_endpoint(
    household_id: int,
    user_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> Response:
    _run(db, lambda: remove_member(db, household_id, current_user.id, user_id))
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch("/households/{household_id}/members/{user_id}", response_model=HouseholdRead)
def change_role_endpoint(
    household_id: int,
    user_id: int,
    data: RoleChange,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> HouseholdView:
    _run(db, lambda: change_role(db, household_id, current_user.id, user_id, data.role))
    return _view(db, household_id, current_user.id)


@router.post("/households/{household_id}/transfer-ownership", response_model=HouseholdRead)
def transfer_ownership_endpoint(
    household_id: int,
    data: OwnershipTransfer,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
) -> HouseholdView:
    _run(db, lambda: transfer_ownership(db, household_id, current_user.id, data.user_id))
    return _view(db, household_id, current_user.id)
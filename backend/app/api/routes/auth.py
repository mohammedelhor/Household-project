from fastapi import APIRouter, Depends, HTTPException, status, Response
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from backend.app.core.security import (
    create_access_token,
    decode_access_token,
    hash_password,
    verify_password,
)
from backend.app.db.database import get_db
from backend.app.db.models import User
from backend.app.schemas.auth import (
    PasswordChange,
    AccountDelete,
    CurrentUserResponse,
    TokenResponse,
    UserLogin,
    UserRegister,
    UserResponse,
)
from backend.app.services.accounts import WrongPasswordError, change_password, delete_account
from backend.app.services.households import HouseholdConflictError
from backend.app.schemas.households import HouseholdBrief
from backend.app.services.households import get_my_household_brief

router = APIRouter()
bearer_scheme = HTTPBearer(auto_error=False)
_DUMMY_PASSWORD_HASH = hash_password(
    "dummy-password-for-timing-equalization"
)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(
        bearer_scheme
    ),
    db: Session = Depends(get_db),
) -> User:
    unauthorized = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Invalid or expired authentication token.",
        headers={"WWW-Authenticate": "Bearer"},
    )

    if credentials is None:
        raise unauthorized

    payload = decode_access_token(credentials.credentials)

    if payload is None:
        raise unauthorized

    try:
        user_id = int(payload["sub"])
    except (KeyError, TypeError, ValueError):
        raise unauthorized

    if user_id <= 0:
        raise unauthorized

    user = db.get(User, user_id)

    # A deleted account's old token stops working at once.
    if user is None or user.deleted_at is not None:
        raise unauthorized

    return user


@router.post(
    "/register",
    response_model=UserResponse,
    status_code=status.HTTP_201_CREATED,
)
def register(
    data: UserRegister,
    db: Session = Depends(get_db),
) -> User:
    user = User(
        email=str(data.email),
        password_hash=hash_password(data.password),
    )

    db.add(user)

    try:
        db.commit()
        db.refresh(user)
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Email is already registered.",
        )

    return user



@router.post("/login", response_model=TokenResponse)
def login(
    data: UserLogin,
    db: Session = Depends(get_db),
) -> TokenResponse:
    user = db.scalar(
        select(User).where(User.email == str(data.email))
    )
    if user is not None and user.deleted_at is not None:
        user = None  # a deleted account is treated like one that never existed

    password_hash = (
        user.password_hash
        if user is not None
        else _DUMMY_PASSWORD_HASH
    )

    password_valid = verify_password(
        data.password,
        password_hash,
    )

    if user is None or not password_valid:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Invalid email or password.",
            headers={"WWW-Authenticate": "Bearer"},
        )

    token = create_access_token(subject=str(user.id))

    return TokenResponse(access_token=token)


@router.get("/me", response_model=CurrentUserResponse)
def read_current_user(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CurrentUserResponse:
    brief = get_my_household_brief(db, current_user.id)
    return CurrentUserResponse(
        id=current_user.id,
        email=current_user.email,
        household=None if brief is None else HouseholdBrief(id=brief[0], name=brief[1], role=brief[2]),
    )
@router.post("/change-password", status_code=status.HTTP_204_NO_CONTENT)
def change_my_password(
    data: PasswordChange,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    # A wrong CURRENT password is 403, not 401: a 401 would make the front end
    # think the session ended and sign the person out.
    try:
        change_password(db, current_user, data.current_password, data.new_password)
        db.commit()
    except WrongPasswordError as exc:
        db.rollback()
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except ValueError as exc:
        db.rollback()
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.post("/delete-account", status_code=status.HTTP_204_NO_CONTENT)
def delete_my_account(
    data: AccountDelete,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> Response:
    try:
        delete_account(db, current_user, data.password)
        db.commit()
    except WrongPasswordError as exc:
        db.rollback()
        raise HTTPException(status.HTTP_403_FORBIDDEN, detail=str(exc)) from exc
    except HouseholdConflictError as exc:
        # e.g. the owner of a household that still has other members
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, detail=str(exc)) from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
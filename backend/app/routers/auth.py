from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from ..db import get_db
from ..models import User
from ..schemas import LoginIn, RefreshIn, RegisterIn, TokenOut, UserOut
from ..security import (current_user, hash_password, issue_refresh, make_access_token, rotate_refresh,
                        verify_password)

router = APIRouter(prefix="/auth", tags=["auth"])


def _tokens(db, user) -> TokenOut:
    return TokenOut(access_token=make_access_token(user), refresh_token=issue_refresh(db, user), role=user.role)


@router.post("/register", response_model=TokenOut, status_code=201)
def register(body: RegisterIn, db: Session = Depends(get_db)):
    if db.query(User).filter_by(email=body.email.lower()).first():
        raise HTTPException(409, "Email already registered")
    u = User(email=body.email.lower(), password_hash=hash_password(body.password), name=body.name, role="patient")
    db.add(u); db.commit()
    return _tokens(db, u)


@router.post("/login", response_model=TokenOut)
def login(body: LoginIn, db: Session = Depends(get_db)):
    u = db.query(User).filter_by(email=body.email.lower()).first()
    if not u or not verify_password(body.password, u.password_hash):
        raise HTTPException(401, "Invalid credentials")
    return _tokens(db, u)


@router.post("/guest", response_model=TokenOut, status_code=201)
def guest(db: Session = Depends(get_db)):
    u = User(role="guest", is_guest=True, name="Guest")
    db.add(u); db.commit()
    return _tokens(db, u)


@router.post("/refresh", response_model=TokenOut)
def refresh(body: RefreshIn, db: Session = Depends(get_db)):
    user, new_refresh = rotate_refresh(db, body.refresh_token)
    return TokenOut(access_token=make_access_token(user), refresh_token=new_refresh, role=user.role)


@router.get("/me", response_model=UserOut)
def me(user: User = Depends(current_user)):
    return user

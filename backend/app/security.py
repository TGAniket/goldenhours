import hashlib, secrets
from datetime import datetime, timedelta, timezone
import jwt
from argon2 import PasswordHasher
from argon2.exceptions import VerifyMismatchError
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session
from .config import settings
from .db import get_db
from .models import HospitalStaff, RefreshToken, User

ph = PasswordHasher()  # Argon2id by default
bearer = HTTPBearer(auto_error=False)


def hash_password(p: str) -> str:
    return ph.hash(p)


def verify_password(p: str, h: str | None) -> bool:
    if not h:
        return False
    try:
        return ph.verify(h, p)
    except VerifyMismatchError:
        return False


def make_access_token(user: User) -> str:
    exp = datetime.now(timezone.utc) + timedelta(minutes=settings.access_token_minutes)
    return jwt.encode({"sub": str(user.id), "role": user.role, "exp": exp}, settings.jwt_secret, algorithm="HS256")


def decode_token(token: str) -> int:
    try:
        return int(jwt.decode(token, settings.jwt_secret, algorithms=["HS256"])["sub"])
    except Exception:
        raise HTTPException(401, "Invalid or expired token")


def issue_refresh(db: Session, user: User) -> str:
    raw = secrets.token_urlsafe(48)
    db.add(RefreshToken(user_id=user.id, token_hash=hashlib.sha256(raw.encode()).hexdigest(),
                        expires_at=datetime.now(timezone.utc) + timedelta(days=settings.refresh_token_days)))
    db.commit()
    return raw


def rotate_refresh(db: Session, raw: str) -> tuple[User, str]:
    h = hashlib.sha256(raw.encode()).hexdigest()
    rt = db.query(RefreshToken).filter_by(token_hash=h).first()
    if not rt or rt.revoked:
        raise HTTPException(401, "Invalid refresh token")
    exp = rt.expires_at if rt.expires_at.tzinfo else rt.expires_at.replace(tzinfo=timezone.utc)
    if exp < datetime.now(timezone.utc):
        raise HTTPException(401, "Refresh token expired")
    rt.revoked = True
    user = db.get(User, rt.user_id)
    db.commit()
    return user, issue_refresh(db, user)


def current_user(cred: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(get_db)) -> User:
    if not cred:
        raise HTTPException(401, "Not authenticated")
    user = db.get(User, decode_token(cred.credentials))
    if not user:
        raise HTTPException(401, "User not found")
    return user


def require_roles(*roles: str):
    def dep(user: User = Depends(current_user)) -> User:
        if user.role not in roles:
            raise HTTPException(403, "Insufficient role")
        return user
    return dep


def staff_hospital_id(db: Session, user: User) -> int | None:
    s = db.query(HospitalStaff).filter_by(user_id=user.id).first()
    return s.hospital_id if s else None

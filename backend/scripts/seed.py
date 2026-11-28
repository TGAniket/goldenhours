"""Seed reference data + demo accounts. Idempotent. Usage: python -m scripts.seed"""
import os
from app.constants import EMERGENCY_CATEGORIES, RESOURCE_TYPES
from app.db import SessionLocal
from app.models import EmergencyCategory, ResourceType, User
from app.security import hash_password


def seed(db):
    for code, label, req, pref in EMERGENCY_CATEGORIES:
        c = db.query(EmergencyCategory).filter_by(code=code).first()
        if c:
            c.label, c.required, c.preferred = label, req, pref
        else:
            db.add(EmergencyCategory(code=code, label=label, required=req, preferred=pref))
    for code, label, countable in RESOURCE_TYPES:
        if not db.query(ResourceType).filter_by(code=code).first():
            db.add(ResourceType(code=code, label=label, is_countable=countable))
    email = os.getenv("ADMIN_EMAIL", "admin@goldenhour.demo")
    if not db.query(User).filter_by(email=email).first():
        db.add(User(email=email, password_hash=hash_password(os.getenv("ADMIN_PASSWORD", "admin12345")),
                    name="Admin", role="admin"))
    db.commit()


if __name__ == "__main__":
    with SessionLocal() as db:
        seed(db)
    print("Seed complete (categories, resource types, admin user).")

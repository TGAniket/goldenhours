"""Create DEMO hospital-staff accounts (one per evidenced hospital) so the dashboard can be exercised.
Idempotent. Demo credentials only -- never use in production. Usage: python -m scripts.seed_demo_staff
Override the password with DEMO_STAFF_PASSWORD."""
import os
from app.db import SessionLocal
from app.models import Hospital, HospitalStaff, User
from app.security import hash_password

DEMO = [  # (hospital name fragment, email)
    ("Ambedkar Memorial", "staff.ambedkar@goldenhour.demo"),
    ("Ramkrishna Care", "staff.care@goldenhour.demo"),
    ("(AIIMS), Raipur", "staff.aiims@goldenhour.demo"),
    ("Mmi Hospital", "staff.narayana@goldenhour.demo"),
]


def seed(db):
    pw = os.getenv("DEMO_STAFF_PASSWORD", "staff12345")
    out = []
    for frag, email in DEMO:
        h = db.query(Hospital).filter(Hospital.name.ilike(f"%{frag}%")).first()
        if not h:
            continue
        if not db.query(User).filter_by(email=email).first():
            u = User(email=email, password_hash=hash_password(pw), name=f"Demo staff - {h.name[:30]}", role="hospital_staff")
            db.add(u); db.flush(); db.add(HospitalStaff(user_id=u.id, hospital_id=h.id))
        out.append((email, h.id, h.name))
    db.commit()
    return out


if __name__ == "__main__":
    with SessionLocal() as db:
        for e, i, n in seed(db):
            print(f"{e}  ->  hospital {i}: {n}")

"""
Apply EVIDENCED facility information. Template: data/capability_evidence.csv
columns: hospital_name,capability_code,status,evidence_url_or_note,verified_by
- status: present|missing|unknown. Evidence is mandatory for present/missing. verified_by non-empty => verified=True.
- Hospitals not listed here keep all capabilities UNKNOWN. Never put guesses here.
  python -m scripts.apply_capability_evidence [path]
"""
import csv, sys
from app.constants import CAPABILITY_ALIASES, CAPABILITY_CODES
from app.db import SessionLocal
from app.models import Hospital, HospitalCapability


def apply(db, path: str) -> dict:
    s = dict(applied=0, skipped_no_evidence=0, skipped_unknown_hospital=0, skipped_bad_code=0, skipped_protected_verified=0)
    for r in csv.DictReader(open(path)):
        code = CAPABILITY_ALIASES.get(r["capability_code"].strip(), r["capability_code"].strip())
        h = db.query(Hospital).filter_by(name=r["hospital_name"].strip()).first()
        if not h:
            s["skipped_unknown_hospital"] += 1; continue
        if code not in CAPABILITY_CODES or r["status"] not in ("present", "missing", "unknown"):
            s["skipped_bad_code"] += 1; continue
        ev = (r.get("evidence_url_or_note") or "").strip()
        if r["status"] != "unknown" and not ev:
            s["skipped_no_evidence"] += 1; continue
        c = db.query(HospitalCapability).filter_by(hospital_id=h.id, capability_code=code).first() or HospitalCapability(hospital_id=h.id, capability_code=code)
        new_verified = bool((r.get("verified_by") or "").strip())
        if c.id and c.verified and not new_verified:  # never overwrite verified data with weaker evidence
            s["skipped_protected_verified"] += 1; continue
        c.status, c.evidence, c.verified = r["status"], ev or None, new_verified
        db.add(c); s["applied"] += 1
    db.commit()
    return s


if __name__ == "__main__":
    with SessionLocal() as db:
        print(apply(db, sys.argv[1] if len(sys.argv) > 1 else "data/capability_evidence.csv"))

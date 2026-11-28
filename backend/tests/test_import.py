# SYNTHETIC fixture for pipeline logic only. Never imported into a real database.
from app.db import SessionLocal
from app.models import Hospital
from scripts.import_hospitals import run

RAW = {"elements": [
    {"type": "node", "id": 1, "lat": 21.25, "lon": 81.63, "tags": {"name": "Fixture Hospital", "phone": "1", "addr:street": "X"}},
    {"type": "way", "id": 2, "center": {"lat": 21.2501, "lon": 81.6301}, "tags": {"name": "FIXTURE  hospital"}},  # duplicate
    {"type": "node", "id": 3, "lat": 21.5, "lon": 81.7, "tags": {"name": "Fixture Two"}},
    {"type": "node", "id": 4, "lat": 21.5, "lon": 81.7, "tags": {}},  # unnamed -> skipped
]}


def test_import_idempotent_and_protects_manual(client):
    with SessionLocal() as db:
        s = run(RAW, db)
        assert (s["inserted"], s["duplicates_merged"], s["skipped_unusable"]) == (2, 1, 1)
        assert s["needs_review"] == 1  # Fixture Two lacks address/phone
        s2 = run(RAW, db); assert s2["inserted"] == 0 and s2["updated"] == 2 and db.query(Hospital).count() == 2
        h = db.query(Hospital).filter_by(name="Fixture Two").first()
        h.verification_status, h.phone = "manually_verified", "MANUAL"; db.commit()
        s3 = run(RAW, db); assert s3["protected_manual"] == 1
        assert db.query(Hospital).filter_by(name="Fixture Two").first().phone == "MANUAL"

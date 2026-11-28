"""Tests against the REAL-sourced dataset in data/raw. Capabilities are unknown for every imported hospital;
the few tests that need an 'eligible' hospital set capabilities explicitly and say so (TEST-ONLY, not data)."""
from datetime import datetime, timezone
import pytest
from app.db import SessionLocal
from app.models import Hospital, HospitalCapability
from scripts.import_dataset import build, import_rows
from scripts.apply_capability_evidence import apply
from tests.conftest import hdr
from tests.helpers import P
from tests.test_api import staff_for

NOW = datetime.now(timezone.utc)


@pytest.fixture()
def real(client):
    rows, rejected, merged = build(NOW.isoformat())
    with SessionLocal() as db:
        stats = import_rows(db, rows, NOW)
    return dict(rows=rows, rejected=rejected, merged=merged, stats=stats)


def test_dataset_counts_quality_and_provenance(real):
    assert real["stats"]["inserted"] == 135 and len(real["rejected"]) == 8 and real["merged"] == 2
    names = {r["name"] for r in real["rows"]}
    assert not names & {"jain mandir", "mandi gate", "hospital", "Dispensary", "Dr Manoj Agrwal"}
    assert sum(r["name"].startswith("DKS Super") for r in real["rows"]) == 1  # duplicate merged
    with SessionLocal() as db:
        hs = db.query(Hospital).all()
        assert len(hs) == 135 and db.query(HospitalCapability).count() == 0  # nothing assumed
        for h in hs:
            assert h.source and h.source_ref and h.source_url and h.collected_at and h.data_flags
            assert 20.9 < h.latitude < 21.5 and 81.2 < h.longitude < 81.9
            assert h.verification_status in ("imported_unverified", "needs_review")
        aiims = next(h for h in hs if "AIIMS" in h.name)
        assert aiims.website == "www.aiimsraipur.edu.in" and "GE Road" in aiims.address
        assert any(f.startswith("coordinates_corroborated") for f in aiims.data_flags)
        assert any(f.startswith("address_from_secondary:https://en.wikipedia.org") for f in aiims.data_flags)  # CSV parsed correctly
        assert any(f.startswith("phone_from_third_party_unverified") for f in aiims.data_flags)
        assert next(h for h in hs if h.name == "Apollo BSR Hospital").city == "Bhilai"
        assert next(h for h in hs if h.name == "Chhattisgarh Eye Hospital").hospital_type == "specialty"


def test_import_idempotent_and_protects_manual(real):
    rows = real["rows"]
    with SessionLocal() as db:
        db.query(Hospital).filter(Hospital.name == "District Hospital Raipur").update(
            {"verification_status": "manually_verified", "phone": "MANUAL-PHONE"}); db.commit()
        s = import_rows(db, rows, NOW)
        assert s["inserted"] == 0 and s["protected_manual"] == 1 and s["updated"] == 134 and db.query(Hospital).count() == 135
        assert db.query(Hospital).filter_by(name="District Hospital Raipur").one().phone == "MANUAL-PHONE"


def test_nearby_discovery_on_real_data(client, real):
    d = client.get("/hospitals/nearby", params={"lat": P[0], "lon": P[1], "radius_km": 25, "limit": 200}).json()
    assert len(d) >= 120 and d == sorted(d, key=lambda x: x["distance_km"])
    assert client.get("/hospitals/nearby", params={"lat": P[0], "lon": P[1], "radius_km": 60, "limit": 200}).json().__len__() == 135
    assert client.get("/hospitals/nearby", params={"lat": 19.0, "lon": 75.0, "radius_km": 60}).json() == []
    bhilai = client.get("/hospitals/nearby", params={"lat": 21.21, "lon": 81.33, "radius_km": 5}).json()
    assert [h["name"] for h in bhilai] == ["Apollo BSR Hospital"]


@pytest.mark.parametrize("cat", ["heart_attack", "stroke", "severe_accident", "breathing_difficulty", "severe_bleeding",
                                 "burns", "pregnancy_emergency", "other"])
def test_unknown_capabilities_never_presented_as_confirmed(client, real, patient, cat):
    r = client.post("/matching/recommendations", json={"latitude": P[0], "longitude": P[1], "category_code": cat}, headers=patient).json()
    assert r["eligible_count"] == 0 and r["recommendations"] == [] and r["radius_expanded"]
    fb = r["fallback_hospitals"]; assert fb and len(fb) <= 8
    for x in fb:
        assert x["eligibility"] == "not_confirmed" and x["score"] is None and not x["is_primary"]
        assert x["warnings"][0].startswith("SUITABILITY NOT CONFIRMED") and x["evaluation"]["required_unknown"]
        assert x["evaluation"]["required_present"] == [] and x["resources"] is not None
        assert any("not manually verified" in w for w in x["warnings"])
    assert any("No hospital could be confirmed" in l for l in r["data_limitations"])
    assert r["exclusion_summary"]["excluded_unknown_required"] == r["candidate_count"]


def test_full_flow_on_real_hospitals_with_test_only_evidence(client, admin, real, patient, use_osrm):
    use_osrm()
    with SessionLocal() as db:
        target = db.query(Hospital).filter_by(name="District Hospital Raipur").one().id
        other = db.query(Hospital).filter_by(name="Dr. B.R. Ambedkar Memorial Hospital").one().id
    # TEST-ONLY: stands in for a human-verified evidence entry. Not part of the shipped dataset.
    for c in ("emergency_24x7", "ct_scan", "icu_bed"):
        client.put(f"/hospitals/{target}/capabilities", json={"capability_code": c, "status": "present", "evidence": "test-only", "verified": True}, headers=admin)
    r = client.post("/matching/recommendations", json={"latitude": P[0], "longitude": P[1], "category_code": "stroke"}, headers=patient).json()
    assert r["eligible_count"] == 1 and r["recommendations"][0]["hospital_id"] == target and r["recommendations"][0]["is_primary"]
    assert other not in [x["hospital_id"] for x in r["recommendations"]]  # unknown stays excluded
    assert r["travel_estimate_source"] == "osrm" and r["recommendations"][0]["travel"]["is_estimate"]
    j = client.post("/journeys", json={"category_code": "stroke", "hospital_id": target, "latitude": P[0], "longitude": P[1],
                                       "recommendation_id": r["recommendation_id"]}, headers=patient)
    assert j.status_code == 201 and j.json()["route"]["source"] == "osrm" and j.json()["warnings"] == []
    jid, rid = j.json()["id"], j.json()["request_id"]
    staff = staff_for(client, admin, target)
    assert client.post(f"/hospital/requests/{rid}/respond", json={"decision": "accepted"}, headers=staff).json()["status"] == "accepted"
    assert client.get(f"/journeys/{jid}", headers=patient).json()["status_label"] == "HOSPITAL_ACCEPTED"
    # selecting an unconfirmed real hospital is allowed but loudly warned
    p2 = hdr(client.post("/auth/guest").json()["access_token"])
    r2 = client.post("/matching/recommendations", json={"latitude": P[0], "longitude": P[1], "category_code": "stroke"}, headers=p2).json()
    other_j = client.post("/journeys", json={"category_code": "stroke", "hospital_id": other, "latitude": P[0], "longitude": P[1],
                                             "recommendation_id": r2["recommendation_id"]}, headers=p2)
    assert other_j.status_code == 201 and any("not in the recommendation list" in w for w in other_j.json()["warnings"])


def test_simulated_availability_is_labelled_on_real_hospital(client, admin, real):
    with SessionLocal() as db:
        hid = db.query(Hospital).filter_by(name="District Hospital Raipur").one().id
    out = client.put(f"/hospitals/{hid}/resources", json={"resource_code": "icu_bed", "available": 3, "total": 10}, headers=admin).json()
    assert out["simulated"] is True and "SIMULATED" in out["label"]
    caps = client.get(f"/hospitals/{hid}/capabilities").json(); assert caps == []  # availability did not create a capability


def test_capability_evidence_importer(client, real, tmp_path):
    f = tmp_path / "e.csv"
    f.write_text("hospital_name,capability_code,status,evidence_url_or_note,verified_by\n"
                 "District Hospital Raipur,ot,present,https://example.org/doc,tester\n"
                 "District Hospital Raipur,icu_bed,present,,tester\n"          # no evidence -> skipped
                 "Nonexistent,icu_bed,present,x,tester\n"
                 "District Hospital Raipur,bogus,present,x,tester\n")
    with SessionLocal() as db:
        s = apply(db, str(f))
        assert s == dict(applied=1, skipped_no_evidence=1, skipped_unknown_hospital=1, skipped_bad_code=1, skipped_protected_verified=0)
        c = db.query(HospitalCapability).one(); assert c.capability_code == "operating_theatre" and c.verified

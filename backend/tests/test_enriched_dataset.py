"""Evidence-backed dataset: integrity of the evidence CSV, what the DB ends up with, and honest matching outcomes.
Expected eligibility sets are DERIVED FROM THE EVIDENCE rows (not from tuning); the matching rules are untouched."""
import csv
from datetime import datetime, timezone
import pytest
from app.constants import CAPABILITY_ALIASES, CAPABILITY_CODES
from app.db import SessionLocal
from app.models import Hospital, HospitalCapability
from scripts.apply_capability_evidence import apply
from scripts.import_dataset import build, import_rows
from tests.conftest import hdr
from tests.helpers import P
from tests.test_api import staff_for

NOW = datetime.now(timezone.utc)
EVID = "data/capability_evidence.csv"
AIIMS = "All India Institute of Medical Sciences (AIIMS), Raipur"
AMB, CARE = "Dr. B.R. Ambedkar Memorial Hospital", "Ramkrishna Care Hospital"
NAR = "Narayana Hrudayalaya Mmi Hospital (Managed By Narayana Hrudayalaya Pvt Ltd - Bangalore) - Raipur"
EVIDENCED = {AIIMS, AMB, CARE, NAR}


@pytest.fixture()
def enriched(client):
    rows, _, _ = build(NOW.isoformat())
    with SessionLocal() as db:
        import_rows(db, rows, NOW)
        stats = apply(db, EVID)
    return stats


def rec(client, patient, cat, **kw):
    r = client.post("/matching/recommendations", json={"latitude": P[0], "longitude": P[1], "category_code": cat, **kw}, headers=patient)
    assert r.status_code == 200
    return r.json()


def test_evidence_csv_integrity():
    rows = list(csv.DictReader(open(EVID)))
    names = {r["name"] for r in build(NOW.isoformat())[0]}
    seen = set()
    assert len(rows) == 28
    for r in rows:
        code = CAPABILITY_ALIASES.get(r["capability_code"], r["capability_code"])
        assert r["hospital_name"] in names and code in CAPABILITY_CODES and r["status"] in ("present", "missing")
        assert "http" in r["evidence_url_or_note"] and "not manually verified" in r["evidence_url_or_note"]
        assert r["verified_by"] == ""  # nobody has manually verified anything: no fabricated verification
        assert (r["hospital_name"], code) not in seen; seen.add((r["hospital_name"], code))
    assert {r["hospital_name"] for r in rows} == EVIDENCED


def test_database_state_after_enrichment(enriched):
    assert enriched == dict(applied=28, skipped_no_evidence=0, skipped_unknown_hospital=0, skipped_bad_code=0, skipped_protected_verified=0)
    with SessionLocal() as db:
        assert db.query(Hospital).count() == 135
        caps = db.query(HospitalCapability).all()
        assert len(caps) == 28 and all(c.evidence and "http" in c.evidence and c.verified is False for c in caps)
        with_caps = {db.get(Hospital, c.hospital_id).name for c in caps}
        assert with_caps == EVIDENCED  # every other hospital still has NO capability rows (unknown)
        assert all(c.status == "present" for c in caps)  # nothing was marked missing without evidence
        care = db.query(Hospital).filter_by(name=CARE).one()
        assert care.address.startswith("Aurobindo Enclave") and care.website == "https://www.carehospitals.com/raipur"
        assert any(f.startswith("address_from_official:") for f in care.data_flags)
        assert care.verification_status == "imported_unverified"  # evidence does not upgrade the record to verified
        life = db.query(Hospital).filter_by(name="Lifeworth Super Speciality Hospital").one()
        assert life.phone == "0771-4065400" and any("third_party_unverified" in f for f in life.data_flags)
        assert db.query(HospitalCapability).filter_by(hospital_id=life.id).count() == 0  # info enriched, capabilities still unknown


def test_idempotent_and_capabilities_survive_reimport(enriched):
    rows, _, _ = build(NOW.isoformat())
    with SessionLocal() as db:
        assert import_rows(db, rows, NOW)["inserted"] == 0
        assert db.query(HospitalCapability).count() == 28
        assert apply(db, EVID)["applied"] == 28 and db.query(HospitalCapability).count() == 28


def test_evidence_importer_protects_verified_capabilities(enriched, tmp_path):
    with SessionLocal() as db:
        h = db.query(Hospital).filter_by(name=CARE).one()
        c = db.query(HospitalCapability).filter_by(hospital_id=h.id, capability_code="oxygen").one()
        c.verified, c.evidence = True, "phoned the hospital (test)"; db.commit()
        s = apply(db, EVID)
        assert s["skipped_protected_verified"] == 1 and s["applied"] == 27
        assert db.query(HospitalCapability).filter_by(id=c.id).one().evidence == "phoned the hospital (test)"


EXPECTED = {
    "heart_attack": {AMB, CARE, NAR, AIIMS}, "stroke": {AMB, CARE, NAR, AIIMS},
    "severe_accident": {AMB, CARE, AIIMS}, "breathing_difficulty": {CARE},
    "severe_bleeding": {AMB, CARE, AIIMS}, "burns": {AMB, CARE, NAR, AIIMS},
    "pregnancy_emergency": {AMB, CARE, AIIMS}, "other": {AMB, CARE, NAR, AIIMS},
}


@pytest.mark.parametrize("cat", list(EXPECTED))
def test_matching_matches_evidence_for_every_category(client, enriched, patient, cat):
    r = rec(client, patient, cat)
    got = {x["name"] for x in r["recommendations"]}
    assert got == EXPECTED[cat] and r["eligible_count"] == len(EXPECTED[cat])
    assert r["fallback_hospitals"] == []  # fallback only appears when nothing is eligible
    req = r["emergency_category"]["required"]
    for x in r["recommendations"]:
        ev = x["evaluation"]
        assert sorted(ev["required_present"]) == sorted(req) and not ev["required_missing"] and not ev["required_unknown"]
        for d in ev["details"]:
            if d["status"] == "present":
                assert d["evidence"] and "http" in d["evidence"] and d["verified"] is False  # evidence surfaced, never "verified"
        assert any("not manually verified" in w for w in x["warnings"])
        assert x["travel"]["is_estimate"] and x["travel"]["source"] == "fallback_estimate"
        assert all(rs["status"] == "unknown" and rs["available"] is None for rs in x["resources"])  # no fabricated availability
    scores = [x["score"] for x in r["recommendations"]]; assert scores == sorted(scores, reverse=True)
    # hospitals with no evidence are excluded and counted as unknown, never as present
    es = r["exclusion_summary"]; assert es["excluded_count"] == r["candidate_count"] - len(EXPECTED[cat])
    assert es["excluded_missing_required"] == 0


def test_breathing_difficulty_requires_oxygen_evidence(client, enriched, patient):
    r = rec(client, patient, "breathing_difficulty")
    assert r["radius_expanded"] and [x["name"] for x in r["recommendations"]] == [CARE]
    assert r["exclusion_summary"]["by_capability"]["oxygen"]["unknown"] == 134  # AIIMS/Ambedkar/Narayana: oxygen unknown, not assumed
    unconfirmed = client.post("/matching/recommendations", json={"latitude": P[0], "longitude": P[1], "category_code": "breathing_difficulty"}, headers=patient).json()
    assert unconfirmed["eligible_count"] == 1 and unconfirmed["recommendations"][0]["evaluation"]["required_present"] == ["emergency_24x7", "oxygen"]


def test_area_without_evidenced_hospitals_stays_unconfirmed(client, enriched, patient):
    # Bhilai (Apollo BSR is the only record there and has no capability evidence); 25 km radius excludes Raipur hospitals
    r = rec(client, patient, "heart_attack", latitude=21.2163, longitude=81.3236)
    assert r["radius_expanded"] and r["search_radius_km"] == 60
    assert {x["name"] for x in r["recommendations"]} == EXPECTED["heart_attack"]  # Apollo BSR (no evidence) is NOT among them
    assert all(x["travel"]["distance_km"] > 20 for x in r["recommendations"])      # all are far from Bhilai: ETA reflects that
    near25 = client.get("/hospitals/nearby", params={"lat": 21.2163, "lon": 81.3236, "radius_km": 10}).json()
    assert [h["name"] for h in near25] == ["Apollo BSR Hospital"]
    assert db_caps_for("Apollo BSR Hospital") == 0


def db_caps_for(name):
    with SessionLocal() as db:
        h = db.query(Hospital).filter_by(name=name).one()
        return db.query(HospitalCapability).filter_by(hospital_id=h.id).count()


def test_ranking_with_osrm_and_explanations(client, enriched, patient, use_osrm):
    use_osrm(); r = rec(client, patient, "heart_attack")
    assert r["travel_estimate_source"] == "osrm"
    top = r["recommendations"][0]
    assert top["is_primary"] and top["name"] == AMB  # nearest evidenced hospital, with cath lab preferred present
    assert any("Lowest estimated travel time" in x for x in top["reasons"]) and any("cath" in x.lower() for x in top["reasons"])
    others = r["recommendations"][1:]
    assert all(any("longer than the fastest" in x for x in o["reasons"]) for o in others)
    assert all(o["travel"]["source"] == "osrm" and o["travel"]["duration_min"] >= top["travel"]["duration_min"] for o in others)


def test_journey_workflow_on_evidenced_hospital(client, admin, enriched, patient, use_osrm):
    use_osrm(); r = rec(client, patient, "stroke"); top = r["recommendations"][0]
    j = client.post("/journeys", json={"category_code": "stroke", "hospital_id": top["hospital_id"], "latitude": P[0], "longitude": P[1],
                                       "recommendation_id": r["recommendation_id"]}, headers=patient)
    assert j.status_code == 201 and j.json()["recommendation_context"]["was_primary"] and j.json()["warnings"] == []
    staff = staff_for(client, admin, top["hospital_id"]); rid = j.json()["request_id"]
    assert client.post(f"/hospital/requests/{rid}/respond", json={"decision": "accepted", "note": "demo"}, headers=staff).status_code == 200
    jj = client.get(f"/journeys/{j.json()['id']}", headers=patient).json()
    assert jj["status_label"] == "HOSPITAL_ACCEPTED" and jj["hospital"]["id"] == top["hospital_id"]
    assert "DEMO" in jj["notice"]

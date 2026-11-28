from app.db import SessionLocal
from app.models import EmergencyCategory, Hospital, HospitalCapability
from app.services.evaluation import evaluate_capabilities, requirement_profile
from tests.helpers import add_hospital, all_caps
from tests.test_api import mk_hospital

SPEC = {  # Phase 2 prototype rules
    "heart_attack": (["emergency_24x7", "icu_bed"], ["cath_lab"]),
    "stroke": (["emergency_24x7", "ct_scan", "icu_bed"], ["stroke_unit", "neurologist", "neuro_specialist"]),
    "severe_accident": (["emergency_24x7", "operating_theatre"], ["trauma_unit", "icu_bed", "ventilator", "ct_scan", "blood_bank"]),
    "breathing_difficulty": (["emergency_24x7", "oxygen"], ["icu_bed", "ventilator"]),
    "severe_bleeding": (["emergency_24x7", "operating_theatre", "blood_bank"], ["icu_bed", "trauma_unit"]),
    "burns": (["emergency_24x7"], ["burn_unit", "icu_bed"]),
    "pregnancy_emergency": (["emergency_24x7", "operating_theatre"], ["nicu", "blood_bank", "icu_bed"]),
    "other": (["emergency_24x7"], []),
}


def test_all_categories_match_spec(client):
    got = {c["code"]: (c["required"], c["preferred"]) for c in client.get("/categories").json()}
    assert got == SPEC


def _eval(h_id, cat):
    with SessionLocal() as db:
        h = db.get(Hospital, h_id); c = db.query(EmergencyCategory).filter_by(code=cat).first()
        return evaluate_capabilities(h, *requirement_profile(c))


def test_present_missing_unknown_states(client):
    h = add_hospital("H", 0.01, {"emergency_24x7": "present", "ct_scan": "missing"})  # icu_bed: no record
    ev = _eval(h, "stroke")
    assert ev.required_present == ["emergency_24x7"] and ev.required_missing == ["ct_scan"]
    assert ev.required_unknown == ["icu_bed"]  # absent record is unknown, not present
    assert not ev.eligible and "missing" in ev.explanation and "unknown" in ev.explanation


def test_unknown_is_never_eligible_and_all_present_is(client):
    h = add_hospital("U", 0.01, {"emergency_24x7": "present", "icu_bed": "unknown"})
    assert _eval(h, "heart_attack").eligible is False
    ok = add_hospital("OK", 0.01, all_caps(["emergency_24x7", "icu_bed"]))
    ev = _eval(ok, "heart_attack"); assert ev.eligible and ev.required_unknown == [] and ev.required_missing == []
    assert ev.preferred_unknown == ["cath_lab"]  # preferred unknown stays visible


def test_unverified_listing_flagged_but_eligible(client):
    h = add_hospital("L", 0.01, all_caps(["emergency_24x7"]), verified=False)
    ev = _eval(h, "other"); assert ev.eligible and ev.required_unverified == ["emergency_24x7"]


def test_ot_alias_normalised_and_conflicts_degrade(client, admin):
    hid = mk_hospital(client, admin)["id"]
    r = client.put(f"/hospitals/{hid}/capabilities", json={"capability_code": "ot", "status": "present"}, headers=admin)
    assert r.json()["capability_code"] == "operating_theatre"
    assert _eval(hid, "severe_accident").required_present == ["operating_theatre"]
    with SessionLocal() as db:  # legacy duplicate rows with conflicting status -> unknown
        db.add(HospitalCapability(hospital_id=hid, capability_code="ot", status="missing")); db.commit()
    assert _eval(hid, "severe_accident").required_unknown == ["emergency_24x7", "operating_theatre"]

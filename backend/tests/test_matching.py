from app.services.ranking import ScoringConfig, score_hospital
from app.schemas_matching import CapabilityEvaluationOut, TravelEstimate
from tests.helpers import P, STROKE_PREF, STROKE_REQ, add_hospital, all_caps

STROKE = {"latitude": P[0], "longitude": P[1], "category_code": "stroke"}


def rec(client, patient, **kw):
    r = client.post("/matching/recommendations", json={**STROKE, **kw}, headers=patient)
    assert r.status_code == 200, r.text
    return r.json()


def world():
    """near-but-ineligible, unknown, and three eligible hospitals of differing distance/quality."""
    ids = dict(
        missing=add_hospital("MissingCT", 0.005, {**all_caps(STROKE_REQ), "ct_scan": "missing"}),
        unknown=add_hospital("UnknownCaps", 0.006),
        fast=add_hospital("FastBasic", 0.02, all_caps(STROKE_REQ), status="imported_unverified", verified=False),
        full=add_hospital("FullVerified", 0.06, {**all_caps(STROKE_REQ), **all_caps(STROKE_PREF)},
                          resources={"icu_bed": (4, 10, True, 5)}),
        slow=add_hospital("SlowBasic", 0.15, all_caps(STROKE_REQ)),
    )
    return ids


def test_requires_auth_and_validation(client, patient):
    assert client.post("/matching/recommendations", json=STROKE).status_code == 401
    assert client.post("/matching/recommendations", json={**STROKE, "category_code": "nope"}, headers=patient).status_code == 422
    assert client.post("/matching/recommendations", json={**STROKE, "latitude": 91}, headers=patient).status_code == 422
    assert client.post("/matching/recommendations", json={**STROKE, "longitude": -181}, headers=patient).status_code == 422


def test_eligibility_before_ranking_ineligible_never_recommended(client, patient):
    ids = world(); r = rec(client, patient)
    rec_ids = [x["hospital_id"] for x in r["recommendations"]]
    assert ids["missing"] not in rec_ids and ids["unknown"] not in rec_ids  # nearest two are NOT eligible
    assert set(rec_ids) == {ids["fast"], ids["full"], ids["slow"]}
    assert all(x["eligibility"] == "eligible" and x["evaluation"]["eligible"] for x in r["recommendations"])
    assert r["eligible_count"] == 3 and r["candidate_count"] == 5 and r["fallback_hospitals"] == []
    es = r["exclusion_summary"]
    assert es["excluded_count"] == 2 and es["excluded_missing_required"] == 1 and es["excluded_unknown_required"] == 1
    assert es["by_capability"]["ct_scan"]["missing"] == 1


def test_ranking_order_explainability_and_structure(client, patient):
    ids = world(); r = rec(client, patient)
    recs = r["recommendations"]
    assert [x["rank"] for x in recs] == [1, 2, 3] and recs[0]["is_primary"] and not recs[1]["is_primary"]
    assert recs[0]["score"] >= recs[1]["score"] >= recs[2]["score"]
    # FullVerified (preferred caps + verified + resources) beats the closer, unverified FastBasic; SlowBasic last
    assert [x["hospital_id"] for x in recs] == [ids["full"], ids["fast"], ids["slow"]]
    top = recs[0]
    names = {f["name"] for f in top["score_breakdown"]}
    assert names == {"travel_time", "required_capabilities", "preferred_capabilities", "data_verification", "resource_availability"}
    assert any("3/3 preferred" in x for x in top["reasons"])  # reason text built from real data
    fast = recs[1]
    assert any("min longer" in x or "Lowest" in x for x in fast["reasons"])
    assert fast["verification_status"] == "imported_unverified" and any("not manually verified" in w for w in fast["warnings"])
    for k in ("travel", "resources", "evaluation", "data_age_days", "latitude", "longitude", "warnings"):
        assert k in top
    assert top["travel"]["is_estimate"] and top["travel"]["source"] == "fallback_estimate"
    assert r["travel_estimate_source"] == "fallback_estimate" and r["emergency_category"]["code"] == "stroke"
    assert "112" in r["emergency_notice"] and r["data_limitations"] and r["recommendation_id"]


def test_travel_time_influence_with_osrm(client, patient, use_osrm):
    f = use_osrm(); ids = world(); r = rec(client, patient)
    assert r["travel_estimate_source"] == "osrm" and f.calls == 1  # single matrix request for all candidates
    eta = {x["hospital_id"]: x["travel"]["duration_min"] for x in r["recommendations"]}
    assert eta[ids["fast"]] < eta[ids["full"]] < eta[ids["slow"]]
    assert all(x["travel"]["source"] == "osrm" for x in r["recommendations"])


def test_osrm_down_still_returns_labelled_results(client, patient, use_osrm):
    use_osrm("timeout"); world(); r = rec(client, patient)
    assert r["travel_estimate_source"] == "fallback_estimate" and r["recommendations"]
    assert any("approximation" in w for w in r["recommendations"][0]["warnings"])
    assert any("Routing service unavailable" in l for l in r["data_limitations"])


def test_no_eligible_returns_fallback_with_warnings_not_recommendations(client, patient):
    ids = world()
    # only unknown / missing hospitals
    from app.db import SessionLocal; from app.models import HospitalCapability
    with SessionLocal() as db:
        db.query(HospitalCapability).filter(HospitalCapability.hospital_id.in_([ids["fast"], ids["full"], ids["slow"]])).update({"status": "unknown"})
        db.commit()
    r = rec(client, patient)
    assert r["eligible_count"] == 0 and r["recommendations"] == []
    fb = r["fallback_hospitals"]; assert fb and all(x["eligibility"] == "not_confirmed" and x["score"] is None and not x["is_primary"] for x in fb)
    assert all(x["warnings"][0].startswith("SUITABILITY NOT CONFIRMED") for x in fb)
    assert fb[-1]["hospital_id"] == ids["missing"]  # explicit 'missing' sorts after merely-unknown
    assert any("No hospital could be confirmed" in l for l in r["data_limitations"])


def test_radius_expansion_and_empty_area(client, patient):
    far = add_hospital("FarEligible", 0.36, all_caps(STROKE_REQ))  # ~40 km
    r = rec(client, patient)
    assert r["radius_expanded"] and r["search_radius_km"] == 60 and [x["hospital_id"] for x in r["recommendations"]] == [far]
    near3 = [add_hospital(f"N{i}", 0.02 * (i + 1), all_caps(STROKE_REQ)) for i in range(3)]
    r2 = rec(client, patient); assert not r2["radius_expanded"] and r2["search_radius_km"] == 25
    # empty region
    r3 = rec(client, patient, latitude=10.0, longitude=77.0)
    assert r3["candidate_count"] == 0 and r3["recommendations"] == [] and r3["fallback_hospitals"] == []
    assert any("No hospitals in the database" in l for l in r3["data_limitations"]) and r3["travel_estimate_source"] == "none"


def test_resource_info_simulated_stale_unknown_and_capability_vs_availability(client, patient):
    add_hospital("Res", 0.02, all_caps(STROKE_REQ), resources={"icu_bed": (0, 8, True, 500)})
    x = rec(client, patient)["recommendations"][0]
    icu = next(r for r in x["resources"] if r["resource_code"] == "icu_bed")
    assert icu["status"] == "simulated_stale" and icu["simulated"] and icu["age_minutes"] >= 500 and "SIMULATED" in icu["note"]
    assert x["eligibility"] == "eligible"  # 0 available does NOT exclude (capability != availability)
    assert any("0 available" in w for w in x["warnings"]) and any("SIMULATED" in w for w in x["warnings"])
    assert any("stale" in w for w in x["warnings"])


def test_scoring_factors_unit():
    def ev(pp, req_unver=0):
        return CapabilityEvaluationOut(required=["a"], required_present=["a"], required_missing=[], required_unknown=[],
                                       required_unverified=["a"][:req_unver], preferred=["p", "q"], preferred_present=pp,
                                       preferred_missing=[], preferred_unknown=[], eligible=True, explanation="", details=[])
    t = lambda m: TravelEstimate(distance_km=5, duration_min=m, straight_line_km=4, source="osrm", note="")
    base, _ = score_hospital(ev(["p"]), t(20), [], "manually_verified")
    assert score_hospital(ev(["p"]), t(10), [], "manually_verified")[0] > base            # faster -> higher
    assert score_hospital(ev(["p", "q"]), t(20), [], "manually_verified")[0] > base       # preferred -> higher
    assert score_hospital(ev(["p"]), t(20), [], "imported_unverified")[0] < base          # unverified -> lower
    assert score_hospital(ev(["p"], 1), t(20), [], "manually_verified")[0] < base         # unverified capability -> lower
    cfg = ScoringConfig(w_travel=0.0)
    assert score_hospital(ev(["p"]), t(10), [], "manually_verified", cfg)[0] == score_hospital(ev(["p"]), t(50), [], "manually_verified", cfg)[0]

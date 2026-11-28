"""Matching orchestrator: discover -> evaluate -> (hard) eligibility -> route -> rank -> explain."""
import uuid
from datetime import datetime, timezone
from sqlalchemy.orm import Session
from ..constants import ALGORITHM_VERSION
from ..models import EmergencyCategory
from ..schemas_matching import (CategoryInfo, ExclusionSummary, HospitalRecommendation, MatchingResponse, TravelEstimate)
from .candidates import nearby_hospitals
from .evaluation import aware, evaluate_capabilities, requirement_profile, resource_infos
from .ranking import DEFAULT_CONFIG, ScoringConfig, build_reasons, score_hospital
from .routing import DISCLAIMER, FALLBACK_NOTE, RoutingService

RADII_KM = (25.0, 60.0)
MIN_ELIGIBLE = 3        # expand search radius when fewer strictly-eligible hospitals are found
MAX_ROUTED = 12         # per group; nearest by straight line, to bound external routing work
MAX_FALLBACK = 8


class UnknownCategory(Exception):
    pass


FLAG_TEXT = {
    "specialty_facility": "Name suggests a specialty facility that may not offer general emergency care.",
    "generic_name": "Hospital name is generic; identity needs confirmation.",
    "possible_duplicate_merged": "Merged from near-identical listings; location needs confirmation.",
    "name_truncated_in_source": "Name appears truncated in the source listing.",
    "coordinates_unverified": "Coordinates come from a third-party listing and are not verified.",
}


def _warnings(h, ev, travel, res, eligible: bool) -> list[str]:
    w = []
    if not eligible:
        w.append("SUITABILITY NOT CONFIRMED: " + ev.explanation + " Call the hospital to verify before travelling "
                 "if possible. This is not a recommendation.")
    if ev.required_unverified:
        w.append("Some required capabilities are listed but not manually verified.")
    if h.verification_status != "manually_verified":
        w.append(f"Hospital record status: {h.verification_status.replace('_', ' ')} (not manually verified).")
    if h.data_flags:
        notable = [f for f in h.data_flags if f in FLAG_TEXT]
        w.extend(FLAG_TEXT[f] for f in notable)
    if any(r.simulated for r in res):
        w.append("Resource availability shown is SIMULATED demo data, not real-time.")
    if any(r.status in ("stale", "simulated_stale") for r in res):
        w.append("Some availability information is stale.")
    if any(r.status == "unknown" for r in res):
        w.append("No availability information for some relevant resources; capability ≠ currently available.")
    if any(r.available == 0 for r in res if r.available is not None):
        w.append("A relevant resource is reported as having 0 available (not treated as exclusion).")
    if travel.source == "fallback_estimate":
        w.append("Travel time is a straight-line approximation, not a road route.")
    return w


def recommend(db: Session, routing: RoutingService, lat: float, lon: float, category_code: str,
              cfg: ScoringConfig = DEFAULT_CONFIG, now: datetime | None = None) -> MatchingResponse:
    now = now or datetime.now(timezone.utc)
    cat = db.query(EmergencyCategory).filter_by(code=category_code).first()
    if not cat:
        raise UnknownCategory(category_code)
    required, preferred = requirement_profile(cat)

    # A/B: discover candidates (expanding radius) and evaluate eligibility
    evaluated, radius = [], RADII_KM[0]
    for radius in RADII_KM:
        evaluated = [(h, d, evaluate_capabilities(h, required, preferred))
                     for h, d in nearby_hospitals(db, lat, lon, radius, load_related=True)]
        if sum(e.eligible for _, _, e in evaluated) >= MIN_ELIGIBLE:
            break
    eligible = [x for x in evaluated if x[2].eligible][:MAX_ROUTED]
    ineligible = [x for x in evaluated if not x[2].eligible]
    show_fallback = not eligible
    fallback_src = ineligible[:MAX_FALLBACK] if show_fallback else []

    # exclusion summary (over ALL candidates in final radius)
    by_cap: dict[str, dict[str, int]] = {}
    n_missing = n_unknown = 0
    for _, _, e in ineligible:
        n_missing += bool(e.required_missing); n_unknown += bool(e.required_unknown and not e.required_missing)
        for c in e.required_missing:
            by_cap.setdefault(c, {"missing": 0, "unknown": 0})["missing"] += 1
        for c in e.required_unknown:
            by_cap.setdefault(c, {"missing": 0, "unknown": 0})["unknown"] += 1

    # C: travel legs, one routing request for both groups
    group = eligible + fallback_src
    legs = routing.legs((lat, lon), [(h.latitude, h.longitude) for h, _, _ in group])
    items = []
    for (h, d, ev), leg in zip(group, legs):
        approx = leg.source != "osrm"
        travel = TravelEstimate(distance_km=round(leg.distance_m / 1000, 2), duration_min=round(leg.duration_s / 60, 1),
                                straight_line_km=round(d, 2), source=leg.source,
                                note=FALLBACK_NOTE if approx else DISCLAIMER)
        res = resource_infos(h, required + preferred, now)
        ts = aware(h.collected_at)
        items.append(dict(h=h, evaluation=ev, travel=travel, resources=res, verification_status=h.verification_status,
                          age=int((now - ts).days) if ts else None))

    n_elig = len(eligible)
    ranked = items[:n_elig]
    for it in ranked:
        it["score"], it["breakdown"] = score_hospital(it["evaluation"], it["travel"], it["resources"],
                                                     it["verification_status"], cfg)
    ranked.sort(key=lambda i: (-i["score"], i["travel"].duration_min, i["travel"].distance_km, i["h"].id))
    fb = items[n_elig:]
    fb.sort(key=lambda i: (len(i["evaluation"].required_missing), len(i["evaluation"].required_unknown),
                           i["travel"].duration_min, i["h"].id))

    def out(i, rank, is_elig):
        h = i["h"]
        return HospitalRecommendation(
            rank=rank, is_primary=is_elig and rank == 1, hospital_id=h.id, name=h.name, address=h.address,
            phone=h.phone, latitude=h.latitude, longitude=h.longitude,
            eligibility="eligible" if is_elig else "not_confirmed", score=i.get("score"),
            score_breakdown=i.get("breakdown", []), evaluation=i["evaluation"], travel=i["travel"],
            resources=i["resources"], verification_status=i["verification_status"],
            data_collected_at=aware(h.collected_at), data_age_days=i["age"],
            reasons=build_reasons(rank, i, ranked) if is_elig else
            ["Listed only because it is nearby; required capabilities could not be confirmed.", i["evaluation"].explanation],
            warnings=_warnings(h, i["evaluation"], i["travel"], i["resources"], is_elig))

    recs = [out(i, n, True) for n, i in enumerate(ranked, 1)]
    fbs = [out(i, n, False) for n, i in enumerate(fb, 1)]
    srcs = {i["travel"].source for i in items}
    limits = ["Prototype matching rules — not medical guidance or clinically validated triage.",
              "Hospital capabilities come from imported/manually entered listings and may be incomplete or outdated.",
              "Unknown capabilities are treated as NOT confirmed.",
              "Travel times are static-network estimates: no live traffic, no ambulance-specific timing.",
              "Resource availability in this demo is simulated unless stated otherwise."]
    if not evaluated:
        limits.append(f"No hospitals in the database within {radius:.0f} km of this location.")
    if show_fallback and evaluated:
        limits.append("No hospital could be confirmed as meeting all required capabilities; nearby hospitals are "
                      "shown as unconfirmed options only.")
    if "fallback_estimate" in srcs:
        limits.append("Routing service unavailable for some/all results; those use straight-line approximations.")
    return MatchingResponse(
        recommendation_id=str(uuid.uuid4()), algorithm_version=ALGORITHM_VERSION, generated_at=now,
        emergency_category=CategoryInfo(code=cat.code, label=cat.label, required=required, preferred=preferred),
        patient_location={"latitude": lat, "longitude": lon}, search_radius_km=radius,
        radius_expanded=radius > RADII_KM[0], candidate_count=len(evaluated),
        eligible_count=sum(e.eligible for _, _, e in evaluated), recommendations=recs, fallback_hospitals=fbs,
        exclusion_summary=ExclusionSummary(excluded_count=len(ineligible), excluded_missing_required=n_missing,
                                           excluded_unknown_required=n_unknown, by_capability=by_cap),
        travel_estimate_source=("none" if not srcs else srcs.pop() if len(srcs) == 1 else "mixed"),
        data_limitations=limits)

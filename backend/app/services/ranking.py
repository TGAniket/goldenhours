"""Explainable ranking. Eligibility is decided BEFORE this module (hard filter); scores only order eligible hospitals.
Score = earned / possible * 100, where possible sums only factors that apply (e.g. no preferred caps -> not scored)."""
from dataclasses import dataclass, field
from ..schemas_matching import CapabilityEvaluationOut, ResourceInfo, ScoreFactor, TravelEstimate


@dataclass
class ScoringConfig:
    w_travel: float = 40.0          # major
    w_required: float = 25.0        # major (completeness of required capabilities)
    w_preferred: float = 15.0       # moderate
    w_verification: float = 10.0    # confidence
    w_availability: float = 10.0    # confidence (resource info, freshness-weighted)
    travel_horizon_min: float = 60.0  # ETA at/after this earns 0 travel points
    verification_weights: dict = field(default_factory=lambda: {"manually_verified": 1.0, "imported_unverified": 0.3,
                                                                "needs_review": 0.1})
    simulated_factor: float = 0.5   # simulated availability counts half
    stale_factor: float = 0.3


DEFAULT_CONFIG = ScoringConfig()


def score_hospital(ev: CapabilityEvaluationOut, travel: TravelEstimate, res: list[ResourceInfo],
                   verification_status: str, cfg: ScoringConfig = DEFAULT_CONFIG) -> tuple[float, list[ScoreFactor]]:
    f: list[ScoreFactor] = []
    t = cfg.w_travel * max(0.0, 1 - travel.duration_min / cfg.travel_horizon_min)
    f.append(ScoreFactor(name="travel_time", points=round(t, 1), max_points=cfg.w_travel,
                         detail=f"Estimated {travel.duration_min:.0f} min ({travel.source}); scale 0 pts at "
                                f"{cfg.travel_horizon_min:.0f} min"))
    rc = len(ev.required_present) / len(ev.required) if ev.required else 1.0
    f.append(ScoreFactor(name="required_capabilities", points=round(cfg.w_required * rc, 1), max_points=cfg.w_required,
                         detail=f"{len(ev.required_present)}/{len(ev.required)} required listed present"))
    if ev.preferred:
        pc = len(ev.preferred_present) / len(ev.preferred)
        f.append(ScoreFactor(name="preferred_capabilities", points=round(cfg.w_preferred * pc, 1),
                             max_points=cfg.w_preferred,
                             detail=f"{len(ev.preferred_present)}/{len(ev.preferred)} preferred listed present"))
    vs = cfg.verification_weights.get(verification_status, 0.1)
    cv = (len(ev.required_present) - len(ev.required_unverified)) / len(ev.required_present) if ev.required_present else 0
    f.append(ScoreFactor(name="data_verification", points=round(cfg.w_verification * (0.7 * vs + 0.3 * cv), 1),
                         max_points=cfg.w_verification,
                         detail=f"Hospital record: {verification_status}; {cv:.0%} of required capabilities verified"))
    if res:
        vals = []
        for r in res:
            if r.status == "unknown" or not r.available:
                vals.append(0.0)
                continue
            m = cfg.simulated_factor if r.simulated else 1.0
            m *= cfg.stale_factor if r.status in ("stale", "simulated_stale") else 1.0
            vals.append(m)
        f.append(ScoreFactor(name="resource_availability", points=round(cfg.w_availability * sum(vals) / len(vals), 1),
                             max_points=cfg.w_availability,
                             detail="Availability info for relevant resources, discounted if simulated/stale/unknown"))
    else:
        f.append(ScoreFactor(name="resource_availability", points=0.0, max_points=cfg.w_availability,
                             detail="No resource information for this emergency type"))
    possible = sum(x.max_points for x in f)
    return round(sum(x.points for x in f) / possible * 100, 1), f


def build_reasons(rank: int, item: dict, all_items: list[dict]) -> list[str]:
    """Reasons derived from the actual evaluation/score data of this and other candidates."""
    ev, tr = item["evaluation"], item["travel"]
    out = [f"All {len(ev.required)} required prototype capabilities are listed as present."]
    etas = [i["travel"].duration_min for i in all_items]
    best = min(etas)
    if tr.duration_min == best:
        out.append(f"Lowest estimated travel time among eligible candidates (~{tr.duration_min:.0f} min, "
                   f"{tr.distance_km:.1f} km, {'road estimate' if tr.source == 'osrm' else 'straight-line approximation'}).")
    else:
        out.append(f"Estimated ~{tr.duration_min - best:.0f} min longer than the fastest eligible option "
                   f"(~{tr.duration_min:.0f} min total).")
    if ev.preferred:
        if ev.preferred_present:
            out.append(f"Also lists {len(ev.preferred_present)}/{len(ev.preferred)} preferred capabilities: "
                       + ", ".join(d.label for d in ev.details if d.role == "preferred" and d.status == "present") + ".")
        else:
            out.append("None of the preferred capabilities are listed as present.")
    if item["verification_status"] == "manually_verified":
        out.append("Hospital record has been manually verified.")
    if rank == 1:
        out.append("Ranked first on the configured prototype scoring (travel time, capabilities, data confidence). "
                   "This is not a medical judgement.")
    return out

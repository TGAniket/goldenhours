"""Capability evaluation + resource info. Unknown is NEVER treated as present."""
from datetime import datetime, timezone
from ..config import settings
from ..constants import CAPABILITY_ALIASES, CAPABILITY_LABELS, CAPABILITY_TO_RESOURCE, RESOURCE_TYPES
from ..models import EmergencyCategory, Hospital
from ..schemas_matching import CapabilityDetail, CapabilityEvaluationOut, ResourceInfo

RES_LABELS = {c: l for c, l, _ in RESOURCE_TYPES}


def canon(code: str) -> str:
    return CAPABILITY_ALIASES.get(code, code)


def aware(dt: datetime | None) -> datetime | None:
    return dt if dt is None or dt.tzinfo else dt.replace(tzinfo=timezone.utc)


def requirement_profile(cat: EmergencyCategory) -> tuple[list[str], list[str]]:
    return [canon(c) for c in cat.required], [canon(c) for c in cat.preferred]


def capability_states(h: Hospital) -> dict[str, tuple[str, bool, str | None]]:
    """canonical code -> (status, verified, evidence). Conflicting rows (alias duplicates) degrade to unknown."""
    out: dict[str, tuple[str, bool, str | None]] = {}
    for c in h.capabilities:
        code, row = canon(c.capability_code), (c.status, c.verified, c.evidence)
        if code in out and out[code][0] != row[0]:
            out[code] = ("unknown", False, "Conflicting records")
        else:
            out[code] = row
    return out


def evaluate_capabilities(h: Hospital, required: list[str], preferred: list[str]) -> CapabilityEvaluationOut:
    st = capability_states(h)
    get = lambda code: st.get(code, ("unknown", False, None))[0]  # absent record == unknown
    split = lambda codes: ([c for c in codes if get(c) == "present"], [c for c in codes if get(c) == "missing"],
                           [c for c in codes if get(c) == "unknown"])
    rp, rm, ru = split(required)
    pp, pm, pu = split(preferred)
    unverified = [c for c in rp if not st[c][1]]
    eligible = not rm and not ru  # strict: every required capability explicitly present
    lab = lambda cs: ", ".join(CAPABILITY_LABELS.get(c, c) for c in cs)
    if eligible:
        expl = f"All {len(required)} required prototype capabilities are listed as present."
        if unverified:
            expl += f" Not manually verified: {lab(unverified)}."
    else:
        parts = ([f"listed as missing: {lab(rm)}"] if rm else []) + ([f"unknown (not confirmed): {lab(ru)}"] if ru else [])
        expl = "Not confirmed suitable — " + "; ".join(parts) + "."
    details = [CapabilityDetail(code=c, label=CAPABILITY_LABELS.get(c, c), role=role, status=get(c),
                                verified=st.get(c, ("unknown", False, None))[1], evidence=st.get(c, (0, 0, None))[2])
               for role, codes in (("required", required), ("preferred", preferred)) for c in codes]
    return CapabilityEvaluationOut(required=required, required_present=rp, required_missing=rm, required_unknown=ru,
                                   required_unverified=unverified, preferred=preferred, preferred_present=pp,
                                   preferred_missing=pm, preferred_unknown=pu, eligible=eligible,
                                   explanation=expl, details=details)


def resource_infos(h: Hospital, codes: list[str], now: datetime) -> list[ResourceInfo]:
    """Dynamic availability for resources relevant to the emergency. Distinct from static capability."""
    rows = {r.resource_code: r for r in h.resources}
    out, seen = [], set()
    for cap in codes:
        rc = CAPABILITY_TO_RESOURCE.get(cap)
        if not rc or rc in seen:
            continue
        seen.add(rc)
        r = rows.get(rc)
        label = RES_LABELS.get(rc, rc)
        if not r:
            out.append(ResourceInfo(resource_code=rc, label=label, available=None, total=None, status="unknown",
                                    simulated=False, updated_at=None, age_minutes=None,
                                    note="No availability information. Having the capability does not mean it is free now."))
            continue
        ts = aware(r.updated_at)
        age = max(0, int((now - ts).total_seconds() // 60)) if ts else None
        stale = age is None or age > settings.resource_stale_minutes
        status = ("simulated_stale" if stale else "simulated") if r.simulated else ("stale" if stale else "reported")
        note = ("SIMULATED demo data — not real-time hospital availability." if r.simulated else
                "Hospital-reported availability.") + (f" Last updated {age} min ago (stale)." if stale and age is not None else
                                                       f" Last updated {age} min ago." if age is not None else "")
        out.append(ResourceInfo(resource_code=rc, label=label, available=r.available, total=r.total, status=status,
                                simulated=r.simulated, updated_at=ts, age_minutes=age, note=note))
    return out

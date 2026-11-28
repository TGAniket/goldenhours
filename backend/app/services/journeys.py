"""Journey logic. A journey wraps the Phase 1 EmergencyRequest (status lives on the request)."""
from datetime import datetime, timezone
from fastapi import HTTPException
from sqlalchemy.orm import Session
from ..constants import ACTIVE_STATUSES, STATUS_LABELS
from ..models import (AuditLog, EmergencyCategory, EmergencyRequest, Hospital, Journey, RecommendationSnapshot, User)
from ..schemas_journey import JourneyHospital, JourneyIn, JourneyOut, RouteBundle, RouteOut
from .routing import DISCLAIMER, FALLBACK_NOTE, RoutingService


def utcnow():
    return datetime.now(timezone.utc)


def build_route_bundle(routing: RoutingService, h: Hospital, origin: tuple[float, float],
                       alternatives: bool = True) -> RouteBundle:
    """All returned routes go to the SAME hospital coordinates (alternatives = different roads, never hospitals)."""
    routes = routing.route(origin, (h.latitude, h.longitude), alternatives)
    src = routes[0].source
    return RouteBundle(
        destination={"hospital_id": h.id, "name": h.name, "latitude": h.latitude, "longitude": h.longitude},
        origin={"latitude": origin[0], "longitude": origin[1]}, source=src,
        primary_route_id=next(r.id for r in routes if r.is_primary), computed_at=utcnow(),
        routes=[RouteOut(id=r.id, is_primary=r.is_primary, distance_km=round(r.distance_m / 1000, 2),
                         duration_min=round(r.duration_s / 60, 1), geometry=r.geometry, source=r.source,
                         direct_line=[list(c) for c in r.direct_line] if r.direct_line else None) for r in routes],
        warnings=[FALLBACK_NOTE if src == "fallback_estimate" else DISCLAIMER])


def _snapshot_context(db: Session, user: User, rec_id: str | None, category: str, hid: int) -> tuple[dict | None, str | None, list[str]]:
    if not rec_id:
        return None, None, ["No recommendation context supplied; suitability of this hospital was not evaluated."]
    snap = db.get(RecommendationSnapshot, rec_id)
    if not snap or (snap.user_id != user.id and user.role != "admin"):
        raise HTTPException(404, "Recommendation not found")
    if snap.category_code != category:
        raise HTTPException(422, "Recommendation was generated for a different emergency category")
    p = snap.payload
    for group, name in (("recommendations", "eligible"), ("fallback_hospitals", "not_confirmed")):
        for r in p.get(group, []):
            if r["hospital_id"] == hid:
                ctx = {"recommendation_id": rec_id, "generated_at": p["generated_at"], "algorithm_version": snap.algorithm_version,
                       "selected_rank": r["rank"], "selected_eligibility": r["eligibility"], "was_primary": r["is_primary"],
                       "score": r["score"], "evaluation": r["evaluation"], "travel": r["travel"],
                       "reasons": r["reasons"], "warnings": r["warnings"], "search_radius_km": p["search_radius_km"]}
                w = [] if name == "eligible" else ["Selected hospital was NOT confirmed to have the required capabilities."]
                return ctx, snap.algorithm_version, w
    return ({"recommendation_id": rec_id, "algorithm_version": snap.algorithm_version, "selected_eligibility": "not_listed"},
            snap.algorithm_version, ["Selected hospital was not in the recommendation list; suitability not evaluated."])


def active_journey_for(db: Session, user_id: int) -> Journey | None:
    return (db.query(Journey).join(EmergencyRequest, EmergencyRequest.id == Journey.request_id)
            .filter(Journey.user_id == user_id, EmergencyRequest.status.in_(ACTIVE_STATUSES))
            .order_by(Journey.id.desc()).first())


def create_journey(db: Session, routing: RoutingService, user: User, body: JourneyIn, idem_key: str | None
                   ) -> tuple[Journey, bool, list[str]]:
    if idem_key:
        ex = db.query(Journey).filter_by(user_id=user.id, idempotency_key=idem_key).first()
        if ex:
            return ex, False, []
    if not db.query(EmergencyCategory).filter_by(code=body.category_code).first():
        raise HTTPException(422, "Unknown emergency category")
    h = db.get(Hospital, body.hospital_id)
    if not h:
        raise HTTPException(404, "Hospital not found")
    act = active_journey_for(db, user.id)
    if act:  # duplicate submission protection + no silent destination change
        if act.hospital_id == body.hospital_id and db.get(EmergencyRequest, act.request_id).category_code == body.category_code:
            return act, False, []
        raise HTTPException(409, {"message": "You already have an active journey. Use change-destination to "
                                              "deliberately switch hospital, or cancel it first.", "journey_id": act.id})
    ctx, version, warns = _snapshot_context(db, user, body.recommendation_id, body.category_code, h.id)
    req = EmergencyRequest(user_id=user.id, category_code=body.category_code, hospital_id=h.id,
                           latitude=body.latitude, longitude=body.longitude, patient_context=body.patient_context)
    db.add(req); db.flush()
    bundle = build_route_bundle(routing, h, (body.latitude, body.longitude))
    j = Journey(request_id=req.id, user_id=user.id, hospital_id=h.id, idempotency_key=idem_key,
                algorithm_version=version, recommendation_id=body.recommendation_id, recommendation_context=ctx,
                route_snapshot=bundle.model_dump(mode="json"), destination_history=[])
    db.add(j)
    db.add(AuditLog(actor_user_id=user.id, action="create", entity="journey", entity_id=req.id,
                    detail={"hospital_id": h.id, "recommendation_id": body.recommendation_id}))
    db.commit()
    return j, True, warns


def journey_out(db: Session, j: Journey, extra_warnings: list[str] | None = None) -> JourneyOut:
    req, h = db.get(EmergencyRequest, j.request_id), db.get(Hospital, j.hospital_id)
    ctx = j.recommendation_context or {}
    warns = list(extra_warnings or [])
    if ctx.get("selected_eligibility") == "not_confirmed":
        warns.append("Selected hospital was NOT confirmed to have the required capabilities.")
    elif not j.recommendation_id:
        warns.append("No recommendation context: suitability of this hospital was not evaluated.")
    warns = list(dict.fromkeys(warns))
    loc = {"consent": j.location_consent, "consent_at": j.location_consent_at}
    if j.location_consent and j.last_latitude is not None:
        loc.update(last_location={"latitude": j.last_latitude, "longitude": j.last_longitude}, last_location_at=j.last_location_at)
    return JourneyOut(
        id=j.id, request_id=j.request_id, status=req.status, status_label=STATUS_LABELS[req.status],
        category_code=req.category_code, hospital=JourneyHospital.model_validate(h, from_attributes=True),
        patient_departed=j.departed_at is not None, departed_at=j.departed_at, algorithm_version=j.algorithm_version,
        recommendation_id=j.recommendation_id, recommendation_context=j.recommendation_context,
        route=RouteBundle.model_validate(j.route_snapshot) if j.route_snapshot else None, location_sharing=loc,
        destination_history=j.destination_history or [], warnings=warns, created_at=j.created_at, updated_at=j.updated_at)


def refresh_route(db: Session, routing: RoutingService, j: Journey) -> Journey:
    req, h = db.get(EmergencyRequest, j.request_id), db.get(Hospital, j.hospital_id)
    origin = ((j.last_latitude, j.last_longitude) if j.location_consent and j.last_latitude is not None
              else (req.latitude, req.longitude))
    j.route_snapshot = build_route_bundle(routing, h, origin).model_dump(mode="json")
    db.commit()
    return j


def change_destination(db: Session, routing: RoutingService, j: Journey, user: User, hospital_id: int,
                       reason: str | None, rec_id: str | None) -> tuple[Journey, int]:
    """Explicit, user-initiated only. Same request is kept; the new hospital must respond afresh."""
    req = db.get(EmergencyRequest, j.request_id)
    if req.status not in ACTIVE_STATUSES or req.status == "arrived":
        raise HTTPException(409, f"Cannot change destination while status is '{req.status}'")
    if hospital_id == j.hospital_id:
        raise HTTPException(409, "That is already the selected destination")
    new = db.get(Hospital, hospital_id)
    if not new:
        raise HTTPException(404, "Hospital not found")
    ctx, version, _ = _snapshot_context(db, user, rec_id, req.category_code, hospital_id)
    old_id = j.hospital_id
    old_responses = [{"decision": r.decision, "note": r.note, "at": r.created_at.isoformat()} for r in req.responses]
    j.destination_history = [*(j.destination_history or []), {
        "from_hospital_id": old_id, "to_hospital_id": hospital_id, "reason": reason, "at": utcnow().isoformat(),
        "previous_status": req.status, "previous_hospital_responses": old_responses}]
    for r in list(req.responses):
        db.delete(r)  # the new hospital must not inherit the old hospital's response
    req.hospital_id, req.status = hospital_id, "pending"
    j.hospital_id, j.recommendation_id, j.recommendation_context = hospital_id, rec_id, ctx
    j.algorithm_version = version or j.algorithm_version
    db.add(AuditLog(actor_user_id=user.id, action="change_destination", entity="journey", entity_id=j.id,
                    detail={"from": old_id, "to": hospital_id, "reason": reason}))
    db.flush()
    origin = (j.last_latitude, j.last_longitude) if j.location_consent and j.last_latitude is not None else (req.latitude, req.longitude)
    j.route_snapshot = build_route_bundle(routing, new, origin).model_dump(mode="json")
    db.commit()
    return j, old_id


def set_consent(db: Session, j: Journey, granted: bool) -> Journey:
    j.location_consent, j.location_consent_at = granted, utcnow() if granted else None
    if not granted:  # revoke -> erase stored location
        j.last_latitude = j.last_longitude = j.last_location_at = None
    db.commit()
    return j


def update_location(db: Session, j: Journey, lat: float, lon: float) -> Journey:
    if not j.location_consent:
        raise HTTPException(403, "Location sharing consent has not been granted")
    if db.get(EmergencyRequest, j.request_id).status not in ACTIVE_STATUSES:
        raise HTTPException(409, "Journey is no longer active")
    j.last_latitude, j.last_longitude, j.last_location_at = lat, lon, utcnow()
    db.commit()
    return j

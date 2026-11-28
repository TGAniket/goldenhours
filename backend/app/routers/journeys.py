from fastapi import APIRouter, Depends, Header, HTTPException, Response
from sqlalchemy.orm import Session
from ..constants import ACTIVE_STATUSES
from ..db import get_db
from ..models import Hospital, Journey, User
from ..schemas_journey import (ChangeDestinationIn, ConsentIn, JourneyIn, JourneyOut, LocationIn, RouteBundle,
                               RoutePreviewIn)
from ..security import current_user
from ..services import journeys as svc
from ..services.routing import RoutingService, get_routing_service
from ..ws import hub
from .requests import _can_view, _emit, _load, _transition

router = APIRouter(tags=["journeys"])


def _journey(db, jid) -> Journey:
    j = db.get(Journey, jid)
    if not j:
        raise HTTPException(404, "Journey not found")
    return j


def _owned(db, jid, user) -> Journey:
    j = _journey(db, jid)
    if j.user_id != user.id and user.role != "admin":
        raise HTTPException(403, "Only the patient who created this journey can do this")
    return j


@router.post("/journeys", response_model=JourneyOut, status_code=201)
async def create_journey(body: JourneyIn, response: Response, idempotency_key: str | None = Header(default=None, max_length=80),
                         db: Session = Depends(get_db), user: User = Depends(current_user),
                         routing: RoutingService = Depends(get_routing_service)):
    """Select a hospital: creates the Phase 1 emergency request + journey + route. Idempotent."""
    j, created, warns = svc.create_journey(db, routing, user, body, idempotency_key)
    if created:
        await _emit(db, _load(db, j.request_id), "request.created")
    else:
        response.status_code = 200
    return svc.journey_out(db, j, warns)


@router.get("/journeys/active", response_model=JourneyOut | None)
def active(db: Session = Depends(get_db), user: User = Depends(current_user)):
    j = svc.active_journey_for(db, user.id)
    return svc.journey_out(db, j) if j else None


@router.get("/journeys/{jid}", response_model=JourneyOut)
def get_journey(jid: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    j = _journey(db, jid)
    _can_view(db, user, _load(db, j.request_id))
    return svc.journey_out(db, j)


@router.get("/journeys/{jid}/route", response_model=RouteBundle)
def get_route(jid: int, refresh: bool = False, db: Session = Depends(get_db), user: User = Depends(current_user),
              routing: RoutingService = Depends(get_routing_service)):
    j = _journey(db, jid)
    _can_view(db, user, _load(db, j.request_id))
    if refresh and (j.user_id == user.id or user.role == "admin"):
        svc.refresh_route(db, routing, j)
    return RouteBundle.model_validate(j.route_snapshot)


@router.post("/journeys/{jid}/depart", response_model=JourneyOut)
async def depart(jid: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    """Patient signals they are on their way (does not change the hospital's response status)."""
    j = _owned(db, jid, user)
    r = _load(db, j.request_id)
    if r.status not in ACTIVE_STATUSES:
        raise HTTPException(409, f"Journey is '{r.status}'")
    j.departed_at = j.departed_at or svc.utcnow(); db.commit()
    await hub.publish(f"hospital:{j.hospital_id}", {"event": "journey.departed", "request_id": r.id})
    await hub.publish(f"request:{r.id}", {"event": "journey.departed", "request_id": r.id})
    return svc.journey_out(db, j)


@router.post("/journeys/{jid}/cancel", response_model=JourneyOut)
async def cancel(jid: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    j = _owned(db, jid, user)
    r = _load(db, j.request_id)
    _transition(r, "cancelled"); db.commit()
    await _emit(db, r, "request.status")
    return svc.journey_out(db, j)


@router.post("/journeys/{jid}/change-destination", response_model=JourneyOut)
async def change_destination(jid: int, body: ChangeDestinationIn, db: Session = Depends(get_db),
                             user: User = Depends(current_user), routing: RoutingService = Depends(get_routing_service)):
    """Deliberate, user-initiated destination change. The system never does this automatically."""
    j = _owned(db, jid, user)
    j, old = svc.change_destination(db, routing, j, user, body.hospital_id, body.reason, body.recommendation_id)
    await hub.publish(f"hospital:{old}", {"event": "request.destination_changed", "request_id": j.request_id})
    await _emit(db, _load(db, j.request_id), "request.created")  # new hospital sees it as a fresh pending request
    return svc.journey_out(db, j)


@router.put("/journeys/{jid}/location-consent", response_model=JourneyOut)
def consent(jid: int, body: ConsentIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    return svc.journey_out(db, svc.set_consent(db, _owned(db, jid, user), body.granted))


@router.put("/journeys/{jid}/location", response_model=JourneyOut)
async def location(jid: int, body: LocationIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    j = _owned(db, jid, user)
    svc.update_location(db, j, body.latitude, body.longitude)
    await hub.publish(f"hospital:{j.hospital_id}", {"event": "journey.location", "request_id": j.request_id,
                                                     "latitude": body.latitude, "longitude": body.longitude})
    return svc.journey_out(db, j)


@router.post("/routes/preview", response_model=RouteBundle)
def preview(body: RoutePreviewIn, db: Session = Depends(get_db), _: User = Depends(current_user),
            routing: RoutingService = Depends(get_routing_service)):
    h = db.get(Hospital, body.hospital_id)
    if not h:
        raise HTTPException(404, "Hospital not found")
    return svc.build_route_bundle(routing, h, (body.latitude, body.longitude), body.alternatives)

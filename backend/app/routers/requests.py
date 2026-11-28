from fastapi import APIRouter, Depends, HTTPException, WebSocket, WebSocketDisconnect
from sqlalchemy.orm import Session, selectinload
from .. import schemas
from ..constants import REQUEST_TRANSITIONS
from ..db import SessionLocal, get_db
from ..models import (AuditLog, EmergencyCategory, EmergencyRequest, Hospital, HospitalResponse, Journey, Notification, User)
from ..schemas_journey import JourneyOut
from ..services import journeys as journey_svc
from ..security import current_user, decode_token, require_roles, staff_hospital_id
from ..ws import hub

router = APIRouter(tags=["requests"])


@router.get("/categories", response_model=list[schemas.CategoryOut])
def categories(db: Session = Depends(get_db)):
    return db.query(EmergencyCategory).order_by(EmergencyCategory.id).all()


def _load(db, rid) -> EmergencyRequest:
    r = db.query(EmergencyRequest).populate_existing().options(selectinload(EmergencyRequest.responses)).filter_by(id=rid).first()
    if not r:
        raise HTTPException(404, "Request not found")
    return r


def _can_view(db, user: User, r: EmergencyRequest):
    if user.role == "admin" or r.user_id == user.id:
        return
    if user.role == "hospital_staff" and staff_hospital_id(db, user) == r.hospital_id:
        return
    raise HTTPException(403, "Not allowed")


async def _emit(db, r: EmergencyRequest, event: str):
    payload = {"event": event, **schemas.RequestOut.model_validate(r).model_dump(mode="json")}
    db.add(Notification(request_id=r.id, kind=event, payload={"status": r.status}))
    db.commit()
    await hub.publish(f"request:{r.id}", payload)
    await hub.publish(f"hospital:{r.hospital_id}", payload)


def _transition(r: EmergencyRequest, new: str):
    if new not in REQUEST_TRANSITIONS[r.status]:
        raise HTTPException(409, f"Cannot move request from '{r.status}' to '{new}'")
    r.status = new


@router.post("/requests", response_model=schemas.RequestOut, status_code=201)
async def create_request(body: schemas.RequestIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    if not db.query(EmergencyCategory).filter_by(code=body.category_code).first():
        raise HTTPException(422, "Unknown emergency category")
    if not db.get(Hospital, body.hospital_id):
        raise HTTPException(404, "Hospital not found")
    r = EmergencyRequest(user_id=user.id, **body.model_dump())
    db.add(r); db.flush()
    db.add(AuditLog(actor_user_id=user.id, action="create", entity="emergency_request", entity_id=r.id))
    db.commit()
    r = _load(db, r.id)
    await _emit(db, r, "request.created")
    return r


@router.get("/requests/mine", response_model=list[schemas.RequestOut])
def my_requests(db: Session = Depends(get_db), user: User = Depends(current_user)):
    return db.query(EmergencyRequest).options(selectinload(EmergencyRequest.responses)) \
        .filter_by(user_id=user.id).order_by(EmergencyRequest.id.desc()).all()


@router.get("/requests/{rid}", response_model=schemas.RequestOut)
def get_request(rid: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    r = _load(db, rid); _can_view(db, user, r)
    return r


@router.post("/requests/{rid}/cancel", response_model=schemas.RequestOut)
async def cancel(rid: int, db: Session = Depends(get_db), user: User = Depends(current_user)):
    r = _load(db, rid)
    if r.user_id != user.id and user.role != "admin":
        raise HTTPException(403, "Not allowed")
    _transition(r, "cancelled"); db.commit()
    await _emit(db, r, "request.status")
    return r


# ---- demo hospital dashboard ----
@router.get("/hospital/requests", response_model=list[schemas.RequestOut])
def incoming(status: str | None = None, hospital_id: int | None = None, db: Session = Depends(get_db),
             user: User = Depends(require_roles("hospital_staff", "admin"))):
    hid = staff_hospital_id(db, user) if user.role == "hospital_staff" else hospital_id
    qs = db.query(EmergencyRequest).options(selectinload(EmergencyRequest.responses))
    if hid:
        qs = qs.filter_by(hospital_id=hid)
    if status:
        qs = qs.filter_by(status=status)
    return qs.order_by(EmergencyRequest.id.desc()).all()


@router.get("/hospital/me", response_model=schemas.HospitalDetail)
def my_hospital(db: Session = Depends(get_db), user: User = Depends(require_roles("hospital_staff"))):
    """The hospital this staff account is scoped to (needed by the dashboard to show identity / join its WS channel)."""
    hid = staff_hospital_id(db, user)
    h = db.query(Hospital).options(selectinload(Hospital.capabilities), selectinload(Hospital.resources)) \
        .filter_by(id=hid).first() if hid else None
    if not h:
        raise HTTPException(404, "This staff account is not linked to a hospital")
    return h


def _staff_request(db, rid, user) -> EmergencyRequest:
    r = _load(db, rid)
    if user.role == "hospital_staff" and staff_hospital_id(db, user) != r.hospital_id:
        raise HTTPException(403, "Request belongs to another hospital")
    return r


@router.post("/hospital/requests/{rid}/respond", response_model=schemas.RequestOut)
async def respond(rid: int, body: schemas.RespondIn, db: Session = Depends(get_db),
                  user: User = Depends(require_roles("hospital_staff", "admin"))):
    r = _staff_request(db, rid, user)
    _transition(r, body.decision)
    db.add(HospitalResponse(request_id=r.id, staff_user_id=user.id, decision=body.decision, note=body.note))
    db.commit(); r = _load(db, rid)
    await _emit(db, r, "request.responded")
    return r


@router.post("/hospital/requests/{rid}/status", response_model=schemas.RequestOut)
async def update_status(rid: int, body: schemas.StatusIn, db: Session = Depends(get_db),
                        user: User = Depends(require_roles("hospital_staff", "admin"))):
    r = _staff_request(db, rid, user)
    _transition(r, body.status)
    db.add(HospitalResponse(request_id=r.id, staff_user_id=user.id, decision="status_update",
                            note=f"{body.status}" + (f": {body.note}" if body.note else "")))
    db.commit(); r = _load(db, rid)
    await _emit(db, r, "request.status")
    return r


# ---- websockets (token via ?token=) ----
async def _ws_loop(ws: WebSocket, channel: str):
    await hub.join(channel, ws)
    try:
        while True:
            await ws.receive_text()  # keepalive / ignore
    except WebSocketDisconnect:
        hub.leave(channel, ws)


@router.websocket("/ws/requests/{rid}")
async def ws_request(ws: WebSocket, rid: int, token: str):
    db = SessionLocal()
    try:
        user = db.get(User, decode_token(token)); r = db.get(EmergencyRequest, rid)
        if not user or not r:
            return await ws.close(code=4404)
        _can_view(db, user, r)
    except HTTPException:
        return await ws.close(code=4403)
    finally:
        db.close()
    await _ws_loop(ws, f"request:{rid}")


@router.websocket("/ws/hospitals/{hid}")
async def ws_hospital(ws: WebSocket, hid: int, token: str):
    db = SessionLocal()
    try:
        user = db.get(User, decode_token(token))
        ok = user and (user.role == "admin" or (user.role == "hospital_staff" and staff_hospital_id(db, user) == hid))
    except HTTPException:
        ok = False
    finally:
        db.close()
    if not ok:
        return await ws.close(code=4403)
    await _ws_loop(ws, f"hospital:{hid}")


@router.get("/hospital/requests/{rid}/journey", response_model=JourneyOut | None)
def request_journey(rid: int, db: Session = Depends(get_db),
                    user: User = Depends(require_roles("hospital_staff", "admin"))):
    """Journey linked to a request, for the owning hospital. Patient location is included only if the patient consented."""
    r = _staff_request(db, rid, user)
    j = db.query(Journey).filter_by(request_id=r.id).first()
    return journey_svc.journey_out(db, j) if j else None

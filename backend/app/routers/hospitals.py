from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session, selectinload
from .. import schemas
from ..constants import CAPABILITY_ALIASES, CAPABILITY_CODES
from ..db import get_db
from ..services.candidates import nearby_hospitals
from ..models import (AuditLog, Hospital, HospitalCapability, HospitalResource, HospitalStaff, ResourceHistory,
                      ResourceType, User)
from ..security import current_user, hash_password, require_roles, staff_hospital_id

router = APIRouter(tags=["hospitals"])
admin_only = require_roles("admin")


def _get(db, hid) -> Hospital:
    h = db.get(Hospital, hid)
    if not h:
        raise HTTPException(404, "Hospital not found")
    return h


def _can_manage(db, user: User, hid: int):
    if user.role == "admin" or (user.role == "hospital_staff" and staff_hospital_id(db, user) == hid):
        return
    raise HTTPException(403, "Not allowed for this hospital")


@router.get("/hospitals", response_model=list[schemas.HospitalOut])
def list_hospitals(q: str | None = None, verification_status: str | None = None,
                   limit: int = Query(100, le=500), offset: int = 0, db: Session = Depends(get_db)):
    qs = db.query(Hospital)
    if q:
        qs = qs.filter(Hospital.name.ilike(f"%{q}%"))
    if verification_status:
        qs = qs.filter_by(verification_status=verification_status)
    return qs.order_by(Hospital.name).offset(offset).limit(limit).all()


@router.get("/hospitals/nearby", response_model=list[schemas.HospitalNearby])
def nearby(lat: float, lon: float, radius_km: float = Query(70, le=200), limit: int = Query(50, le=200),
           db: Session = Depends(get_db)):
    """Geographic candidates only (bounding box prefilter + Haversine). Matching lives in /matching."""
    return [schemas.HospitalNearby(**schemas.HospitalOut.model_validate(h).model_dump(), distance_km=round(d, 2))
            for h, d in nearby_hospitals(db, lat, lon, radius_km, limit)]


@router.get("/hospitals/{hid}", response_model=schemas.HospitalDetail)
def get_hospital(hid: int, db: Session = Depends(get_db)):
    h = db.query(Hospital).options(selectinload(Hospital.capabilities), selectinload(Hospital.resources)) \
        .filter_by(id=hid).first()
    if not h:
        raise HTTPException(404, "Hospital not found")
    return h


@router.post("/hospitals", response_model=schemas.HospitalOut, status_code=201)
def create_hospital(body: schemas.HospitalIn, db: Session = Depends(get_db), user: User = Depends(admin_only)):
    h = Hospital(**body.model_dump(), collected_at=datetime.now(timezone.utc))
    db.add(h)
    db.add(AuditLog(actor_user_id=user.id, action="create", entity="hospital", detail={"name": body.name}))
    db.commit()
    return h


@router.patch("/hospitals/{hid}", response_model=schemas.HospitalOut)
def patch_hospital(hid: int, body: schemas.HospitalPatch, db: Session = Depends(get_db),
                   user: User = Depends(admin_only)):
    h = _get(db, hid)
    for k, v in body.model_dump(exclude_unset=True).items():
        setattr(h, k, v)
    db.add(AuditLog(actor_user_id=user.id, action="update", entity="hospital", entity_id=hid,
                    detail=body.model_dump(exclude_unset=True)))
    db.commit()
    return h


@router.delete("/hospitals/{hid}", status_code=204)
def delete_hospital(hid: int, db: Session = Depends(get_db), user: User = Depends(admin_only)):
    h = _get(db, hid)
    db.add(AuditLog(actor_user_id=user.id, action="delete", entity="hospital", entity_id=hid))
    db.delete(h); db.commit()


@router.post("/hospitals/{hid}/staff", response_model=schemas.UserOut, status_code=201)
def add_staff(hid: int, body: schemas.StaffCreate, db: Session = Depends(get_db), _: User = Depends(admin_only)):
    _get(db, hid)
    if db.query(User).filter_by(email=body.email.lower()).first():
        raise HTTPException(409, "Email already registered")
    u = User(email=body.email.lower(), password_hash=hash_password(body.password), name=body.name,
             role="hospital_staff")
    db.add(u); db.flush()
    db.add(HospitalStaff(user_id=u.id, hospital_id=hid)); db.commit()
    return u


# ---- capabilities (static) ----
@router.get("/hospitals/{hid}/capabilities", response_model=list[schemas.CapabilityOut])
def get_caps(hid: int, db: Session = Depends(get_db)):
    _get(db, hid)
    return db.query(HospitalCapability).filter_by(hospital_id=hid).all()


@router.put("/hospitals/{hid}/capabilities", response_model=schemas.CapabilityOut)
def set_cap(hid: int, body: schemas.CapabilityIn, db: Session = Depends(get_db), user: User = Depends(current_user)):
    _get(db, hid); _can_manage(db, user, hid)
    body.capability_code = CAPABILITY_ALIASES.get(body.capability_code, body.capability_code)
    if body.capability_code not in CAPABILITY_CODES:
        raise HTTPException(422, f"Unknown capability. Allowed: {CAPABILITY_CODES}")
    c = db.query(HospitalCapability).filter_by(hospital_id=hid, capability_code=body.capability_code).first()
    if c:
        for k, v in body.model_dump().items():
            setattr(c, k, v)
    else:
        c = HospitalCapability(hospital_id=hid, **body.model_dump()); db.add(c)
    db.commit()
    return c


# ---- resources (dynamic, demo = simulated) ----
@router.get("/hospitals/{hid}/resources", response_model=list[schemas.ResourceOut])
def get_resources(hid: int, db: Session = Depends(get_db)):
    _get(db, hid)
    return db.query(HospitalResource).filter_by(hospital_id=hid).all()


@router.put("/hospitals/{hid}/resources", response_model=schemas.ResourceOut)
def set_resource(hid: int, body: schemas.ResourceIn, db: Session = Depends(get_db),
                 user: User = Depends(current_user)):
    _get(db, hid); _can_manage(db, user, hid)
    if not db.query(ResourceType).filter_by(code=body.resource_code).first():
        raise HTTPException(422, "Unknown resource type")
    r = db.query(HospitalResource).filter_by(hospital_id=hid, resource_code=body.resource_code).first()
    if r:
        r.available, r.total, r.simulated = body.available, body.total, True
    else:
        r = HospitalResource(hospital_id=hid, simulated=True, **body.model_dump()); db.add(r)
    db.add(ResourceHistory(hospital_id=hid, resource_code=body.resource_code, available=body.available,
                           simulated=True, changed_by=user.id))
    db.commit()
    return r


@router.get("/hospitals/{hid}/resources/history")
def resource_history(hid: int, limit: int = 50, db: Session = Depends(get_db)):
    _get(db, hid)
    rows = db.query(ResourceHistory).filter_by(hospital_id=hid).order_by(ResourceHistory.id.desc()).limit(limit).all()
    return [{"resource_code": r.resource_code, "available": r.available, "simulated": r.simulated,
             "recorded_at": r.recorded_at} for r in rows]

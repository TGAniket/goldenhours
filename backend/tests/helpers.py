import json
from datetime import datetime, timedelta, timezone
import httpx
from app.db import SessionLocal
from app.geo import haversine_km
from app.models import Hospital, HospitalCapability, HospitalResource
from app.services.routing import OSRMProvider, RoutingService

P = (21.2514, 81.6296)  # patient (Raipur)
STROKE_REQ = ["emergency_24x7", "ct_scan", "icu_bed"]
STROKE_PREF = ["stroke_unit", "neurologist", "neuro_specialist"]


def add_hospital(name, dlat, caps=None, status="manually_verified", verified=True, resources=None, dlon=0.0):
    """caps: {code: 'present'|'missing'|'unknown'}; resources: {code: (available, total, simulated, age_min)}"""
    with SessionLocal() as db:
        h = Hospital(name=name, latitude=P[0] + dlat, longitude=P[1] + dlon, source="manual", verification_status=status,
                     collected_at=datetime.now(timezone.utc) - timedelta(days=3))
        db.add(h); db.flush()
        for c, s in (caps or {}).items():
            db.add(HospitalCapability(hospital_id=h.id, capability_code=c, status=s, verified=verified))
        for c, (av, tot, sim, age) in (resources or {}).items():
            db.add(HospitalResource(hospital_id=h.id, resource_code=c, available=av, total=tot, simulated=sim,
                                    updated_at=datetime.now(timezone.utc) - timedelta(minutes=age)))
        db.commit()
        return h.id


def all_caps(codes, status="present"):
    return {c: status for c in codes}


class FakeOSRM:
    """Serves OSRM-shaped JSON via httpx.MockTransport so the real OSRMProvider code path is exercised."""
    def __init__(self, mode="ok", min_per_km=1.5):
        self.mode, self.calls, self.min_per_km = mode, 0, min_per_km
        self.client = httpx.Client(transport=httpx.MockTransport(self.handle))

    def handle(self, req: httpx.Request) -> httpx.Response:
        self.calls += 1
        if self.mode == "timeout":
            raise httpx.ConnectTimeout("timeout", request=req)
        if self.mode == "500":
            return httpx.Response(500, text="boom")
        if self.mode == "html":
            return httpx.Response(200, text="<html>not json</html>")
        coords = [tuple(map(float, c.split(","))) for c in req.url.path.split("/")[-1].split(";")]
        o = coords[0]
        if "/table/" in req.url.path:
            if self.mode == "malformed":
                return httpx.Response(200, json={"code": "Ok", "durations": [[1]]})
            km = [haversine_km(o[1], o[0], c[1], c[0]) for c in coords[1:]]
            dur = [k * self.min_per_km * 60 for k in km]
            dist = [k * 1200 for k in km]
            if self.mode == "partial":
                dur[0] = dist[0] = None
            return httpx.Response(200, json={"code": "Ok", "durations": [dur], "distances": [dist]})
        if self.mode == "malformed":
            return httpx.Response(200, json={"code": "Ok", "routes": [{"distance": 1}]})
        d = coords[1]
        mid = ((o[0] + d[0]) / 2, (o[1] + d[1]) / 2)
        km = haversine_km(o[1], o[0], d[1], d[0])
        routes = [{"distance": km * 1200, "duration": km * self.min_per_km * 60,
                   "geometry": {"type": "LineString", "coordinates": [list(o), list(mid), list(d)]}}]
        if req.url.params.get("alternatives") == "true":
            routes.append({"distance": km * 1400, "duration": km * self.min_per_km * 80,
                           "geometry": {"type": "LineString", "coordinates": [list(o), [mid[0] + .01, mid[1]], list(d)]}})
        return httpx.Response(200, json={"code": "Ok", "routes": routes})

    def service(self, **kw):
        return RoutingService(OSRMProvider(base_url="http://osrm.test", client=self.client), breaker_seconds=0, **kw)

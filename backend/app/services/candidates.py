"""Geographic candidate discovery (single implementation, used by /hospitals/nearby and matching)."""
from math import cos, radians
from sqlalchemy.orm import Session, selectinload
from ..geo import haversine_km
from ..models import Hospital


def nearby_hospitals(db: Session, lat: float, lon: float, radius_km: float, limit: int | None = None,
                     load_related: bool = False) -> list[tuple[Hospital, float]]:
    """Bounding box prefilter in SQL, then exact Haversine filter. Returns [(hospital, km)] nearest first."""
    dlat = radius_km / 111.0
    dlon = radius_km / (111.0 * max(0.1, abs(cos(radians(lat)))))
    qs = db.query(Hospital).filter(Hospital.latitude.between(lat - dlat, lat + dlat),
                                   Hospital.longitude.between(lon - dlon, lon + dlon))
    if load_related:
        qs = qs.options(selectinload(Hospital.capabilities), selectinload(Hospital.resources))
    out = []
    for h in qs.all():
        d = haversine_km(lat, lon, h.latitude, h.longitude)
        if d <= radius_km:
            out.append((h, d))
    out.sort(key=lambda x: (x[1], x[0].id))
    return out[:limit] if limit else out

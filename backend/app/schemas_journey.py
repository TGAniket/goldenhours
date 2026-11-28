from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field


class JourneyIn(BaseModel):
    category_code: str
    hospital_id: int
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    patient_context: dict | None = None
    recommendation_id: str | None = None


class ChangeDestinationIn(BaseModel):
    hospital_id: int
    reason: str | None = Field(default=None, max_length=300)
    recommendation_id: str | None = None


class ConsentIn(BaseModel):
    granted: bool


class LocationIn(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)


class RoutePreviewIn(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    hospital_id: int
    alternatives: bool = True


class RouteOut(BaseModel):
    id: str
    is_primary: bool
    distance_km: float
    duration_min: float
    geometry: dict | None  # GeoJSON LineString, [lon, lat] order; null when no road geometry is available
    direct_line: list[list[float]] | None = None  # fallback only: straight line, NOT a road route
    source: Literal["osrm", "fallback_estimate"]


class RouteBundle(BaseModel):
    destination: dict
    origin: dict
    source: Literal["osrm", "fallback_estimate"]
    is_estimate: bool = True
    primary_route_id: str
    routes: list[RouteOut]
    computed_at: datetime
    warnings: list[str]


class JourneyHospital(BaseModel):
    id: int
    name: str
    address: str | None
    phone: str | None
    latitude: float
    longitude: float
    verification_status: str


class JourneyOut(BaseModel):
    id: int
    request_id: int
    status: str
    status_label: str
    category_code: str
    hospital: JourneyHospital
    patient_departed: bool
    departed_at: datetime | None
    algorithm_version: str | None
    recommendation_id: str | None
    recommendation_context: dict | None
    route: RouteBundle | None
    location_sharing: dict
    destination_history: list[dict]
    warnings: list[str]
    notice: str = "DEMO journey — hospital acceptance is simulated; not an ambulance dispatch. In an emergency call 112."
    created_at: datetime
    updated_at: datetime

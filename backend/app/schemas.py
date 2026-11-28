from datetime import datetime
from typing import Literal
from pydantic import BaseModel, ConfigDict, EmailStr, Field


class ORM(BaseModel):
    model_config = ConfigDict(from_attributes=True)


class RegisterIn(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8)
    name: str = "User"


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class RefreshIn(BaseModel):
    refresh_token: str


class TokenOut(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"
    role: str


class UserOut(ORM):
    id: int
    email: str | None
    name: str
    role: str
    is_guest: bool


class StaffCreate(BaseModel):
    email: EmailStr
    password: str = Field(min_length=8)
    name: str = "Hospital Staff"


class HospitalIn(BaseModel):
    name: str
    address: str | None = None
    city: str | None = None
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    phone: str | None = None
    website: str | None = None
    source: str = "manual"
    source_ref: str | None = None
    verification_status: Literal["imported_unverified", "needs_review", "manually_verified"] = "manually_verified"


class HospitalPatch(BaseModel):
    name: str | None = None
    address: str | None = None
    city: str | None = None
    latitude: float | None = None
    longitude: float | None = None
    phone: str | None = None
    website: str | None = None
    verification_status: Literal["imported_unverified", "needs_review", "manually_verified"] | None = None


class CapabilityIn(BaseModel):
    capability_code: str
    status: Literal["present", "missing", "unknown"]
    evidence: str | None = None
    verified: bool = False


class CapabilityOut(ORM, CapabilityIn):
    updated_at: datetime


class ResourceIn(BaseModel):
    resource_code: str
    available: int = Field(ge=0)
    total: int | None = Field(default=None, ge=0)


class ResourceOut(ORM):
    resource_code: str
    available: int
    total: int | None
    simulated: bool
    updated_at: datetime
    label: str = "SIMULATED demo data — not real-time hospital capacity"


class HospitalOut(ORM):
    id: int
    name: str
    address: str | None
    city: str | None
    latitude: float
    longitude: float
    phone: str | None
    website: str | None
    source: str
    source_ref: str | None
    verification_status: str
    collected_at: datetime | None
    updated_at: datetime
    hospital_type: str | None = None
    source_url: str | None = None
    data_flags: list[str] | None = None


class HospitalDetail(HospitalOut):
    capabilities: list[CapabilityOut] = []
    resources: list[ResourceOut] = []


class HospitalNearby(HospitalOut):
    distance_km: float


class CategoryOut(ORM):
    code: str
    label: str
    required: list[str]
    preferred: list[str]
    disclaimer: str = "Prototype rules, not medical guidance or clinically validated triage."


class RequestIn(BaseModel):
    category_code: str
    hospital_id: int
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    patient_context: dict | None = None


class ResponseOut(ORM):
    id: int
    decision: str
    note: str | None
    created_at: datetime


class RequestOut(ORM):
    id: int
    category_code: str
    hospital_id: int
    latitude: float
    longitude: float
    patient_context: dict | None
    status: str
    is_demo: bool = True
    created_at: datetime
    updated_at: datetime
    responses: list[ResponseOut] = []
    notice: str = "DEMO request — not sent to a real hospital. In an emergency call 112."


class RespondIn(BaseModel):
    decision: Literal["accepted", "declined"]
    note: str | None = None


class StatusIn(BaseModel):
    status: Literal["preparing", "en_route", "arrived", "completed", "cancelled"]
    note: str | None = None

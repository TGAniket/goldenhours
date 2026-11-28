from datetime import datetime
from typing import Literal
from pydantic import BaseModel, Field


class RecommendationIn(BaseModel):
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    category_code: str
    patient_context: dict | None = None  # accepted for the frontend; not used to alter eligibility


class CapabilityDetail(BaseModel):
    code: str
    label: str
    role: Literal["required", "preferred"]
    status: Literal["present", "missing", "unknown"]
    verified: bool
    evidence: str | None = None


class CapabilityEvaluationOut(BaseModel):
    required: list[str]
    required_present: list[str]
    required_missing: list[str]
    required_unknown: list[str]
    required_unverified: list[str]  # listed present but not manually verified
    preferred: list[str]
    preferred_present: list[str]
    preferred_missing: list[str]
    preferred_unknown: list[str]
    eligible: bool
    explanation: str
    details: list[CapabilityDetail]


class TravelEstimate(BaseModel):
    distance_km: float
    duration_min: float
    straight_line_km: float
    source: Literal["osrm", "fallback_estimate"]
    is_estimate: bool = True
    note: str


class ResourceInfo(BaseModel):
    resource_code: str
    label: str
    available: int | None
    total: int | None
    status: Literal["unknown", "simulated", "simulated_stale", "reported", "stale"]
    simulated: bool
    updated_at: datetime | None
    age_minutes: int | None
    note: str


class ScoreFactor(BaseModel):
    name: str
    points: float
    max_points: float
    detail: str


class HospitalRecommendation(BaseModel):
    rank: int
    is_primary: bool
    hospital_id: int
    name: str
    address: str | None
    phone: str | None
    latitude: float
    longitude: float
    eligibility: Literal["eligible", "not_confirmed"]
    score: float | None
    score_breakdown: list[ScoreFactor]
    evaluation: CapabilityEvaluationOut
    travel: TravelEstimate
    resources: list[ResourceInfo]
    verification_status: str
    data_collected_at: datetime | None
    data_age_days: int | None
    reasons: list[str]
    warnings: list[str]


class CategoryInfo(BaseModel):
    code: str
    label: str
    required: list[str]
    preferred: list[str]


class ExclusionSummary(BaseModel):
    excluded_count: int
    excluded_missing_required: int
    excluded_unknown_required: int
    by_capability: dict[str, dict[str, int]]


class MatchingResponse(BaseModel):
    recommendation_id: str
    algorithm_version: str
    generated_at: datetime
    emergency_category: CategoryInfo
    patient_location: dict
    search_radius_km: float
    radius_expanded: bool
    candidate_count: int
    eligible_count: int
    recommendations: list[HospitalRecommendation]
    fallback_hospitals: list[HospitalRecommendation]
    exclusion_summary: ExclusionSummary
    travel_estimate_source: Literal["osrm", "fallback_estimate", "mixed", "none"]
    data_limitations: list[str]
    emergency_notice: str = ("If this is life-threatening, call 112 now. GoldenHour does not dispatch ambulances "
                             "or replace emergency services.")

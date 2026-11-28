from datetime import datetime, timezone
from sqlalchemy import (JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text,
                        UniqueConstraint)
from sqlalchemy.orm import Mapped, mapped_column, relationship
from .db import Base


def now():
    return datetime.now(timezone.utc)


class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(primary_key=True)
    email: Mapped[str | None] = mapped_column(String(255), unique=True, nullable=True)
    password_hash: Mapped[str | None] = mapped_column(String(255))
    name: Mapped[str] = mapped_column(String(120), default="Guest")
    role: Mapped[str] = mapped_column(String(20), default="patient")  # patient|guest|hospital_staff|admin
    is_guest: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class RefreshToken(Base):
    __tablename__ = "refresh_tokens"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    token_hash: Mapped[str] = mapped_column(String(64), unique=True)
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True))
    revoked: Mapped[bool] = mapped_column(Boolean, default=False)


class Hospital(Base):
    __tablename__ = "hospitals"
    id: Mapped[int] = mapped_column(primary_key=True)
    name: Mapped[str] = mapped_column(String(255), index=True)
    address: Mapped[str | None] = mapped_column(Text)
    city: Mapped[str | None] = mapped_column(String(120))
    latitude: Mapped[float] = mapped_column(Float, index=True)
    longitude: Mapped[float] = mapped_column(Float, index=True)
    phone: Mapped[str | None] = mapped_column(String(60))
    website: Mapped[str | None] = mapped_column(String(255))
    source: Mapped[str] = mapped_column(String(60), default="manual")  # osm|manual|...
    source_ref: Mapped[str | None] = mapped_column(String(120))  # e.g. node/12345
    # imported_unverified | needs_review | manually_verified
    verification_status: Mapped[str] = mapped_column(String(30), default="imported_unverified")
    collected_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    hospital_type: Mapped[str | None] = mapped_column(String(40))   # inferred from name unless stated by source
    source_url: Mapped[str | None] = mapped_column(String(500))
    data_flags: Mapped[list | None] = mapped_column(JSON)           # quality / provenance flags
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)
    capabilities = relationship("HospitalCapability", cascade="all, delete-orphan", back_populates="hospital")
    resources = relationship("HospitalResource", cascade="all, delete-orphan", back_populates="hospital")
    __table_args__ = (UniqueConstraint("source", "source_ref", name="uq_hospital_source_ref"),)


class ResourceType(Base):
    __tablename__ = "resource_types"
    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(40), unique=True)
    label: Mapped[str] = mapped_column(String(120))
    is_countable: Mapped[bool] = mapped_column(Boolean, default=False)


class HospitalCapability(Base):
    """Static capability. status: present | missing | unknown (unknown is never assumed present)."""
    __tablename__ = "hospital_capabilities"
    id: Mapped[int] = mapped_column(primary_key=True)
    hospital_id: Mapped[int] = mapped_column(ForeignKey("hospitals.id", ondelete="CASCADE"))
    capability_code: Mapped[str] = mapped_column(String(40))
    status: Mapped[str] = mapped_column(String(10), default="unknown")
    evidence: Mapped[str | None] = mapped_column(Text)
    verified: Mapped[bool] = mapped_column(Boolean, default=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)
    hospital = relationship("Hospital", back_populates="capabilities")
    __table_args__ = (UniqueConstraint("hospital_id", "capability_code"),)


class HospitalResource(Base):
    """Dynamic availability. Demo values are always flagged simulated."""
    __tablename__ = "hospital_resources"
    id: Mapped[int] = mapped_column(primary_key=True)
    hospital_id: Mapped[int] = mapped_column(ForeignKey("hospitals.id", ondelete="CASCADE"))
    resource_code: Mapped[str] = mapped_column(String(40))
    available: Mapped[int] = mapped_column(Integer, default=0)
    total: Mapped[int | None] = mapped_column(Integer)
    simulated: Mapped[bool] = mapped_column(Boolean, default=True)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)
    hospital = relationship("Hospital", back_populates="resources")
    __table_args__ = (UniqueConstraint("hospital_id", "resource_code"),)


class ResourceHistory(Base):
    __tablename__ = "resource_history"
    id: Mapped[int] = mapped_column(primary_key=True)
    hospital_id: Mapped[int] = mapped_column(ForeignKey("hospitals.id", ondelete="CASCADE"))
    resource_code: Mapped[str] = mapped_column(String(40))
    available: Mapped[int] = mapped_column(Integer)
    simulated: Mapped[bool] = mapped_column(Boolean, default=True)
    changed_by: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    recorded_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class HospitalStaff(Base):
    __tablename__ = "hospital_staff"
    id: Mapped[int] = mapped_column(primary_key=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"), unique=True)
    hospital_id: Mapped[int] = mapped_column(ForeignKey("hospitals.id"))


class EmergencyCategory(Base):
    __tablename__ = "emergency_categories"
    id: Mapped[int] = mapped_column(primary_key=True)
    code: Mapped[str] = mapped_column(String(40), unique=True)
    label: Mapped[str] = mapped_column(String(120))
    required: Mapped[list] = mapped_column(JSON, default=list)   # prototype rules, NOT medical guidance
    preferred: Mapped[list] = mapped_column(JSON, default=list)


class EmergencyRequest(Base):
    __tablename__ = "emergency_requests"
    id: Mapped[int] = mapped_column(primary_key=True)
    category_code: Mapped[str] = mapped_column(String(40))
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    patient_context: Mapped[dict | None] = mapped_column(JSON)
    latitude: Mapped[float] = mapped_column(Float)
    longitude: Mapped[float] = mapped_column(Float)
    hospital_id: Mapped[int] = mapped_column(ForeignKey("hospitals.id"))
    # pending | accepted | declined | en_route | arrived | completed | cancelled
    status: Mapped[str] = mapped_column(String(20), default="pending")
    is_demo: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)
    responses = relationship("HospitalResponse", cascade="all, delete-orphan")


class HospitalResponse(Base):
    __tablename__ = "hospital_responses"
    id: Mapped[int] = mapped_column(primary_key=True)
    request_id: Mapped[int] = mapped_column(ForeignKey("emergency_requests.id", ondelete="CASCADE"))
    staff_user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    decision: Mapped[str] = mapped_column(String(20))  # accepted | declined | status_update
    note: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Notification(Base):
    __tablename__ = "notifications"
    id: Mapped[int] = mapped_column(primary_key=True)
    request_id: Mapped[int | None] = mapped_column(ForeignKey("emergency_requests.id"))
    kind: Mapped[str] = mapped_column(String(40))
    payload: Mapped[dict | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class AuditLog(Base):
    __tablename__ = "audit_logs"
    id: Mapped[int] = mapped_column(primary_key=True)
    actor_user_id: Mapped[int | None] = mapped_column(Integer)
    action: Mapped[str] = mapped_column(String(60))
    entity: Mapped[str] = mapped_column(String(60))
    entity_id: Mapped[int | None] = mapped_column(Integer)
    detail: Mapped[dict | None] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class RecommendationSnapshot(Base):
    """Stored matching result so a later journey can reference the exact recommendation context."""
    __tablename__ = "recommendation_snapshots"
    id: Mapped[str] = mapped_column(String(36), primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"))
    category_code: Mapped[str] = mapped_column(String(40))
    latitude: Mapped[float] = mapped_column(Float)
    longitude: Mapped[float] = mapped_column(Float)
    algorithm_version: Mapped[str] = mapped_column(String(40))
    payload: Mapped[dict] = mapped_column(JSON)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)


class Journey(Base):
    """One journey per emergency request. Status is the request's status (single source of truth)."""
    __tablename__ = "journeys"
    id: Mapped[int] = mapped_column(primary_key=True)
    request_id: Mapped[int] = mapped_column(ForeignKey("emergency_requests.id"), unique=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id"))
    hospital_id: Mapped[int] = mapped_column(ForeignKey("hospitals.id"))  # current, explicitly chosen destination
    idempotency_key: Mapped[str | None] = mapped_column(String(80))
    algorithm_version: Mapped[str | None] = mapped_column(String(40))
    recommendation_id: Mapped[str | None] = mapped_column(String(36))
    recommendation_context: Mapped[dict | None] = mapped_column(JSON)
    route_snapshot: Mapped[dict | None] = mapped_column(JSON)
    departed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    location_consent: Mapped[bool] = mapped_column(Boolean, default=False)
    location_consent_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    last_latitude: Mapped[float | None] = mapped_column(Float)   # latest point only; no history kept
    last_longitude: Mapped[float | None] = mapped_column(Float)
    last_location_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    destination_history: Mapped[list] = mapped_column(JSON, default=list)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, onupdate=now)
    __table_args__ = (UniqueConstraint("user_id", "idempotency_key", name="uq_journey_idem"),)

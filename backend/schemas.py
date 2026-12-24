"""Pydantic v2 request and response schemas for Gethelp API."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from backend.config import REPORT_CATEGORIES, REPORT_STATUSES, SEVERITY_LEVELS


class ProfileUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    phone: str | None = Field(default=None, max_length=32)
    blood_group: str | None = Field(default=None, max_length=8)
    medical_note: str | None = Field(default=None, max_length=400)
    home_area: str | None = Field(default=None, max_length=120)
    discreet_sos: bool | None = None
    share_gps_in_sos: bool | None = None
    notifications_enabled: bool | None = None
    privacy_hide_exact_home: bool | None = None


class ProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    phone: str
    blood_group: str
    medical_note: str
    home_area: str
    avatar_initials: str
    discreet_sos: bool
    share_gps_in_sos: bool
    notifications_enabled: bool
    privacy_hide_exact_home: bool
    is_demo: bool
    updated_at: datetime


class ContactCreate(BaseModel):
    name: str = Field(..., min_length=1, max_length=80)
    relationship_label: str = Field(default="", max_length=40)
    phone: str = Field(..., min_length=7, max_length=24)
    is_primary: bool = False
    receive_journey_alerts: bool = True


class ContactUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=80)
    relationship_label: str | None = Field(default=None, max_length=40)
    phone: str | None = Field(default=None, min_length=7, max_length=24)
    is_primary: bool | None = None
    receive_journey_alerts: bool | None = None


class ContactOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    name: str
    relationship_label: str
    phone_local: str
    phone_intl: str
    is_primary: bool
    receive_journey_alerts: bool
    is_demo: bool
    created_at: datetime


class ReportUpdateOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    status: str
    note: str
    created_at: datetime


class ReportCreate(BaseModel):
    title: str = Field(..., min_length=3, max_length=120)
    category: str = Field(...)
    description: str = Field(default="", max_length=600)
    location_label: str = Field(default="Karachi", max_length=160)
    lat: float = Field(..., ge=-90, le=90)
    lng: float = Field(..., ge=-180, le=180)
    severity: str = Field(default="medium")
    photo_url: str | None = Field(default=None, max_length=255)

    @field_validator("category")
    @classmethod
    def check_category(cls, v: str) -> str:
        if v not in REPORT_CATEGORIES:
            raise ValueError(f"Unsupported category. Choose one of: {', '.join(REPORT_CATEGORIES)}")
        return v

    @field_validator("severity")
    @classmethod
    def check_severity(cls, v: str) -> str:
        val = v.lower().strip()
        if val not in SEVERITY_LEVELS:
            return "medium"
        return val


class ReportPatch(BaseModel):
    status: str | None = None
    description: str | None = Field(default=None, max_length=600)
    severity: str | None = None
    note: str | None = Field(default=None, max_length=240)

    @field_validator("status")
    @classmethod
    def check_status(cls, v: str | None) -> str | None:
        if v is None:
            return None
        upper = v.upper().strip()
        if upper not in REPORT_STATUSES:
            raise ValueError(f"Invalid status. Allowed: {', '.join(REPORT_STATUSES)}")
        return upper


class ReportAction(BaseModel):
    action: Literal["confirm", "fixed"] = "confirm"
    note: str = Field(default="", max_length=200)


class ReportOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    category: str
    description: str
    location_label: str
    lat: float
    lng: float
    severity: str
    status: str
    photo_url: str | None
    confirmations: int
    fixed_votes: int
    submitted_by_owner: bool
    is_demo: bool
    created_at: datetime
    updated_at: datetime
    updates: list[ReportUpdateOut] = []


class EmergencyCreate(BaseModel):
    emergency_type: str = Field(default="General SOS", max_length=40)
    location_label: str = Field(default="Location not specified", max_length=160)
    lat: float | None = Field(default=None, ge=-90, le=90)
    lng: float | None = Field(default=None, ge=-180, le=180)
    accuracy_m: int | None = Field(default=None, ge=0, le=50000)
    notes: str = Field(default="", max_length=300)


class EmergencyPatch(BaseModel):
    status: Literal["ACTIVE", "SHARED_ATTEMPTED", "RESOLVED", "CANCELLED"]
    communication_note: str | None = Field(default=None, max_length=255)


class EmergencyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_name: str
    emergency_type: str
    location_label: str
    lat: float | None
    lng: float | None
    accuracy_m: int | None
    message_text: str
    status: str
    communication_note: str
    is_demo: bool
    created_at: datetime
    resolved_at: datetime | None


class JourneyCreate(BaseModel):
    destination_label: str = Field(..., min_length=2, max_length=160)
    start_label: str = Field(default="Current location", max_length=160)
    start_lat: float | None = Field(default=None, ge=-90, le=90)
    start_lng: float | None = Field(default=None, ge=-180, le=180)
    dest_lat: float | None = Field(default=None, ge=-90, le=90)
    dest_lng: float | None = Field(default=None, ge=-180, le=180)
    contact_ids: list[str] = Field(default_factory=list, max_length=10)
    checkin_interval_min: int = Field(default=15, ge=1, le=240)
    grace_period_min: int = Field(default=5, ge=1, le=60)
    note: str = Field(default="", max_length=255)


class JourneyPatch(BaseModel):
    status: Literal["ACTIVE", "CHECKIN_DUE", "MISSED", "COMPLETED", "CANCELLED"] | None = None
    current_lat: float | None = Field(default=None, ge=-90, le=90)
    current_lng: float | None = Field(default=None, ge=-180, le=180)
    note: str | None = Field(default=None, max_length=255)


class JourneyOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    share_token: str
    destination_label: str
    start_label: str
    start_lat: float | None
    start_lng: float | None
    current_lat: float | None
    current_lng: float | None
    dest_lat: float | None
    dest_lng: float | None
    contact_ids: list[str] = []
    checkin_interval_min: int
    grace_period_min: int
    status: str
    last_checkin_at: datetime
    next_checkin_at: datetime
    started_at: datetime
    ended_at: datetime | None
    is_demo: bool
    note: str


class PlaceOut(BaseModel):
    id: str
    name: str
    category: str
    address: str
    lat: float
    lng: float
    distance_km: float | None = None
    phone: str | None = None
    phone_verified_note: str = ""
    directions_url: str
    is_demo: bool = False


class AIParseRequest(BaseModel):
    transcript: str = Field(..., min_length=5, max_length=1000)
    location_label: str = Field(default="", max_length=160)


class AISpeechRequest(BaseModel):
    text: str = Field(..., min_length=3, max_length=1000)

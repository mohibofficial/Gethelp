"""Gethelp FastAPI backend — Karachi's Personal Safety & Community Emergency Platform."""

from __future__ import annotations

import uuid
from contextlib import asynccontextmanager
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import Depends, FastAPI, File, HTTPException, Query, Request, UploadFile, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse, Response
from fastapi.staticfiles import StaticFiles
from sqlalchemy.orm import Session, selectinload

from backend.ai_service import is_ai_configured, parse_voice_report, speak_help_message
from backend.config import (
    ALLOWED_UPLOAD_TYPES,
    APP_NAME,
    APP_TAGLINE,
    APP_VERSION,
    CORS_ORIGINS,
    EMERGENCY_DIRECTORY,
    HOSPITAL_DIRECTORY,
    PHARMACY_DIRECTORY,
    FRONTEND_DIR,
    MAX_UPLOAD_BYTES,
    RESEARCH_REFERENCES,
    UPLOAD_DIR,
)
from backend.database import Base, SessionLocal, engine, get_db
from backend.models import (
    EmergencyEvent,
    HazardReport,
    Journey,
    ReportUpdate,
    SafePlace,
    TrustedContact,
    UserProfile,
)
from backend.places_service import nearby_osm_places
from backend.schemas import (
    AIParseRequest,
    AISpeechRequest,
    ContactCreate,
    ContactOut,
    ContactUpdate,
    EmergencyCreate,
    EmergencyOut,
    EmergencyPatch,
    JourneyCreate,
    JourneyOut,
    JourneyPatch,
    PlaceOut,
    ProfileOut,
    ProfileUpdate,
    ReportAction,
    ReportCreate,
    ReportOut,
    ReportPatch,
)
from backend.security import (
    check_rate_limit,
    clean_text,
    haversine_meters,
    new_id,
    new_share_token,
    normalize_phone,
    redact_personal_info,
    validate_image_magic,
)
from backend.seed import LOCAL_PROFILE_ID, seed_database
from backend.weather_service import fetch_karachi_weather

DUPLICATE_RADIUS_M = 50.0


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def _ensure_aware(dt: datetime | None) -> datetime | None:
    if dt is None:
        return None
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt


def _get_or_create_profile(db: Session) -> UserProfile:
    profile = db.get(UserProfile, LOCAL_PROFILE_ID)
    if profile is None:
        seed_database(db, force_reset=False)
        profile = db.get(UserProfile, LOCAL_PROFILE_ID)
    assert profile is not None
    return profile


def _journey_to_out(j: Journey) -> JourneyOut:
    now = utcnow()
    status_val = j.status
    next_due = _ensure_aware(j.next_checkin_at)
    if status_val == "ACTIVE" and next_due is not None:
        grace_end = next_due + timedelta(minutes=j.grace_period_min)
        if now >= grace_end:
            status_val = "MISSED"
        elif now >= next_due:
            status_val = "CHECKIN_DUE"
    return JourneyOut(
        id=j.id,
        share_token=j.share_token,
        destination_label=j.destination_label,
        start_label=j.start_label,
        start_lat=j.start_lat,
        start_lng=j.start_lng,
        current_lat=j.current_lat,
        current_lng=j.current_lng,
        dest_lat=j.dest_lat,
        dest_lng=j.dest_lng,
        contact_ids=[cid for cid in (j.contact_ids_csv or "").split(",") if cid],
        checkin_interval_min=j.checkin_interval_min,
        grace_period_min=j.grace_period_min,
        status=status_val,
        last_checkin_at=_ensure_aware(j.last_checkin_at) or now,
        next_checkin_at=next_due or now,
        started_at=_ensure_aware(j.started_at) or now,
        ended_at=_ensure_aware(j.ended_at),
        is_demo=j.is_demo,
        note=j.note,
    )


def _client_key(request: Request, scope: str) -> str:
    ip = request.client.host if request.client else "unknown"
    return f"{scope}:{ip}"


def _build_initials(name: str) -> str:
    parts = [p for p in name.replace("(Demo)", "").strip().split() if p]
    if not parts:
        return "MH"
    if len(parts) == 1:
        return parts[0][:2].upper()
    return (parts[0][0] + parts[-1][0]).upper()


def _format_sos_message(
    *,
    user_name: str,
    emergency_type: str,
    location_label: str,
    lat: float | None,
    lng: float | None,
    accuracy_m: int | None,
    created_at: datetime,
    notes: str = "",
) -> str:
    ts = created_at.astimezone(timezone(timedelta(hours=5))).strftime("%d %b %Y, %I:%M %p PKT")
    lines = [
        "EMERGENCY ALERT!",
        "",
        "I may need immediate assistance.",
        "",
        f"Name: {user_name or 'Gethelp user'}",
        f"Type: {emergency_type}",
        f"Location: {location_label or 'Karachi (not specified)'}",
    ]
    if lat is not None and lng is not None:
        lines.append(f"Coordinates: {lat:.6f}, {lng:.6f}")
        lines.append(f"Map: https://www.google.com/maps?q={lat:.6f},{lng:.6f}")
        if accuracy_m is not None:
            lines.append(f"GPS accuracy: +/-{accuracy_m} m")
    else:
        lines.append("Map: GPS unavailable — manual location provided above")
    lines.append(f"Time: {ts}")
    if notes.strip():
        lines.append(f"Note: {notes.strip()}")
    lines.extend(["", "Please contact me immediately."])
    return "\n".join(lines)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        seed_database(db, force_reset=False)
    finally:
        db.close()
    yield


app = FastAPI(
    title=f"{APP_NAME} API",
    description=APP_TAGLINE,
    version=APP_VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    allow_headers=["Content-Type", "Authorization"],
)


# Security headers middleware
@app.middleware("http")
async def add_security_headers(request: Request, call_next):  # type: ignore[no-untyped-def]
    response = await call_next(request)
    response.headers["X-Content-Type-Options"] = "nosniff"
    response.headers["X-Frame-Options"] = "DENY"
    response.headers["Referrer-Policy"] = "strict-origin-when-cross-origin"
    return response


# ---------- Health & Metadata ----------

@app.get("/api/health")
def health_check(db: Session = Depends(get_db)) -> dict[str, Any]:
    reports_count = db.query(HazardReport).count()
    return {
        "status": "ok",
        "app": APP_NAME,
        "tagline": APP_TAGLINE,
        "version": APP_VERSION,
        "ai_configured": is_ai_configured(),
        "database": "connected",
        "reports_count": reports_count,
    }


@app.get("/api/directory")
def get_emergency_directory() -> dict[str, Any]:
    return {
        "numbers": EMERGENCY_DIRECTORY,
        "hospitals": HOSPITAL_DIRECTORY,
        "pharmacies": PHARMACY_DIRECTORY,
        "research_references": RESEARCH_REFERENCES,
        "notice": "In life-threatening situations, call the appropriate local emergency service directly. Mobile network availability may vary.",
    }


@app.get("/api/alerts/weather")
def get_weather_alerts(
    lat: float | None = Query(default=None, ge=-90, le=90),
    lng: float | None = Query(default=None, ge=-180, le=180),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    weather = fetch_karachi_weather(lat=lat, lng=lng)
    rain_reports = (
        db.query(HazardReport)
        .filter(
            HazardReport.category.in_(["flooded_road", "exposed_wire", "open_manhole"]),
            HazardReport.status != "REJECTED",
            HazardReport.is_demo.is_(False),
        )
        .order_by(HazardReport.created_at.desc())
        .limit(12)
        .all()
    )
    return {
        "weather": weather,
        "related_reports": [ReportOut.model_validate(r) for r in rain_reports],
        "disclaimer": (
            "Community-reported hazards only. Gethelp cannot predict electrocution "
            "or guarantee that any street is safe during rain."
        ),
    }


# ---------- Profile & Privacy ----------

@app.get("/api/profile", response_model=ProfileOut)
def get_profile(db: Session = Depends(get_db)) -> UserProfile:
    return _get_or_create_profile(db)


@app.patch("/api/profile", response_model=ProfileOut)
def update_profile(
    payload: ProfileUpdate,
    request: Request,
    db: Session = Depends(get_db),
) -> UserProfile:
    check_rate_limit(_client_key(request, "profile"), limit=20, window_seconds=60)
    profile = _get_or_create_profile(db)
    if payload.name is not None:
        cleaned_name = clean_text(payload.name, 80)
        if not cleaned_name:
            raise HTTPException(status_code=400, detail="Name cannot be empty.")
        profile.name = cleaned_name
        profile.avatar_initials = _build_initials(cleaned_name)
    if payload.phone is not None:
        if payload.phone.strip():
            try:
                local, _ = normalize_phone(payload.phone)
                profile.phone = local
            except ValueError as exc:
                raise HTTPException(status_code=400, detail=str(exc)) from exc
        else:
            profile.phone = ""
    if payload.blood_group is not None:
        profile.blood_group = clean_text(payload.blood_group, 8)
    if payload.medical_note is not None:
        profile.medical_note = clean_text(payload.medical_note, 400)
    if payload.home_area is not None:
        profile.home_area = clean_text(payload.home_area, 120)
    if payload.discreet_sos is not None:
        profile.discreet_sos = payload.discreet_sos
    if payload.share_gps_in_sos is not None:
        profile.share_gps_in_sos = payload.share_gps_in_sos
    if payload.notifications_enabled is not None:
        profile.notifications_enabled = payload.notifications_enabled
    if payload.privacy_hide_exact_home is not None:
        profile.privacy_hide_exact_home = payload.privacy_hide_exact_home
    profile.is_demo = False
    db.commit()
    db.refresh(profile)
    return profile


@app.delete("/api/profile/data")
def delete_user_submitted_data(request: Request, db: Session = Depends(get_db)) -> dict[str, Any]:
    """Delete user-submitted reports, SOS logs, journeys, and contacts."""
    check_rate_limit(_client_key(request, "delete_data"), limit=5, window_seconds=60)
    del_reports = db.query(HazardReport).filter(HazardReport.submitted_by_owner.is_(True)).delete(synchronize_session=False)
    del_sos = db.query(EmergencyEvent).delete(synchronize_session=False)
    del_journeys = db.query(Journey).filter(Journey.is_demo.is_(False)).delete(synchronize_session=False)
    del_contacts = db.query(TrustedContact).filter(TrustedContact.is_demo.is_(False)).delete(synchronize_session=False)
    db.commit()
    return {
        "ok": True,
        "deleted": {
            "reports": del_reports,
            "emergency_events": del_sos,
            "journeys": del_journeys,
            "contacts": del_contacts,
        },
    }


# ---------- Trusted Contacts ----------

@app.get("/api/contacts", response_model=list[ContactOut])
def list_contacts(db: Session = Depends(get_db)) -> list[TrustedContact]:
    profile = _get_or_create_profile(db)
    return (
        db.query(TrustedContact)
        .filter(TrustedContact.owner_id == profile.id, TrustedContact.is_demo.is_(False))
        .order_by(TrustedContact.is_primary.desc(), TrustedContact.created_at.asc())
        .all()
    )


@app.post("/api/contacts", response_model=ContactOut, status_code=status.HTTP_201_CREATED)
def create_contact(
    payload: ContactCreate,
    request: Request,
    db: Session = Depends(get_db),
) -> TrustedContact:
    check_rate_limit(_client_key(request, "contacts"), limit=20, window_seconds=60)
    profile = _get_or_create_profile(db)
    existing_count = db.query(TrustedContact).filter(TrustedContact.owner_id == profile.id).count()
    if existing_count >= 10:
        raise HTTPException(status_code=400, detail="Maximum 10 trusted contacts allowed.")

    name = clean_text(payload.name, 80)
    if not name:
        raise HTTPException(status_code=400, detail="Contact name is required.")

    try:
        phone_local, phone_intl = normalize_phone(payload.phone)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc

    dup = (
        db.query(TrustedContact)
        .filter(TrustedContact.owner_id == profile.id, TrustedContact.phone_intl == phone_intl)
        .first()
    )
    if dup:
        raise HTTPException(status_code=409, detail="This phone number is already in your trusted contacts.")

    make_primary = payload.is_primary or existing_count == 0
    if make_primary:
        db.query(TrustedContact).filter(TrustedContact.owner_id == profile.id).update({"is_primary": False})

    contact = TrustedContact(
        id=new_id("cnt"),
        owner_id=profile.id,
        name=name,
        relationship_label=clean_text(payload.relationship_label, 40),
        phone_local=phone_local,
        phone_intl=phone_intl,
        is_primary=make_primary,
        receive_journey_alerts=payload.receive_journey_alerts,
        is_demo=False,
    )
    db.add(contact)
    db.commit()
    db.refresh(contact)
    return contact


@app.patch("/api/contacts/{contact_id}", response_model=ContactOut)
def update_contact(
    contact_id: str,
    payload: ContactUpdate,
    request: Request,
    db: Session = Depends(get_db),
) -> TrustedContact:
    check_rate_limit(_client_key(request, "contacts"), limit=20, window_seconds=60)
    contact = db.get(TrustedContact, contact_id)
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found.")

    if payload.name is not None:
        cleaned = clean_text(payload.name, 80)
        if not cleaned:
            raise HTTPException(status_code=400, detail="Contact name cannot be empty.")
        contact.name = cleaned
    if payload.relationship_label is not None:
        contact.relationship_label = clean_text(payload.relationship_label, 40)
    if payload.phone is not None:
        try:
            phone_local, phone_intl = normalize_phone(payload.phone)
        except ValueError as exc:
            raise HTTPException(status_code=400, detail=str(exc)) from exc
        dup = (
            db.query(TrustedContact)
            .filter(
                TrustedContact.owner_id == contact.owner_id,
                TrustedContact.phone_intl == phone_intl,
                TrustedContact.id != contact.id,
            )
            .first()
        )
        if dup:
            raise HTTPException(status_code=409, detail="Another contact already uses this number.")
        contact.phone_local = phone_local
        contact.phone_intl = phone_intl
    if payload.is_primary is True:
        db.query(TrustedContact).filter(TrustedContact.owner_id == contact.owner_id).update({"is_primary": False})
        contact.is_primary = True
    elif payload.is_primary is False:
        contact.is_primary = False
    if payload.receive_journey_alerts is not None:
        contact.receive_journey_alerts = payload.receive_journey_alerts
    contact.is_demo = False
    db.commit()
    db.refresh(contact)
    return contact


@app.delete("/api/contacts/{contact_id}")
def delete_contact(contact_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    contact = db.get(TrustedContact, contact_id)
    if not contact:
        raise HTTPException(status_code=404, detail="Contact not found.")
    owner_id = contact.owner_id
    was_primary = contact.is_primary
    db.delete(contact)
    db.commit()

    if was_primary:
        replacement = (
            db.query(TrustedContact)
            .filter(TrustedContact.owner_id == owner_id)
            .order_by(TrustedContact.created_at.asc())
            .first()
        )
        if replacement:
            replacement.is_primary = True
            db.commit()

    return {"ok": True}


# ---------- Photo Uploads ----------

@app.post("/api/uploads")
async def upload_hazard_photo(
    request: Request,
    file: UploadFile = File(...),
) -> dict[str, str]:
    check_rate_limit(_client_key(request, "uploads"), limit=15, window_seconds=60)
    content_type = (file.content_type or "").lower()
    if content_type not in ALLOWED_UPLOAD_TYPES:
        raise HTTPException(status_code=400, detail="Only JPG, PNG, and WEBP images are allowed.")

    data = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=400, detail="Image exceeds the 4 MB size limit.")
    if not validate_image_magic(data, content_type):
        raise HTTPException(status_code=400, detail="File contents do not match a valid image.")

    ext = ALLOWED_UPLOAD_TYPES[content_type]
    filename = f"{uuid.uuid4().hex}{ext}"
    dest = UPLOAD_DIR / filename
    dest.write_bytes(data)
    return {"photo_url": f"/uploads/{filename}"}


# ---------- Community Hazard Reports ----------

@app.get("/api/reports", response_model=list[ReportOut])
def list_reports(
    category: str | None = Query(default=None),
    status_filter: str | None = Query(default=None, alias="status"),
    filter_group: str | None = Query(default=None, alias="group"),
    mine: bool = Query(default=False),
    db: Session = Depends(get_db),
) -> list[HazardReport]:
    query = db.query(HazardReport).options(selectinload(HazardReport.updates)).filter(HazardReport.is_demo.is_(False))
    if mine:
        query = query.filter(HazardReport.submitted_by_owner.is_(True))
    if category and category != "all":
        query = query.filter(HazardReport.category == category)
    if status_filter and status_filter != "all":
        query = query.filter(HazardReport.status == status_filter.upper())
    if filter_group:
        fg = filter_group.lower()
        if fg == "serious":
            query = query.filter(HazardReport.severity == "high", HazardReport.status != "RESOLVED")
        elif fg == "road":
            query = query.filter(
                HazardReport.category.in_(["open_manhole", "damaged_road", "accident"]),
                HazardReport.status != "RESOLVED",
            )
        elif fg == "flooding":
            query = query.filter(
                HazardReport.category.in_(["flooded_road", "exposed_wire"]),
                HazardReport.status != "RESOLVED",
            )
        elif fg == "lighting":
            query = query.filter(
                HazardReport.category == "broken_streetlight",
                HazardReport.status != "RESOLVED",
            )
        elif fg == "personal":
            query = query.filter(
                HazardReport.category == "harassment_safety",
                HazardReport.status != "RESOLVED",
            )
        elif fg == "resolved":
            query = query.filter(HazardReport.status == "RESOLVED")
    return query.order_by(HazardReport.created_at.desc()).all()


@app.get("/api/reports/{report_id}", response_model=ReportOut)
def get_report(report_id: str, db: Session = Depends(get_db)) -> HazardReport:
    report = (
        db.query(HazardReport)
        .options(selectinload(HazardReport.updates))
        .filter(HazardReport.id == report_id)
        .first()
    )
    if not report:
        raise HTTPException(status_code=404, detail="Report not found.")
    return report


@app.post("/api/reports", response_model=ReportOut, status_code=status.HTTP_201_CREATED)
def create_report(
    payload: ReportCreate,
    request: Request,
    db: Session = Depends(get_db),
) -> Any:
    check_rate_limit(_client_key(request, "reports"), limit=15, window_seconds=60)
    raw_title = clean_text(payload.title, 120)
    raw_desc = clean_text(payload.description, 600)
    raw_loc = clean_text(payload.location_label, 160) or "Karachi"

    title, redacted_t = redact_personal_info(raw_title)
    description, redacted_d = redact_personal_info(raw_desc)
    location_label, _ = redact_personal_info(raw_loc)

    if len(title) < 3:
        raise HTTPException(status_code=400, detail="Please enter a short descriptive title.")

    # Duplicate guard: same category within 50 m in last 24 hours
    cutoff = utcnow() - timedelta(hours=24)
    recent_same = (
        db.query(HazardReport)
        .filter(
            HazardReport.category == payload.category,
            HazardReport.status.notin_(["RESOLVED", "REJECTED"]),
            HazardReport.created_at >= cutoff,
        )
        .all()
    )
    for existing in recent_same:
        dist = haversine_meters(payload.lat, payload.lng, existing.lat, existing.lng)
        if dist <= DUPLICATE_RADIUS_M:
            existing.confirmations += 1
            existing.updated_at = utcnow()
            db.add(
                ReportUpdate(
                    id=new_id("upd"),
                    report_id=existing.id,
                    status=existing.status,
                    note=f"Nearby duplicate detected ({int(dist)} m away) — merged as confirmation.",
                )
            )
            db.commit()
            db.refresh(existing)
            return JSONResponse(
                status_code=status.HTTP_200_OK,
                content=ReportOut.model_validate(existing).model_dump(mode="json")
                | {"merged_duplicate": True, "distance_m": int(dist)},
            )

    safe_photo = None
    if payload.photo_url and payload.photo_url.startswith("/uploads/"):
        safe_photo = payload.photo_url

    report = HazardReport(
        id=new_id("rep"),
        title=title,
        category=payload.category,
        description=description,
        location_label=location_label,
        lat=payload.lat,
        lng=payload.lng,
        severity=payload.severity,
        status="PENDING",
        photo_url=safe_photo,
        confirmations=1,
        fixed_votes=0,
        submitted_by_owner=True,
        is_demo=False,
    )
    db.add(report)
    initial_note = "Report submitted for community review."
    if redacted_t or redacted_d:
        initial_note += " Personal phone/email automatically redacted for privacy."
    db.add(
        ReportUpdate(
            id=new_id("upd"),
            report_id=report.id,
            status="PENDING",
            note=initial_note,
        )
    )
    db.commit()
    db.refresh(report)
    return report


@app.patch("/api/reports/{report_id}", response_model=ReportOut)
def patch_report(
    report_id: str,
    payload: ReportPatch,
    request: Request,
    db: Session = Depends(get_db),
) -> HazardReport:
    check_rate_limit(_client_key(request, "reports_patch"), limit=20, window_seconds=60)
    report = (
        db.query(HazardReport)
        .options(selectinload(HazardReport.updates))
        .filter(HazardReport.id == report_id)
        .first()
    )
    if not report:
        raise HTTPException(status_code=404, detail="Report not found.")

    if payload.description is not None:
        desc, _ = redact_personal_info(clean_text(payload.description, 600))
        report.description = desc
    if payload.severity is not None and payload.severity.lower() in {"low", "medium", "high"}:
        report.severity = payload.severity.lower()
    if payload.status is not None and payload.status != report.status:
        report.status = payload.status
        note_text = clean_text(payload.note or f"Status updated to {payload.status}.", 240)
        db.add(
            ReportUpdate(
                id=new_id("upd"),
                report_id=report.id,
                status=payload.status,
                note=note_text,
            )
        )
    report.updated_at = utcnow()
    db.commit()
    db.refresh(report)
    return report


@app.post("/api/reports/{report_id}/confirm", response_model=ReportOut)
def confirm_or_mark_fixed(
    report_id: str,
    request: Request,
    payload: ReportAction | None = None,
    db: Session = Depends(get_db),
) -> HazardReport:
    check_rate_limit(_client_key(request, "report_action"), limit=30, window_seconds=60)
    report = (
        db.query(HazardReport)
        .options(selectinload(HazardReport.updates))
        .filter(HazardReport.id == report_id)
        .first()
    )
    if not report:
        raise HTTPException(status_code=404, detail="Report not found.")

    action = payload.action if payload else "confirm"
    extra_note = clean_text(payload.note, 200) if payload and payload.note else ""

    if action == "fixed":
        report.fixed_votes += 1
        note = extra_note or "A community member reported this hazard appears fixed."
        if report.status != "RESOLVED" and report.fixed_votes >= 2:
            report.status = "RESOLVED"
            note = extra_note or "Marked RESOLVED after multiple fixed reports."
        elif report.status == "PENDING":
            report.status = "UNDER REVIEW"
    else:
        report.confirmations += 1
        note = extra_note or "A community member confirmed this hazard still exists."
        if report.status == "PENDING" and report.confirmations >= 3:
            report.status = "UNDER REVIEW"

    report.updated_at = utcnow()
    db.add(
        ReportUpdate(
            id=new_id("upd"),
            report_id=report.id,
            status=report.status,
            note=note,
        )
    )
    db.commit()
    db.refresh(report)
    return report


@app.delete("/api/reports/{report_id}")
def delete_report(report_id: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    report = db.get(HazardReport, report_id)
    if not report:
        raise HTTPException(status_code=404, detail="Report not found.")
    db.delete(report)
    db.commit()
    return {"ok": True}


# ---------- Emergency SOS ----------

@app.get("/api/emergency", response_model=list[EmergencyOut])
def list_emergency_events(db: Session = Depends(get_db)) -> list[EmergencyEvent]:
    profile = _get_or_create_profile(db)
    return (
        db.query(EmergencyEvent)
        .filter(EmergencyEvent.owner_id == profile.id, EmergencyEvent.is_demo.is_(False))
        .order_by(EmergencyEvent.created_at.desc())
        .limit(30)
        .all()
    )


@app.post("/api/emergency", response_model=EmergencyOut, status_code=status.HTTP_201_CREATED)
def create_emergency(
    payload: EmergencyCreate,
    request: Request,
    db: Session = Depends(get_db),
) -> EmergencyEvent:
    check_rate_limit(_client_key(request, "sos"), limit=20, window_seconds=60)
    profile = _get_or_create_profile(db)
    created = utcnow()
    loc_label = clean_text(payload.location_label, 160) or profile.home_area or "Karachi"
    em_type = clean_text(payload.emergency_type, 40) or "General SOS"
    notes = clean_text(payload.notes, 300)
    # Enforce the saved privacy preference server-side as well as in the UI.
    share_gps = profile.share_gps_in_sos
    lat = payload.lat if share_gps else None
    lng = payload.lng if share_gps else None
    accuracy_m = payload.accuracy_m if share_gps else None

    message = _format_sos_message(
            user_name=profile.name or "Gethelp user",
        emergency_type=em_type,
        location_label=loc_label,
        lat=lat,
        lng=lng,
        accuracy_m=accuracy_m,
        created_at=created,
        notes=notes,
    )

    event = EmergencyEvent(
        id=new_id("sos"),
        owner_id=profile.id,
        user_name=profile.name,
        emergency_type=em_type,
        location_label=loc_label,
        lat=lat,
        lng=lng,
        accuracy_m=accuracy_m,
        message_text=message,
        status="ACTIVE",
        communication_note=(
        "Message prepared locally. Gethelp has NOT automatically alerted police, "
            "ambulances, or contacts — use Call, WhatsApp, or SMS below."
        ),
        is_demo=False,
        created_at=created,
    )
    db.add(event)
    db.commit()
    db.refresh(event)
    return event


@app.get("/api/emergency/{event_id}", response_model=EmergencyOut)
def get_emergency(event_id: str, db: Session = Depends(get_db)) -> EmergencyEvent:
    event = db.get(EmergencyEvent, event_id)
    if not event:
        raise HTTPException(status_code=404, detail="Emergency event not found.")
    return event


@app.patch("/api/emergency/{event_id}", response_model=EmergencyOut)
def update_emergency(
    event_id: str,
    payload: EmergencyPatch,
    db: Session = Depends(get_db),
) -> EmergencyEvent:
    event = db.get(EmergencyEvent, event_id)
    if not event:
        raise HTTPException(status_code=404, detail="Emergency event not found.")
    event.status = payload.status
    if payload.communication_note is not None:
        event.communication_note = clean_text(payload.communication_note, 255)
    if payload.status in {"RESOLVED", "CANCELLED"}:
        event.resolved_at = utcnow()
    db.commit()
    db.refresh(event)
    return event


# ---------- Safe Journeys ----------

@app.get("/api/journeys", response_model=list[JourneyOut])
def list_journeys(db: Session = Depends(get_db)) -> list[JourneyOut]:
    profile = _get_or_create_profile(db)
    rows = (
        db.query(Journey)
        .filter(Journey.owner_id == profile.id, Journey.is_demo.is_(False))
        .order_by(Journey.started_at.desc())
        .limit(30)
        .all()
    )
    return [_journey_to_out(j) for j in rows]


@app.post("/api/journeys", response_model=JourneyOut, status_code=status.HTTP_201_CREATED)
def create_journey(
    payload: JourneyCreate,
    request: Request,
    db: Session = Depends(get_db),
) -> JourneyOut:
    check_rate_limit(_client_key(request, "journeys"), limit=15, window_seconds=60)
    profile = _get_or_create_profile(db)
    now = utcnow()

    valid_contacts = []
    if payload.contact_ids:
        found = (
            db.query(TrustedContact.id)
            .filter(TrustedContact.owner_id == profile.id, TrustedContact.id.in_(payload.contact_ids))
            .all()
        )
        valid_contacts = [row[0] for row in found]

    journey = Journey(
        id=new_id("jrn"),
        owner_id=profile.id,
        share_token=new_share_token(),
        destination_label=clean_text(payload.destination_label, 160),
        start_label=clean_text(payload.start_label, 160) or "Current location",
        start_lat=payload.start_lat,
        start_lng=payload.start_lng,
        current_lat=payload.start_lat,
        current_lng=payload.start_lng,
        dest_lat=payload.dest_lat,
        dest_lng=payload.dest_lng,
        contact_ids_csv=",".join(valid_contacts),
        checkin_interval_min=payload.checkin_interval_min,
        grace_period_min=payload.grace_period_min,
        status="ACTIVE",
        last_checkin_at=now,
        next_checkin_at=now + timedelta(minutes=payload.checkin_interval_min),
        started_at=now,
        is_demo=False,
        note=clean_text(payload.note, 255),
    )
    db.add(journey)
    db.commit()
    db.refresh(journey)
    return _journey_to_out(journey)


@app.get("/api/journeys/share/{share_token}")
def get_shared_journey(share_token: str, db: Session = Depends(get_db)) -> dict[str, Any]:
    """Recipient-only read view gated by random share token. Never exposes contact phone numbers."""
    j = db.query(Journey).filter(Journey.share_token == share_token).first()
    if not j:
        raise HTTPException(status_code=404, detail="Shared journey link not found.")
    out = _journey_to_out(j)
    return {
        "destination_label": out.destination_label,
        "start_label": out.start_label,
        "current_lat": out.current_lat if out.status in {"ACTIVE", "CHECKIN_DUE", "MISSED"} else None,
        "current_lng": out.current_lng if out.status in {"ACTIVE", "CHECKIN_DUE", "MISSED"} else None,
        "status": out.status,
        "last_checkin_at": out.last_checkin_at,
        "next_checkin_at": out.next_checkin_at,
        "is_demo": out.is_demo,
        "notice": (
            "A missed check-in does NOT confirm an emergency."
            if out.status in {"CHECKIN_DUE", "MISSED"}
            else "Live coordinates are hidden automatically once the journey ends."
        ),
    }


@app.get("/api/journeys/{journey_id}", response_model=JourneyOut)
def get_journey(journey_id: str, db: Session = Depends(get_db)) -> JourneyOut:
    j = db.get(Journey, journey_id)
    if not j:
        raise HTTPException(status_code=404, detail="Journey not found.")
    return _journey_to_out(j)


@app.patch("/api/journeys/{journey_id}", response_model=JourneyOut)
def update_journey(
    journey_id: str,
    payload: JourneyPatch,
    db: Session = Depends(get_db),
) -> JourneyOut:
    j = db.get(Journey, journey_id)
    if not j:
        raise HTTPException(status_code=404, detail="Journey not found.")
    if payload.current_lat is not None and payload.current_lng is not None and j.status in {"ACTIVE", "CHECKIN_DUE", "MISSED"}:
        j.current_lat = payload.current_lat
        j.current_lng = payload.current_lng
    if payload.note is not None:
        j.note = clean_text(payload.note, 255)
    if payload.status is not None:
        j.status = payload.status
        if payload.status in {"COMPLETED", "CANCELLED"}:
            j.ended_at = utcnow()
    db.commit()
    db.refresh(j)
    return _journey_to_out(j)


@app.post("/api/journeys/{journey_id}/checkin", response_model=JourneyOut)
def journey_checkin(
    journey_id: str,
    payload: JourneyPatch | None = None,
    db: Session = Depends(get_db),
) -> JourneyOut:
    j = db.get(Journey, journey_id)
    if not j:
        raise HTTPException(status_code=404, detail="Journey not found.")
    now = utcnow()
    j.status = "ACTIVE"
    j.last_checkin_at = now
    j.next_checkin_at = now + timedelta(minutes=j.checkin_interval_min)
    if payload and payload.current_lat is not None and payload.current_lng is not None:
        j.current_lat = payload.current_lat
        j.current_lng = payload.current_lng
    db.commit()
    db.refresh(j)
    return _journey_to_out(j)


# ---------- Nearby Help ----------

@app.get("/api/places/nearby", response_model=list[PlaceOut])
def get_nearby_places(
    category: str | None = Query(default=None),
    lat: float | None = Query(default=None, ge=-90, le=90),
    lng: float | None = Query(default=None, ge=-180, le=180),
    db: Session = Depends(get_db),
) -> list[PlaceOut]:
    query = db.query(SafePlace).filter(SafePlace.is_demo.is_(False))
    if category and category != "all":
        query = query.filter(SafePlace.category == category)
    places = query.all()

    results: list[PlaceOut] = []
    for p in places:
        dist_km = None
        if lat is not None and lng is not None:
            dist_km = round(haversine_meters(lat, lng, p.lat, p.lng) / 1000.0, 2)
        results.append(
            PlaceOut(
                id=p.id,
                name=p.name,
                category=p.category,
                address=p.address,
                lat=p.lat,
                lng=p.lng,
                distance_km=dist_km,
                phone=p.phone,
                phone_verified_note=p.phone_verified_note,
                directions_url=f"https://www.google.com/maps/dir/?api=1&destination={p.lat:.6f},{p.lng:.6f}",
                is_demo=False,
            )
        )
    search_lat = lat if lat is not None and lng is not None else 24.8607
    search_lng = lng if lat is not None and lng is not None else 67.0011
    try:
        live_places = nearby_osm_places(search_lat, search_lng)
    except Exception:
        live_places = []
    for place in live_places:
        if category and category != "all" and place["category"] != category:
            continue
        results.append(
            PlaceOut(
                **place,
                directions_url=f"https://www.google.com/maps/dir/?api=1&destination={place['lat']:.6f},{place['lng']:.6f}",
            )
        )
    if lat is not None and lng is not None:
        results.sort(key=lambda item: item.distance_km if item.distance_km is not None else 9999.0)
    return results


# ---------- AI Voice-to-Report ----------

@app.post("/api/ai/parse-report")
def ai_parse_report(payload: AIParseRequest, request: Request) -> dict[str, Any]:
    check_rate_limit(_client_key(request, "ai_parse"), limit=12, window_seconds=60)
    return parse_voice_report(payload.transcript, payload.location_label)


@app.post("/api/ai/speak-help-message")
def ai_speak_help_message(payload: AISpeechRequest, request: Request) -> Response:
    check_rate_limit(_client_key(request, "ai_speech"), limit=5, window_seconds=60)
    try:
        audio = speak_help_message(payload.text)
    except ValueError as exc:
        raise HTTPException(status_code=400, detail=str(exc)) from exc
    except Exception as exc:
        raise HTTPException(status_code=503, detail=f"Speech generation is unavailable ({type(exc).__name__}).") from exc
    return Response(content=audio, media_type="audio/wav", headers={"Cache-Control": "no-store"})


# ---------- Static Frontend & Uploads ----------

app.mount("/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")
if (FRONTEND_DIR / "css").exists():
    app.mount("/css", StaticFiles(directory=str(FRONTEND_DIR / "css")), name="css")
if (FRONTEND_DIR / "js").exists():
    app.mount("/js", StaticFiles(directory=str(FRONTEND_DIR / "js")), name="js")


@app.get("/")
def serve_index() -> FileResponse:
    index_path = FRONTEND_DIR / "index.html"
    if not index_path.exists():
        raise HTTPException(status_code=404, detail="Frontend not built yet.")
    return FileResponse(index_path)


@app.get("/{full_path:path}")
def serve_spa_fallback(full_path: str) -> FileResponse:
    if full_path.startswith("api/") or full_path.startswith("v1/") or full_path == "health":
        raise HTTPException(status_code=404, detail="Endpoint not found.")
    candidate = (FRONTEND_DIR / full_path).resolve()
    if FRONTEND_DIR.resolve() in candidate.parents and candidate.is_file():
        return FileResponse(candidate)
    index_path = FRONTEND_DIR / "index.html"
    return FileResponse(index_path)

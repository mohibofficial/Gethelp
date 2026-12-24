"""Initialize the local, sign-in-free profile without sample records."""

from __future__ import annotations

from sqlalchemy.orm import Session

from backend.models import (
    EmergencyEvent,
    HazardReport,
    Journey,
    ReportUpdate,
    SafePlace,
    TrustedContact,
    UserProfile,
)

LOCAL_PROFILE_ID = "demo_user_karachi"


def seed_database(db: Session, force_reset: bool = False) -> None:
    """Ensure a local profile exists and remove legacy sample records.

    Existing user-created records are retained. This also cleans old installs
    that were previously populated with fictional contacts and hazard reports.
    """
    del force_reset  # Kept for callers from older versions; never erase user data.

    sample_report_ids = [
        row[0]
        for row in db.query(HazardReport.id).filter(HazardReport.is_demo.is_(True)).all()
    ]
    if sample_report_ids:
        db.query(ReportUpdate).filter(ReportUpdate.report_id.in_(sample_report_ids)).delete(
            synchronize_session=False
        )
        db.query(HazardReport).filter(HazardReport.id.in_(sample_report_ids)).delete(
            synchronize_session=False
        )

    db.query(EmergencyEvent).filter(EmergencyEvent.is_demo.is_(True)).delete(synchronize_session=False)
    db.query(Journey).filter(Journey.is_demo.is_(True)).delete(synchronize_session=False)
    db.query(TrustedContact).filter(TrustedContact.is_demo.is_(True)).delete(synchronize_session=False)
    db.query(SafePlace).filter(SafePlace.is_demo.is_(True)).delete(synchronize_session=False)

    profile = db.get(UserProfile, LOCAL_PROFILE_ID)
    if profile is None:
        profile = UserProfile(
            id=LOCAL_PROFILE_ID,
            name="",
            phone="",
            blood_group="",
            medical_note="",
            home_area="",
            avatar_initials="MH",
            discreet_sos=True,
            share_gps_in_sos=True,
            notifications_enabled=True,
            privacy_hide_exact_home=True,
            is_demo=False,
        )
        db.add(profile)
    elif profile.is_demo:
        profile.name = ""
        profile.phone = ""
        profile.blood_group = ""
        profile.medical_note = ""
        profile.home_area = ""
        profile.avatar_initials = "MH"
        profile.is_demo = False

    db.commit()

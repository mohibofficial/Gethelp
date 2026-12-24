"""Environment configuration and Karachi emergency directory defaults."""

from __future__ import annotations

import os
from pathlib import Path
from typing import Any

from dotenv import load_dotenv

BASE_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BASE_DIR / ".env")

APP_NAME = "Gethelp"
APP_TAGLINE = "Your City. Your Safety. One Place."
APP_VERSION = "1.0.0"

DATA_DIR = BASE_DIR / "data"
DATA_DIR.mkdir(parents=True, exist_ok=True)

UPLOAD_DIR = BASE_DIR / "uploads"
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)

FRONTEND_DIR = BASE_DIR / "frontend"

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    f"sqlite:///{(DATA_DIR / 'mahfooz.db').as_posix()}",
)

GEMINI_API_KEY = os.getenv("GEMINI_API_KEY", "").strip()
GEMINI_MODEL = os.getenv("GEMINI_MODEL", "gemini-2.5-flash").strip()
WEATHER_API_ENABLED = os.getenv("WEATHER_API_ENABLED", "true").strip().lower() in {
    "1",
    "true",
    "yes",
    "on",
}
WEATHERAPI_KEY = os.getenv("WEATHERAPI_KEY", "").strip()
CORS_ORIGINS = [
    origin.strip()
    for origin in os.getenv(
        "CORS_ORIGINS",
        "http://127.0.0.1:8000,http://localhost:8000",
    ).split(",")
    if origin.strip()
]

MAX_UPLOAD_BYTES = 4 * 1024 * 1024  # 4 MB
ALLOWED_UPLOAD_TYPES = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}

KARACHI_CENTER = {"lat": 24.8607, "lng": 67.0011}

REPORT_CATEGORIES = (
    "open_manhole",
    "broken_streetlight",
    "exposed_wire",
    "flooded_road",
    "damaged_road",
    "accident",
    "harassment_safety",
    "other",
)

REPORT_STATUSES = (
    "PENDING",
    "UNDER REVIEW",
    "VERIFIED",
    "RESOLVED",
    "REJECTED",
)

SEVERITY_LEVELS = ("low", "medium", "high")

# Configurable Karachi emergency directory (subject to verification before production).
EMERGENCY_DIRECTORY: list[dict[str, Any]] = [
    {
        "id": "police",
        "name": "Police",
        "number": "15",
        "category": "Law Enforcement",
        "description": "Immediate police assistance for crime, theft, harassment, or active danger.",
        "verification_note": "Listed by the Commissioner Office Karachi.",
        "priority": True,
    },
    {
        "id": "rescue_1122",
        "name": "Rescue 1122",
        "number": "1122",
        "category": "Medical & Rescue",
        "description": "Provincial emergency ambulance, rescue, and trauma response.",
        "verification_note": "Listed by the Commissioner Office Karachi and Government of Sindh.",
        "priority": True,
    },
    {
        "id": "edhi",
        "name": "Edhi Ambulance",
        "number": "115",
        "category": "Ambulance",
        "description": "24/7 ambulance and humanitarian emergency service across Karachi.",
        "verification_note": "Listed by the Commissioner Office Karachi.",
        "priority": True,
    },
    {
        "id": "chhipa",
        "name": "Chhipa Ambulance",
        "number": "1020",
        "category": "Ambulance",
        "description": "Ambulance dispatch and roadside accident response.",
        "verification_note": "Chhipa official ambulance helpline.",
        "priority": False,
    },
    {
        "id": "fire_brigade",
        "name": "Fire Brigade",
        "number": "16",
        "category": "Fire & Rescue",
        "description": "Fire outbreaks, smoke emergencies, and structural rescue.",
        "verification_note": "Listed by the Commissioner Office Karachi.",
        "priority": True,
    },
    {
        "id": "k_electric",
        "name": "K-Electric",
        "number": "118",
        "category": "Utilities",
        "description": "Report fallen wires, electrocution risks, and power outages.",
        "verification_note": "K-Electric official 24/7 electrical safety helpline.",
        "priority": False,
    },
    {
        "id": "kwsb",
        "name": "Karachi Water & Sewerage Corporation",
        "number": "1334",
        "category": "Water & Sewerage",
        "description": "Open manholes, broken sewerage lines, and drainage complaints.",
        "verification_note": "Karachi Water & Sewerage Corporation helpline.",
        "priority": False,
    },
    {
        "id": "flood_emergency",
        "name": "Flood Emergency",
        "number": "1080",
        "category": "Disaster Response",
        "description": "Monsoon flooding, waterlogging, and rain emergency reporting.",
        "verification_note": "Listed by the Government of Sindh as the flood emergency helpline.",
        "priority": False,
    },
]

HOSPITAL_DIRECTORY: list[dict[str, str]] = [
    {
        "name": "Aga Khan University Hospital",
        "address": "Stadium Road, Karachi",
        "phone": "+9221111911911",
    },
    {
        "name": "Jinnah Postgraduate Medical Centre (JPMC)",
        "address": "Rafiqui Shaheed Road, Karachi",
        "phone": "+922199201300",
    },
    {
        "name": "Civil Hospital Karachi",
        "address": "Mission Road, Nanakwara, Karachi",
        "phone": "+922199215740",
    },
    {
        "name": "Liaquat National Hospital",
        "address": "Stadium Road, Karachi",
        "phone": "+922134412526",
    },
    {
        "name": "National Institute of Cardiovascular Diseases (NICVD)",
        "address": "Rafiqui Shaheed Road, Karachi",
        "phone": "+922199201271",
    },
    {
        "name": "Ziauddin Hospital",
        "address": "Clifton and other Karachi campuses",
        "phone": "+9221111942942",
    },
    {
        "name": "Abbasi Shaheed Hospital",
        "address": "Block 3, Nazimabad, Karachi",
        "phone": "+922199260400",
    },
    {
        "name": "National Institute of Child Health (NICH)",
        "address": "Rafiqui Shaheed Road, Karachi",
        "phone": "+922199228000",
    },
]

PHARMACY_DIRECTORY: list[dict[str, str]] = [
    {"name": "DVAGO Pharmacy", "phone": "+922111138246", "area": "Karachi branches", "note": "Customer and pharmacist support helpline."},
    {"name": "Dawa Healthcare Pharmacy", "phone": "+923311113292", "area": "Gulshan, Gulberg, KAECHS, Korangi and Naya Nazimabad", "note": "Official pharmacy helpline."},
    {"name": "Naheed Pharmacy", "phone": "+9221111624333", "area": "Bahadurabad and Malir Cantt", "note": "Official customer support helpline."},
]

# Documented Karachi safety research references shown transparently in the app.
RESEARCH_REFERENCES: list[dict[str, str]] = [
    {
        "title": "Commissioner Karachi: Emergency services directory",
        "url": "https://www.commissionerkarachi.gos.pk/emergency-services",
    },
    {
        "title": "Commissioner Karachi: Hospital contact directory",
        "url": "https://www.commissionerkarachi.gos.pk/health",
    },
    {
        "title": "Chhipa: Ambulance helpline 1020",
        "url": "https://www.chhipa.org/services/chhipa-ambulance/chhipa-ambulance-5/",
    },
    {
        "title": "Government of Sindh: Useful links and emergency helplines",
        "url": "https://www.sindh.gov.pk/useful-links",
    },
    {
        "title": "K-Electric: Contact and emergency numbers",
        "url": "https://ke.com.pk/contact-us/",
    },
    {
        "title": "Karachi Water & Sewerage Corporation: Contact helpline",
        "url": "https://newkwsc.kwsc.gos.pk/contact",
    },
    {
        "title": "Dawn: Karachi street crime statistics, 2025",
        "url": "https://www.dawn.com/news/1964351",
    },
    {
        "title": "Dawn: Open manhole investigation, December 2025",
        "url": "https://www.dawn.com/news/1958990",
    },
    {
        "title": "Dawn: Rain and electrocution incidents",
        "url": "https://www.dawn.com/news/1920677",
    },
    {
        "title": "UN Women: Women's Safety Audit in Public Places",
        "url": "https://pakistan.unwomen.org/sites/default/files/Field%20Office%20ESEAsia/Docs/Publications/2021/03/Final%20Womens%20Safety%20Audit%20Report%202020.pdf",
    },
    {
        "title": "Commissioner Karachi: Emergency services",
        "url": "https://www.commissionerkarachi.gos.pk/emergency-services",
    },
]

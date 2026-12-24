"""Security, validation, moderation, rate-limiting, and distance helpers."""

from __future__ import annotations

import math
import re
import time
import uuid
from collections import defaultdict, deque

from fastapi import HTTPException, status

PHONE_RE = re.compile(r"(\+?92|0)?[\s\-]?3\d{2}[\s\-]?\d{7}")
ANY_PHONE_IN_TEXT_RE = re.compile(r"(?:\+?92|0092|0)[\s\-]?3\d{2}[\s\-]?\d{7}")
EMAIL_IN_TEXT_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")

# Simple in-memory sliding window rate limiter suitable for hackathon single-instance server.
_rate_buckets: dict[str, deque[float]] = defaultdict(deque)


def check_rate_limit(bucket_key: str, limit: int = 30, window_seconds: int = 60) -> None:
    now = time.monotonic()
    q = _rate_buckets[bucket_key]
    while q and now - q[0] > window_seconds:
        q.popleft()
    if len(q) >= limit:
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Too many requests. Please wait a moment and try again.",
        )
    q.append(now)


def new_id(prefix: str) -> str:
    return f"{prefix}_{uuid.uuid4().hex[:12]}"


def new_share_token() -> str:
    return uuid.uuid4().hex


def clean_text(value: str, max_len: int = 600) -> str:
    """Strip control characters and collapse excessive whitespace."""
    cleaned = re.sub(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]", "", value or "")
    cleaned = re.sub(r"[ \t]+", " ", cleaned).strip()
    return cleaned[:max_len]


def redact_personal_info(text: str) -> tuple[str, bool]:
    """Redact phone numbers and emails from public community report text."""
    redacted = ANY_PHONE_IN_TEXT_RE.sub("[phone redacted]", text)
    redacted = EMAIL_IN_TEXT_RE.sub("[email redacted]", redacted)
    changed = redacted != text
    return redacted, changed


def normalize_phone(raw: str) -> tuple[str, str]:
    """Normalize a Pakistani mobile or general phone number into (local, intl)."""
    digits = re.sub(r"[^\d+]", "", (raw or "").strip())
    if not digits:
        raise ValueError("Phone number is required.")

    cleaned = digits.replace("+", "")
    if cleaned.startswith("0092"):
        cleaned = "92" + cleaned[4:]
    elif cleaned.startswith("03") and len(cleaned) == 11:
        cleaned = "92" + cleaned[1:]
    elif cleaned.startswith("3") and len(cleaned) == 10:
        cleaned = "92" + cleaned

    if re.fullmatch(r"923\d{9}", cleaned):
        local = "0" + cleaned[2:]
        return f"{local[:4]}-{local[4:]}", cleaned

    # Allow short emergency / landline numbers if entered responsibly
    if re.fullmatch(r"\d{7,15}", cleaned):
        return cleaned, cleaned

    raise ValueError("Enter a valid Pakistani mobile number (e.g., 0300-1234567 or +923001234567).")


def haversine_meters(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    earth_r = 6_371_000.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    dphi = math.radians(lat2 - lat1)
    dlambda = math.radians(lng2 - lng1)
    a = math.sin(dphi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(dlambda / 2) ** 2
    return earth_r * 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))


def validate_image_magic(data: bytes, content_type: str) -> bool:
    """Validate uploaded image bytes match common JPEG/PNG/WEBP signatures."""
    if len(data) < 12:
        return False
    if content_type == "image/jpeg":
        return data[:3] == b"\xff\xd8\xff"
    if content_type == "image/png":
        return data[:8] == b"\x89PNG\r\n\x1a\n"
    if content_type == "image/webp":
        return data[:4] == b"RIFF" and data[8:12] == b"WEBP"
    return False

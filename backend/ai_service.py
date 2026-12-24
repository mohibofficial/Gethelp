"""Gemini API integration for Voice-to-Report structured extraction.

Never fabricates an AI response if GEMINI_API_KEY is missing or unreachable.
"""

from __future__ import annotations

import json
import base64
import re
from typing import Any

import requests

from backend.config import GEMINI_API_KEY, GEMINI_MODEL, REPORT_CATEGORIES, SEVERITY_LEVELS
from backend.security import clean_text, redact_personal_info


def is_ai_configured() -> bool:
    return bool(GEMINI_API_KEY)


def parse_voice_report(transcript: str, location_hint: str = "") -> dict[str, Any]:
    """Convert a spoken/typed hazard description into structured fields using Gemini."""
    safe_transcript, _ = redact_personal_info(clean_text(transcript, 1000))
    if not safe_transcript:
        return {
            "available": False,
            "source": "validation",
            "message": "Please speak or type a hazard description first.",
        }

    if not GEMINI_API_KEY:
        return {
            "available": False,
            "source": "unavailable",
            "message": (
                "Gemini API is not configured on this server (GEMINI_API_KEY is empty). "
                "Please fill in the manual report form below."
            ),
        }

    system_prompt = (
        "You help residents of Karachi structure public hazard reports for review before submission. "
        "Extract ONLY factual hazard details from the user's text. "
        "Never identify criminals, accuse named individuals, or invent facts not present in the text. "
        "Return strict JSON with keys: "
        "category (one of: " + ", ".join(REPORT_CATEGORIES) + "), "
        "title (short factual title, max 100 chars), "
        "description (clear neutral summary, max 400 chars), "
        "location_label (landmark/area mentioned, or empty string), "
        "severity (suggested: low, medium, or high)."
    )

    user_content = f"Description: {safe_transcript}"
    if location_hint.strip():
        user_content += f"\nUser-provided area context: {clean_text(location_hint, 120)}"

    url = (
        f"https://generativelanguage.googleapis.com/v1beta/models/"
        f"{GEMINI_MODEL}:generateContent?key={GEMINI_API_KEY}"
    )

    payload = {
        "systemInstruction": {"parts": [{"text": system_prompt}]},
        "contents": [{"role": "user", "parts": [{"text": user_content}]}],
        "generationConfig": {
            "temperature": 0.1,
            "responseMimeType": "application/json",
        },
    }

    try:
        resp = requests.post(url, json=payload, timeout=15)
        resp.raise_for_status()
        body = resp.json()
        raw_text = (
            body.get("candidates", [{}])[0]
            .get("content", {})
            .get("parts", [{}])[0]
            .get("text", "")
        )
        # Strip accidental markdown fences if present
        cleaned_json = re.sub(r"^```(?:json)?|```$", "", raw_text.strip(), flags=re.MULTILINE).strip()
        parsed = json.loads(cleaned_json)
    except Exception as exc:
        return {
            "available": False,
            "source": "error",
            "message": f"Gemini API request failed ({type(exc).__name__}). Use the manual form below.",
        }

    category = str(parsed.get("category", "other")).strip()
    if category not in REPORT_CATEGORIES:
        category = "other"

    severity = str(parsed.get("severity", "medium")).lower().strip()
    if severity not in SEVERITY_LEVELS:
        severity = "medium"

    title, _ = redact_personal_info(clean_text(str(parsed.get("title", "")), 120))
    description, _ = redact_personal_info(clean_text(str(parsed.get("description", safe_transcript)), 600))
    extracted_location, _ = redact_personal_info(
        clean_text(str(parsed.get("location_label", location_hint)), 160)
    )

    if not title:
        title = safe_transcript[:90]

    return {
        "available": True,
        "source": "gemini",
        "model": GEMINI_MODEL,
        "suggestion": {
            "category": category,
            "title": title,
            "description": description,
            "location_label": extracted_location,
            "severity": severity,
        },
        "note": "Review and edit this AI suggestion before submitting your report.",
    }


def speak_help_message(text: str) -> bytes:
    """Generate a short spoken help message with Gemini TTS (WAV bytes)."""
    safe_text, _ = redact_personal_info(clean_text(text, 1000))
    if not safe_text:
        raise ValueError("Add a short help message before generating speech.")
    if not GEMINI_API_KEY:
        raise RuntimeError("Gemini API is not configured on this server.")

    response = requests.post(
        "https://generativelanguage.googleapis.com/v1beta/interactions",
        headers={"x-goog-api-key": GEMINI_API_KEY, "Content-Type": "application/json"},
        json={
            "model": "gemini-3.8-flash-tts",
            "input": [{"type": "user_input", "content": [{
                "type": "text",
                "text": safe_text,
                "annotations": [{"type": "speech_metadata", "style": "clear, calm, and concise emergency information"}],
            }]}],
            "response_format": {"type": "audio"},
            "generation_config": {"speech_config": [{"voice": "Kore"}]},
        },
        timeout=30,
    )
    response.raise_for_status()
    body = response.json()
    encoded = body.get("output_audio", {}).get("data")
    if not encoded:
        for step in reversed(body.get("steps", [])):
            for item in step.get("content", []):
                if item.get("type") == "audio" and item.get("data"):
                    encoded = item["data"]
                    break
            if encoded:
                break
    if not encoded:
        raise RuntimeError("Gemini returned no audio for this message.")
    return base64.b64decode(encoded, validate=True)

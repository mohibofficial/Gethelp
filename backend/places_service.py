"""Live nearby public places from OpenStreetMap Overpass, with short caching."""

from __future__ import annotations

import time
from typing import Any

import requests

from backend.security import haversine_meters

OVERPASS_URL = "https://overpass-api.de/api/interpreter"
CACHE_SECONDS = 300
_cache: dict[tuple[float, float], tuple[float, list[dict[str, Any]]]] = {}
VERIFIED_HOSPITAL_PHONES = {
    "aga khan university hospital": "+9221111911911",
    "jinnah postgraduate medical centre": "+922199201300",
    "jinnah post graduate medical centre": "+922199201300",
    "civil hospital karachi": "+922199215740",
    "dr. ruth k.m. pfau civil hospital": "+922199215740",
    "liaquat national hospital": "+922134412526",
    "national institute of cardiovascular diseases": "+922199201271",
    "ziauddin": "+9221111942942",
    "abbasi shaheed hospital": "+922199260400",
    "national institute of child health": "+922199228000",
}


def nearby_osm_places(lat: float, lng: float, radius_m: int = 12000) -> list[dict[str, Any]]:
    """Return named nearby hospitals, police, rescue, and pharmacy places.

    Results contain no phone numbers: public map tags are not treated as
    verified call numbers. Emergency calls use the separately verified directory.
    """
    cache_key = (round(lat, 2), round(lng, 2))
    cached = _cache.get(cache_key)
    if cached and time.monotonic() - cached[0] < CACHE_SECONDS:
        return _with_distances(cached[1], lat, lng)

    qlat, qlng = cache_key
    query = f"""[out:json][timeout:8];
(
  nwr(around:{radius_m},{qlat},{qlng})["amenity"~"^(hospital|clinic|police|fire_station|ambulance_station|pharmacy)$"];
  nwr(around:{radius_m},{qlat},{qlng})["emergency"="ambulance_station"];
);
out center tags;"""
    response = requests.post(
        OVERPASS_URL,
        data={"data": query},
        headers={"User-Agent": "GethelpSafety/1.0 (nearby public services)"},
        timeout=(3, 10),
    )
    response.raise_for_status()
    elements = response.json().get("elements", [])
    items: list[dict[str, Any]] = []
    seen: set[str] = set()
    for element in elements:
        tags = element.get("tags") or {}
        name = str(tags.get("name") or tags.get("official_name") or "").strip()
        if not name:
            continue
        coords = element.get("center") or element
        p_lat, p_lng = coords.get("lat"), coords.get("lon")
        if not isinstance(p_lat, (int, float)) or not isinstance(p_lng, (int, float)):
            continue
        amenity = tags.get("amenity", "")
        if amenity in {"hospital", "clinic"}:
            category = "hospital"
        elif amenity == "police":
            category = "police"
        elif amenity == "pharmacy":
            category = "pharmacy"
        else:
            category = "rescue"
        element_id = f"osm-{element.get('type', 'place')}-{element.get('id', '')}"
        if element_id in seen:
            continue
        seen.add(element_id)
        address = ", ".join(
            str(value).strip()
            for value in (tags.get("addr:street"), tags.get("addr:suburb"), tags.get("addr:city"))
            if value
        ) or "Address listed on OpenStreetMap"
        phone = None
        phone_note = "No verified direct number; use the emergency directory if urgent."
        if category == "police":
            phone, phone_note = "15", "Verified Sindh Police emergency line (not a station direct line)."
        elif category == "rescue":
            phone, phone_note = "1122", "Verified Sindh Rescue emergency line (not a station direct line)."
        elif category == "hospital":
            normalized_name = name.casefold()
            match = next((number for key, number in VERIFIED_HOSPITAL_PHONES.items() if key in normalized_name), None)
            if match:
                phone = match
                phone_note = "Direct hospital number listed by the Commissioner Office Karachi."
        items.append({
            "id": element_id,
            "name": name,
            "category": category,
            "address": address,
            "lat": float(p_lat),
            "lng": float(p_lng),
            "is_demo": False,
            "phone": phone,
            "phone_verified_note": phone_note,
        })

    _cache[cache_key] = (time.monotonic(), items)
    return _with_distances(items, lat, lng)


def _with_distances(items: list[dict[str, Any]], lat: float, lng: float) -> list[dict[str, Any]]:
    results = [
        item | {"distance_km": round(haversine_meters(lat, lng, item["lat"], item["lng"]) / 1000, 2)}
        for item in items
    ]
    return sorted(results, key=lambda item: item["distance_km"])

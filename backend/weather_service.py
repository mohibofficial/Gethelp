"""Optional live weather fetch via Open-Meteo (no key required) with clear DEMO fallback."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

import requests

from backend.config import KARACHI_CENTER, WEATHER_API_ENABLED, WEATHERAPI_KEY

WMO_WEATHER_LABELS = {
    0: "Clear sky",
    1: "Mainly clear",
    2: "Partly cloudy",
    3: "Overcast",
    45: "Foggy",
    48: "Depositing rime fog",
    51: "Light drizzle",
    53: "Moderate drizzle",
    55: "Dense drizzle",
    61: "Light rain",
    63: "Moderate rain",
    65: "Heavy rain",
    80: "Rain showers",
    81: "Moderate rain showers",
    82: "Heavy rain showers",
    95: "Thunderstorm",
}


def _weather_json(url: str, params: dict[str, Any], timeout: int) -> dict[str, Any]:
    """Fetch provider JSON, retrying directly only when the configured proxy fails."""
    try:
        response = requests.get(url, params=params, timeout=timeout)
    except requests.exceptions.ProxyError:
        # Some local Python installs inherit a proxy that cannot reach weather APIs.
        # Keep normal proxy behavior first, then retry direct HTTPS for this request.
        with requests.Session() as session:
            session.trust_env = False
            response = session.get(url, params=params, timeout=timeout)
    response.raise_for_status()
    return response.json()


def fetch_karachi_weather(lat: float | None = None, lng: float | None = None) -> dict[str, Any]:
    """Fetch live weather from WeatherAPI.com (if configured) or Open-Meteo."""
    target_lat = lat if lat is not None else KARACHI_CENTER["lat"]
    target_lng = lng if lng is not None else KARACHI_CENTER["lng"]

    if WEATHER_API_ENABLED:
        if WEATHERAPI_KEY:
            try:
                payload = _weather_json(
                    "https://api.weatherapi.com/v1/forecast.json",
                    {
                        "key": WEATHERAPI_KEY,
                        "q": f"{round(target_lat, 4)},{round(target_lng, 4)}",
                        "days": 1,
                        "alerts": "yes",
                        "aqi": "no",
                    },
                    timeout=8,
                )
                current = payload.get("current", {})
                hours = payload.get("forecast", {}).get("forecastday", [{}])[0].get("hour", [])
                now_epoch = int(datetime.now(timezone.utc).timestamp())
                next_hours = [hour for hour in hours if int(hour.get("time_epoch", 0) or 0) >= now_epoch][:3]
                chance = max((int(hour.get("chance_of_rain", 0) or 0) for hour in next_hours), default=0)
                official_alerts = payload.get("alerts", {}).get("alert", [])
                active_rain_alert = any(
                    any(term in f"{alert.get('event', '')} {alert.get('headline', '')}".lower()
                        for term in ("rain", "flood", "storm", "thunder"))
                    for alert in official_alerts
                )
                rain_now = float(current.get("precip_mm", 0) or 0) > 0
                rain_alert = rain_now or chance >= 60 or active_rain_alert
                alert_summary = "; ".join(
                    str(alert.get("headline") or alert.get("event") or "Official weather alert")
                    for alert in official_alerts[:2]
                )
                advisory = (
                    alert_summary
                    if alert_summary
                    else "Rain is occurring or forecast soon. Avoid standing water, open drains, and low-hanging wires."
                    if rain_alert
                    else "No active rain alert from the weather provider. Check community hazard reports for local conditions."
                )
                return {
                    "is_demo": False,
                    "source": "weatherapi",
                    "provider_label": "Live via WeatherAPI.com",
                    "temperature_c": current.get("temp_c"),
                    "humidity_pct": current.get("humidity"),
                    "precipitation_mm": current.get("precip_mm"),
                    "wind_kmh": current.get("wind_kph"),
                    "condition": current.get("condition", {}).get("text", "Conditions updated"),
                    "rain_alert": rain_alert,
                    "rain_chance_pct": chance,
                    "weather_alerts": official_alerts[:4],
                    "advisory": advisory,
                    "updated_at": current.get("last_updated") or datetime.now(timezone.utc).isoformat(),
                }
            except Exception:
                # The no-key Open-Meteo source remains the automatic fallback.
                pass
        try:
            data = _weather_json(
                "https://api.open-meteo.com/v1/forecast",
                {
                    "latitude": round(target_lat, 4),
                    "longitude": round(target_lng, 4),
                    "current": "temperature_2m,relative_humidity_2m,precipitation,rain,weather_code,wind_speed_10m",
                    "timezone": "Asia/Karachi",
                },
                timeout=6,
            )
            data = data.get("current", {})
            code = int(data.get("weather_code", 0))
            rain_mm = float(data.get("rain", 0.0) or 0.0)
            precip_mm = float(data.get("precipitation", 0.0) or 0.0)
            condition = WMO_WEATHER_LABELS.get(code, "Conditions updated")

            advisory = (
                "Active rainfall detected. Stay clear of standing water, open drains, and low-hanging electrical wires."
                if (rain_mm > 0 or precip_mm > 0 or code in {61, 63, 65, 80, 81, 82, 95})
                else "No rainfall reported by Open-Meteo right now. Check community reports below for lingering waterlogging or hazards."
            )

            return {
                "is_demo": False,
                "source": "open-meteo",
                "provider_label": "Live via Open-Meteo",
                "temperature_c": data.get("temperature_2m"),
                "humidity_pct": data.get("relative_humidity_2m"),
                "precipitation_mm": precip_mm,
                "wind_kmh": data.get("wind_speed_10m"),
                "condition": condition,
                "rain_alert": bool(rain_mm > 0 or precip_mm > 0 or code in {61, 63, 65, 80, 81, 82, 95}),
                "advisory": advisory,
                "updated_at": data.get("time") or datetime.now(timezone.utc).isoformat(),
            }
        except Exception:
            pass

    return {
        "is_demo": False,
        "source": "unavailable",
        "provider_label": "Live weather unavailable",
        "temperature_c": None,
        "humidity_pct": None,
        "precipitation_mm": None,
        "wind_kmh": None,
        "condition": "Current weather could not be loaded",
        "rain_alert": None,
        "advisory": (
            "Weather service is unavailable right now. Check local conditions and "
            "community reports; no live weather reading is being shown."
        ),
        "updated_at": datetime.now(timezone.utc).isoformat(),
    }

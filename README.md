# gethelp — Your City. Your Safety. One Place.

Karachi's Personal Safety & Community Emergency Platform built with **Python FastAPI**, **SQLAlchemy (SQLite / Supabase-ready)**, and a calm, responsive civic-tech frontend using **Leaflet + OpenStreetMap**.

> **Important Disclaimer:** gethelp is NOT a replacement for police, ambulances, or government emergency services. It does not claim to automatically alert emergency authorities, guarantee message delivery through WhatsApp/SMS, invent crime statistics, or certify any street as safe.

---

## Quick Start (Single Command)

1. Install dependencies (Python 3.11+ recommended):
   ```powershell
   py -m pip install -r requirements.txt
   ```
2. Optional environment configuration:
   ```powershell
   copy .env.example .env
   ```
   Leave `GEMINI_API_KEY` empty to run in full demo/manual fallback mode, or add your Gemini API key on the server to enable AI Voice-to-Report extraction.
3. Run gethelp:
   ```powershell
   py run.py
   ```
4. Open in your browser:
   - App: `http://127.0.0.1:8000`
   - Interactive OpenAPI Docs: `http://127.0.0.1:8000/docs`

---

## Demo Access (No Account Setup Required)

gethelp launches directly with clearly labelled Karachi safety data:
- **Sample Profile:** `Ahmed Raza (Demo)` — `Gulshan-e-Iqbal Block 7, Karachi`
- **Sample Trusted Contacts:** 3 fictional `DEMO` contacts (`Sana Raza`, `Usman Tariq`, `Baba`)
- **Sample Hazard Reports:** 7 Karachi sample reports across open manholes, exposed electrical wires, flooding, broken streetlights, damaged roads, personal safety concern, and a resolved drain cover
- **Sample Nearby Help Places:** Hospitals, police stations, rescue points, and pharmacy landmarks (no invented hospital phone numbers)
- **Sample Journey:** 1 completed commute example

Judges can reset the sample database anytime under **Profile & Contacts → Reset demonstration data** (or `POST /api/demo/reset`).

---

## Architecture Overview

```text
Mehfooz/
├── backend/
│   ├── config.py           # Env settings, Karachi emergency directory, research refs
│   ├── database.py         # SQLAlchemy engine (SQLite default; Postgres/Supabase via DATABASE_URL)
│   ├── models.py           # ORM models: profiles, contacts, reports, updates, SOS, journeys, places
│   ├── schemas.py          # Pydantic v2 validation schemas
│   ├── security.py         # Rate limiting, phone normalization, PII redaction, upload magic-byte check
│   ├── ai_service.py       # Gemini REST API Voice-to-Report parser (honest unavailable fallback)
│   ├── weather_service.py  # Open-Meteo Karachi weather fetch + clearly labelled DEMO fallback
│   ├── seed.py             # Clearly labelled DEMO seed records
│   └── main.py             # FastAPI REST endpoints + static frontend + photo upload server
├── frontend/
│   ├── index.html          # Responsive app shell (fixed sidebar desktop, bottom nav mobile)
│   ├── css/styles.css      # Calm civic-tech palette (no gradients, no glow, no glassmorphism)
│   └── js/
│       ├── icons.js        # Inline Lucide-style SVG icons built via DOM APIs
│       ├── api.js          # REST client wrapper
│       ├── state.js        # Shared state, safe DOM helper el(), URL builders, modals/toasts
│       ├── map.js          # Leaflet maps (Home preview, Safety Map, Report picker, Journey route)
│       ├── sos.js          # Emergency SOS workflow (hold gesture, countdown, WhatsApp/SMS/tel, honest status)
│       ├── views.js        # All 8 application views
│       └── app.js          # Hash router, GPS manager, header/journey strips
├── .env.example
├── requirements.txt
└── run.py
```

---

## REST API Summary

| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Server, DB, demo mode, and AI availability status |
| `GET` | `/api/directory` | Configurable Karachi emergency numbers & research links |
| `GET` | `/api/alerts/weather` | Live Open-Meteo weather (or DEMO fallback) + rain-related reports |
| `GET/PATCH` | `/api/profile` | Demo user profile & emergency/privacy preferences |
| `DELETE` | `/api/profile/data` | Delete user-submitted (non-demo) records |
| `POST` | `/api/demo/reset` | Restore the labelled sample demonstration dataset |
| `GET/POST/PATCH/DELETE` | `/api/contacts` | Trusted emergency contacts CRUD |
| `POST` | `/api/uploads` | Validated photo upload (JPG/PNG/WEBP, <= 4 MB, magic-byte check) |
| `GET/POST/PATCH/DELETE` | `/api/reports` | Community hazard reports (with 50 m / 24 h duplicate guard & PII redaction) |
| `POST` | `/api/reports/{id}/confirm` | Confirm hazard still exists or vote fixed |
| `GET/POST/PATCH` | `/api/emergency` | Emergency SOS logs & honest status updates |
| `GET/POST/PATCH` | `/api/journeys` | Safe Journey tracking & status management |
| `POST` | `/api/journeys/{id}/checkin` | Manual check-in resetting the timer |
| `GET` | `/api/journeys/share/{token}` | Token-gated read-only recipient view (no contact phones exposed) |
| `GET` | `/api/places/nearby` | Nearby hospitals, police, rescue, pharmacies (distance sorted with GPS) |
| `POST` | `/api/ai/parse-report` | Gemini Voice-to-Report structured extraction |

---

## Working Features vs. External Credentials

### Works immediately with zero API keys
- Complete responsive desktop (fixed left sidebar) & mobile (bottom navigation) UI
- Home dashboard with SOS hero, interactive Leaflet map preview, quick actions, alerts & priority numbers
- Emergency SOS workflow: discreet press-and-hold, 5-second cancel countdown, GPS + manual location fallback, WhatsApp (`wa.me`), SMS (`sms:`), direct `tel:` links, honest delivery notice, offline fallback
- Trusted Contacts CRUD (add, edit, delete, set primary, journey alert selection, Pakistani mobile validation)
- Interactive Safety Map with category filters, legend, color-coded pins, popups with `Still exists` / `Fixed` actions
- Community Reports with photo upload, draggable map pin picker, duplicate detection, status lifecycle (`PENDING` / `UNDER REVIEW` / `VERIFIED` / `RESOLVED` / `REJECTED`), PII redaction, My Reports tab
- Safe Journey timer with live map, check-in, grace period, missed check-in preview, share token link, automatic stop on journey end
- Nearby Help directory with distance sorting and Google Maps directions links
- Karachi Emergency Directory (`15`, `1122`, `115`, `102`, `16`, `118`, `133`, `1080`) and research references
- Rain & Hazard Alerts via free Open-Meteo (no key needed) with automatic `DEMO` fallback when offline

### Requires external credentials / configuration
- **AI Voice-to-Report (Gemini):** Set `GEMINI_API_KEY` in `.env` on the server. Without it, the endpoint honestly reports unavailability and falls back to the manual report form (never fabricates an AI output).
- **Production Postgres / Supabase:** Replace `DATABASE_URL` in `.env` with your Postgres connection string and configure proper user authentication before public production deployment.
- **Automated SMS / Push Delivery:** Not implemented (and never falsely claimed). Messaging uses explicit user-triggered `wa.me` and `sms:` links.

---

## 12-Step Hackathon Demo Scenario

1. Open `http://127.0.0.1:8000` (Home dashboard loads with sample Karachi data).
2. Click **Locate** in the top bar (allow GPS or notice graceful manual mode fallback).
3. Open **Safety Map** and inspect color-coded markers and filters.
4. Click the red **Uncovered manhole outside market lane** marker at Gulshan Chowrangi.
5. Open **Safe Journey**, select **Sana Raza (Demo)**, set interval, and click **Start Safe Journey**.
6. Test **Preview missed check-in** or **Check in now**.
7. Open **Emergency SOS**, press & hold (or tap **Prepare alert**), let the 5-second countdown finish (or tap **Prepare now**).
8. Inspect the generated alert with location/Google Maps link and honest delivery notice.
9. Open **Emergency Directory** and inspect Rescue `1122` (`tel:1122`) and research references.
10. Return to **Safe Journey** and click **End journey safely** (location sharing stops).
11. Open **Community Reports → + Report a Hazard**, pick a spot on the map, and submit a new hazard.
12. Return to **Safety Map** and confirm the new report appears immediately.

---

## Security & Privacy Notes

- All API keys live strictly on the server (`.env`, never in frontend code).
- User-submitted text is rendered via safe DOM APIs (`textContent`), never `innerHTML`.
- Public report text automatically redacts phone numbers and emails.
- Uploaded photos are checked by MIME type, size (<= 4 MB), and file magic bytes.
- Journey share links use random UUID tokens and never expose trusted-contact phone numbers.
- Basic sliding-window in-memory rate limiting protects write endpoints.
- gethelp stores data locally in SQLite and does **not** claim end-to-end encryption.

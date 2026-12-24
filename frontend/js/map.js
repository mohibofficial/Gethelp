// Leaflet map controllers with DOM-safe popups and offline fallback.

import {
  KARACHI_CENTER,
  appState,
  el,
  formatRelativeTime,
  getCategoryLabel,
  getMarkerColor,
  getStatusBadgeClass,
} from "./state.js";

const mapRegistry = new Map();

export function destroyMap(key) {
  const instance = mapRegistry.get(key);
  if (instance) {
    try {
      instance.remove();
    } catch {
      // Ignore already-detached containers
    }
    mapRegistry.delete(key);
  }
}

export function destroyAllMaps() {
  for (const key of Array.from(mapRegistry.keys())) {
    destroyMap(key);
  }
}

function showFallback(container, text = "Interactive map tiles require an internet connection.") {
  const box = el("div", { class: "map-fallback-box" }, [
    el("strong", { text: "Map unavailable offline" }),
    el("p", { class: "hint", text }),
  ]);
  container.appendChild(box);
}

function createBaseMap(key, container, center, zoom = 12) {
  destroyMap(key);
  if (typeof window.L === "undefined") {
    showFallback(container);
    return null;
  }
  const map = window.L.map(container, { zoomControl: true }).setView(center, zoom);
  window.L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
    maxZoom: 19,
    attribution: "&copy; OpenStreetMap contributors",
  }).addTo(map);
  mapRegistry.set(key, map);
  setTimeout(() => map.invalidateSize(), 120);
  return map;
}

function buildReportPopup(report, onAction) {
  const wrap = el("div", { class: "map-popup" }, [
    el("h4", { text: report.title }),
    el("div", { class: "popup-meta" }, [
      el("span", { class: `badge ${getStatusBadgeClass(report.status)}`, text: report.status }),
      report.is_demo ? el("span", { class: "badge badge-demo", text: "DEMO" }) : null,
    ]),
    el("p", { text: `${getCategoryLabel(report.category)} · ${report.location_label}` }),
    el("p", { text: report.description || "No description provided." }),
    el("p", { text: `Reported ${formatRelativeTime(report.created_at)} · ${report.confirmations} confirmation(s)` }),
  ]);

  if (onAction && report.status !== "RESOLVED" && report.status !== "REJECTED") {
    const actions = el("div", { class: "row" }, [
      el("button", {
        type: "button",
        class: "btn btn-outline btn-xs",
        text: "Still exists",
        onclick: () => onAction(report.id, "confirm"),
      }),
      el("button", {
        type: "button",
        class: "btn btn-sage btn-xs",
        text: "Fixed",
        onclick: () => onAction(report.id, "fixed"),
      }),
    ]);
    wrap.appendChild(actions);
  }
  return wrap;
}

function buildPlacePopup(place) {
  const wrap = el("div", { class: "map-popup" }, [
    el("h4", { text: place.name }),
    el("div", { class: "popup-meta" }, [
      el("span", { class: "badge badge-review", text: place.category.toUpperCase() }),
      place.is_demo ? el("span", { class: "badge badge-demo", text: "DEMO" }) : null,
    ]),
    el("p", { text: place.address }),
    place.phone_verified_note ? el("p", { text: place.phone_verified_note }) : null,
    el("div", { class: "row" }, [
      el("a", {
        class: "btn btn-navy btn-xs",
        href: place.directions_url,
        target: "_blank",
        rel: "noopener noreferrer",
        text: "Directions",
      }),
      place.phone
        ? el("a", {
            class: "btn btn-coral btn-xs",
            href: `tel:${place.phone}`,
            text: `Call ${place.phone}`,
          })
        : null,
    ]),
  ]);
  return wrap;
}

function addUserGpsMarker(map) {
  if (appState.gps.lat === null || appState.gps.lng === null) return;
  const latlng = [appState.gps.lat, appState.gps.lng];
  window.L.circleMarker(latlng, {
    radius: 8,
    color: "#FFFFFF",
    weight: 3,
    fillColor: "#172B50",
    fillOpacity: 1,
  })
    .bindPopup(el("div", { class: "map-popup" }, [
      el("h4", { text: "Your current location" }),
      el("p", { text: `${appState.gps.lat.toFixed(5)}, ${appState.gps.lng.toFixed(5)}` }),
    ]))
    .addTo(map);
}

export function renderSafetyMap(key, container, { reports = [], places = [], zoom = 12, onReportAction = null, onMapClick = null } = {}) {
  const center =
    appState.gps.lat !== null && appState.gps.lng !== null
      ? [appState.gps.lat, appState.gps.lng]
      : [KARACHI_CENTER.lat, KARACHI_CENTER.lng];

  const map = createBaseMap(key, container, center, zoom);
  if (!map) return null;

  addUserGpsMarker(map);

  // Helpful blue places (hospitals / police / rescue)
  for (const p of places) {
    window.L.circleMarker([p.lat, p.lng], {
      radius: 8,
      color: "#FFFFFF",
      weight: 2,
      fillColor: "#2D6A9F",
      fillOpacity: 0.92,
    })
      .bindPopup(buildPlacePopup(p))
      .addTo(map);
  }

  // Hazard reports (red / orange / yellow / green)
  for (const r of reports) {
    const color = getMarkerColor(r);
    window.L.circleMarker([r.lat, r.lng], {
      radius: r.status === "RESOLVED" ? 7 : 10,
      color: "#FFFFFF",
      weight: 2.5,
      fillColor: color,
      fillOpacity: 0.95,
    })
      .bindPopup(buildReportPopup(r, onReportAction))
      .addTo(map);
  }

  if (onMapClick) {
    map.on("click", (ev) => onMapClick(ev.latlng.lat, ev.latlng.lng));
  }

  return map;
}

export function renderPickerMap(key, container, initialLat, initialLng, onChange) {
  const lat = Number.isFinite(initialLat) ? initialLat : KARACHI_CENTER.lat;
  const lng = Number.isFinite(initialLng) ? initialLng : KARACHI_CENTER.lng;
  const map = createBaseMap(key, container, [lat, lng], 13);
  if (!map) return null;

  const marker = window.L.marker([lat, lng], { draggable: true }).addTo(map);
  marker.on("dragend", () => {
    const pos = marker.getLatLng();
    if (onChange) onChange(pos.lat, pos.lng);
  });
  map.on("click", (ev) => {
    marker.setLatLng(ev.latlng);
    if (onChange) onChange(ev.latlng.lat, ev.latlng.lng);
  });

  return {
    map,
    setCoords(nextLat, nextLng) {
      marker.setLatLng([nextLat, nextLng]);
      map.setView([nextLat, nextLng], 15);
    },
  };
}

export function renderJourneyMap(key, container, journey) {
  const startLat = journey?.current_lat ?? journey?.start_lat ?? appState.gps.lat;
  const startLng = journey?.current_lng ?? journey?.start_lng ?? appState.gps.lng;
  if (startLat === null || startLat === undefined || startLng === null || startLng === undefined) {
    destroyMap(key);
    container.appendChild(el("div", { class: "map-fallback-box" }, [
      el("strong", { text: "Location not shared yet" }),
      el("p", { class: "hint", text: "Enable GPS and check in to show your current journey location." }),
    ]));
    return null;
  }
  const map = createBaseMap(key, container, [startLat, startLng], 13);
  if (!map) return null;

  const points = [[startLat, startLng]];
  window.L.circleMarker([startLat, startLng], {
    radius: 9,
    color: "#FFFFFF",
    weight: 3,
    fillColor: "#172B50",
    fillOpacity: 1,
  })
    .bindPopup(el("div", { class: "map-popup" }, [
      el("h4", { text: "Current / last checked-in location" }),
      el("p", { text: journey?.start_label || "Karachi" }),
    ]))
    .addTo(map);

  if (journey?.dest_lat && journey?.dest_lng) {
    points.push([journey.dest_lat, journey.dest_lng]);
    window.L.circleMarker([journey.dest_lat, journey.dest_lng], {
      radius: 9,
      color: "#FFFFFF",
      weight: 3,
      fillColor: "#2E7D5B",
      fillOpacity: 1,
    })
      .bindPopup(el("div", { class: "map-popup" }, [
        el("h4", { text: journey.destination_label }),
        el("p", { text: "Destination" }),
      ]))
      .addTo(map);
  }

  if (points.length === 2) {
    window.L.polyline(points, { color: "#172B50", weight: 3, dashArray: "6 6" }).addTo(map);
    map.fitBounds(points, { padding: [36, 36] });
  }
  return map;
}

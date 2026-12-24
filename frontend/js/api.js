// REST API client for the Gethelp FastAPI backend.

async function request(path, options = {}) {
  const opts = {
    headers: { ...(options.headers || {}) },
    ...options,
  };
  if (opts.body && !(opts.body instanceof FormData) && typeof opts.body !== "string") {
    opts.headers["Content-Type"] = "application/json";
    opts.body = JSON.stringify(opts.body);
  }

  const res = await fetch(path, opts);
  let data = null;
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) {
    data = await res.json();
  } else {
    const txt = await res.text();
    data = { detail: txt };
  }

  if (!res.ok) {
    const msg = (data && (data.detail || data.message)) || `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return data;
}

export const api = {
  health: () => request("/api/health"),
  directory: () => request("/api/directory"),
  weatherAlerts: (lat, lng) => {
    const q = new URLSearchParams();
    if (lat !== null && lat !== undefined) q.set("lat", String(lat));
    if (lng !== null && lng !== undefined) q.set("lng", String(lng));
    const qs = q.toString();
    return request(`/api/alerts/weather${qs ? `?${qs}` : ""}`);
  },
  getProfile: () => request("/api/profile"),
  updateProfile: (payload) => request("/api/profile", { method: "PATCH", body: payload }),
  deleteUserData: () => request("/api/profile/data", { method: "DELETE" }),

  listContacts: () => request("/api/contacts"),
  createContact: (payload) => request("/api/contacts", { method: "POST", body: payload }),
  updateContact: (id, payload) => request(`/api/contacts/${encodeURIComponent(id)}`, { method: "PATCH", body: payload }),
  deleteContact: (id) => request(`/api/contacts/${encodeURIComponent(id)}`, { method: "DELETE" }),

  listReports: ({ group, status, mine } = {}) => {
    const q = new URLSearchParams();
    if (group && group !== "all") q.set("group", group);
    if (status && status !== "all") q.set("status", status);
    if (mine) q.set("mine", "true");
    const qs = q.toString();
    return request(`/api/reports${qs ? `?${qs}` : ""}`);
  },
  getReport: (id) => request(`/api/reports/${encodeURIComponent(id)}`),
  createReport: (payload) => request("/api/reports", { method: "POST", body: payload }),
  patchReport: (id, payload) => request(`/api/reports/${encodeURIComponent(id)}`, { method: "PATCH", body: payload }),
  confirmReport: (id, action = "confirm", note = "") =>
    request(`/api/reports/${encodeURIComponent(id)}/confirm`, { method: "POST", body: { action, note } }),
  deleteReport: (id) => request(`/api/reports/${encodeURIComponent(id)}`, { method: "DELETE" }),

  uploadPhoto: (file) => {
    const fd = new FormData();
    fd.append("file", file);
    return request("/api/uploads", { method: "POST", body: fd });
  },

  listEmergencies: () => request("/api/emergency"),
  createEmergency: (payload) => request("/api/emergency", { method: "POST", body: payload }),
  updateEmergency: (id, payload) => request(`/api/emergency/${encodeURIComponent(id)}`, { method: "PATCH", body: payload }),

  listJourneys: () => request("/api/journeys"),
  createJourney: (payload) => request("/api/journeys", { method: "POST", body: payload }),
  updateJourney: (id, payload) => request(`/api/journeys/${encodeURIComponent(id)}`, { method: "PATCH", body: payload }),
  checkinJourney: (id, payload = {}) => request(`/api/journeys/${encodeURIComponent(id)}/checkin`, { method: "POST", body: payload }),
  getSharedJourney: (token) => request(`/api/journeys/share/${encodeURIComponent(token)}`),

  nearbyPlaces: (category = "all", lat = null, lng = null) => {
    const q = new URLSearchParams();
    if (category && category !== "all") q.set("category", category);
    if (lat !== null && lat !== undefined) q.set("lat", String(lat));
    if (lng !== null && lng !== undefined) q.set("lng", String(lng));
    const qs = q.toString();
    return request(`/api/places/nearby${qs ? `?${qs}` : ""}`);
  },

  aiParseReport: (transcript, locationLabel = "") =>
    request("/api/ai/parse-report", {
      method: "POST",
      body: { transcript, location_label: locationLabel },
    }),
  aiSpeakHelpMessage: async (text) => {
    const res = await fetch("/api/ai/speak-help-message", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ text }),
    });
    if (!res.ok) {
      let message = `Speech generation failed (${res.status}).`;
      try { message = (await res.json()).detail || message; } catch (_) { /* Keep status message. */ }
      throw new Error(message);
    }
    return res.blob();
  },
};

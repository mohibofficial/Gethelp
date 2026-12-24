// Shared state, domain metadata, DOM helpers, and safe URL builders.

import { createIcon } from "./icons.js";

export const KARACHI_CENTER = { lat: 24.8607, lng: 67.0011 };

export const CATEGORIES = {
  open_manhole: { label: "Open manhole", color: "#C84333", group: "serious", defaultSeverity: "high" },
  exposed_wire: { label: "Exposed electrical wire", color: "#C84333", group: "flooding", defaultSeverity: "high" },
  flooded_road: { label: "Flooded road", color: "#D9772B", group: "flooding", defaultSeverity: "medium" },
  damaged_road: { label: "Damaged road", color: "#D9772B", group: "road", defaultSeverity: "medium" },
  accident: { label: "Accident", color: "#C84333", group: "road", defaultSeverity: "high" },
  broken_streetlight: { label: "Broken streetlight", color: "#C99712", group: "lighting", defaultSeverity: "medium" },
  harassment_safety: { label: "Harassment / personal safety", color: "#C84333", group: "personal", defaultSeverity: "high" },
  other: { label: "Other public hazard", color: "#D9772B", group: "road", defaultSeverity: "low" },
};

export const STATUS_BADGES = {
  PENDING: "badge-pending",
  "UNDER REVIEW": "badge-review",
  VERIFIED: "badge-verified",
  RESOLVED: "badge-resolved",
  REJECTED: "badge-rejected",
};

export const appState = {
  route: "home",
  health: null,
  profile: null,
  contacts: [],
  reports: [],
  places: [],
  journeys: [],
  emergencies: [],
  directory: { numbers: [], hospitals: [], pharmacies: [], research_references: [], notice: "" },
  weatherData: null,
  gps: { status: "idle", lat: null, lng: null, accuracy: null, error: null },
  mapFilterGroup: "all",
  reportFilterStatus: "all",
  reportsTab: "all", // all | mine | submit
  nearbyCategory: "all",
  activeSos: null,
  toastTimer: null,
};

export function getMarkerColor(report) {
  if (report.status === "RESOLVED") return "#2E7D5B"; // Green: resolved
  if (report.category === "broken_streetlight") return "#C99712"; // Yellow: lighting
  if (report.severity === "high" || ["open_manhole", "exposed_wire", "harassment_safety", "accident"].includes(report.category)) {
    return "#C84333"; // Red: serious hazard
  }
  return "#D9772B"; // Orange: infrastructure/road hazard
}

export function getCategoryLabel(cat) {
  return (CATEGORIES[cat] && CATEGORIES[cat].label) || "Other public hazard";
}

export function getStatusBadgeClass(status) {
  return STATUS_BADGES[status] || "badge-navy";
}

// Safe DOM builder — NEVER uses innerHTML for text.
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k === "class") node.className = v;
    else if (k === "text") node.textContent = String(v);
    else if (k.startsWith("on") && typeof v === "function") node.addEventListener(k.slice(2).toLowerCase(), v);
    else if (k === "checked" || k === "disabled" || k === "selected" || k === "hidden" || k === "readOnly") {
      node[k] = Boolean(v);
    } else if (k === "value") node.value = String(v);
    else node.setAttribute(k, String(v));
  }
  const list = Array.isArray(children) ? children : [children];
  for (const child of list) {
    if (child === null || child === undefined || child === false) continue;
    if (typeof child === "string" || typeof child === "number") {
      node.appendChild(document.createTextNode(String(child)));
    } else {
      node.appendChild(child);
    }
  }
  return node;
}

export function iconSpan(name, size = 16, cls = "inline-icon") {
  const s = el("span", { class: cls });
  s.appendChild(createIcon(name, size));
  return s;
}

export function clearEl(node) {
  while (node && node.firstChild) node.removeChild(node.firstChild);
}

export function formatRelativeTime(iso) {
  if (!iso) return "";
  const ts = new Date(iso).getTime();
  if (Number.isNaN(ts)) return "";
  const diffMin = Math.round((Date.now() - ts) / 60000);
  if (diffMin < 1) return "Just now";
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.round(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.round(diffHr / 24);
  return `${diffDays}d ago`;
}

export function formatDateTime(iso) {
  if (!iso) return "—";
  try {
    return new Date(iso).toLocaleString("en-PK", {
      month: "short",
      day: "numeric",
      hour: "2-digit",
      minute: "2-digit",
    });
  } catch {
    return String(iso);
  }
}

export function formatMMSS(totalSec) {
  const s = Math.max(0, Math.floor(totalSec));
  const m = Math.floor(s / 60);
  const r = s % 60;
  return `${String(m).padStart(2, "0")}:${String(r).padStart(2, "0")}`;
}

export function buildWhatsAppUrl(phoneIntl, text) {
  const clean = String(phoneIntl || "").replace(/\D/g, "");
  return `https://wa.me/${clean}?text=${encodeURIComponent(text || "")}`;
}

export function buildSmsUrl(phones, text) {
  const list = (Array.isArray(phones) ? phones : [phones])
    .map((p) => String(p || "").replace(/[^\d+]/g, ""))
    .filter(Boolean);
  return `sms:${list.join(",")}?body=${encodeURIComponent(text || "")}`;
}

export function getActiveJourney() {
  return appState.journeys.find((j) => ["ACTIVE", "CHECKIN_DUE", "MISSED"].includes(j.status)) || null;
}

export function showToast(message, type = "info") {
  const root = document.getElementById("toast-root");
  if (!root) return;
  const node = el("div", { class: `toast${type === "error" ? " is-error" : type === "success" ? " is-success" : ""}`, text: message });
  root.appendChild(node);
  setTimeout(() => {
    if (node.parentNode) node.parentNode.removeChild(node);
  }, 3600);
}

export function copyText(text) {
  if (navigator.clipboard && navigator.clipboard.writeText) {
    navigator.clipboard.writeText(text).then(
      () => showToast("Copied to clipboard.", "success"),
      () => fallbackCopy(text)
    );
  } else {
    fallbackCopy(text);
  }
}

function fallbackCopy(text) {
  try {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    const ok = document.execCommand("copy");
    document.body.removeChild(ta);
    showToast(ok ? "Copied to clipboard." : "Copy manually from the text box.", ok ? "success" : "error");
  } catch {
    showToast("Copy manually from the text box.", "error");
  }
}

export function openModal({ title, bodyNodes, footerNodes }) {
  const backdrop = document.getElementById("modal-root");
  document.getElementById("modal-title").textContent = title || "";
  const body = document.getElementById("modal-body");
  const footer = document.getElementById("modal-footer");
  clearEl(body);
  clearEl(footer);
  (Array.isArray(bodyNodes) ? bodyNodes : [bodyNodes]).filter(Boolean).forEach((n) => body.appendChild(n));
  (Array.isArray(footerNodes) ? footerNodes : [footerNodes]).filter(Boolean).forEach((n) => footer.appendChild(n));
  backdrop.hidden = false;
}

export function closeModal() {
  document.getElementById("modal-root").hidden = true;
}

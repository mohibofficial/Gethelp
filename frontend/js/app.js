// Gethelp main frontend entrypoint & hash router.

import { api } from "./api.js";
import { hydrateStaticIcons } from "./icons.js";
import { destroyAllMaps } from "./map.js";
import { mountSosView } from "./sos.js";
import {
  appState,
  clearEl,
  closeModal,
  getActiveJourney,
  showToast,
} from "./state.js";
import {
  mountAlertsView,
  mountDirectoryView,
  mountHomeView,
  mountJourneyView,
  mountMapView,
  mountNearbyView,
  mountProfileView,
  mountReportsView,
} from "./views.js";

let activeCleanup = null;

const VALID_ROUTES = new Set([
  "home",
  "sos",
  "map",
  "journey",
  "reports",
  "nearby",
  "alerts",
  "directory",
  "profile",
]);

function updateHeaderAndNav() {
  const avatar = document.getElementById("topbar-avatar");
  if (appState.profile?.avatar_initials) {
    avatar.textContent = appState.profile.avatar_initials;
  }

  document.querySelectorAll("[data-nav]").forEach((link) => {
    const target = link.getAttribute("data-nav");
    if (link.classList.contains("nav-item") || link.classList.contains("bottom-nav-item")) {
      link.classList.toggle("is-active", target === appState.route);
    }
  });
}

function updateJourneyStrip() {
  const strip = document.getElementById("active-journey-strip");
  const active = getActiveJourney();
  if (!active) {
    strip.hidden = true;
    return;
  }
  strip.hidden = false;
  document.getElementById("active-journey-text").textContent =
    `${active.status === "MISSED" ? "Check-in missed · " : "Safe journey · "}To ${active.destination_label}`;
}

function updateOnlineStrip() {
  const offline = typeof navigator.onLine === "boolean" && !navigator.onLine;
  document.getElementById("offline-strip").hidden = !offline;
}

async function refreshAllData() {
  const names = ["health", "profile", "contacts", "reports", "nearby help", "journeys", "SOS history", "directory", "weather"];
  const results = await Promise.allSettled([
    api.health(),
    api.getProfile(),
    api.listContacts(),
    api.listReports(),
    api.nearbyPlaces("all", appState.gps.lat, appState.gps.lng),
    api.listJourneys(),
    api.listEmergencies(),
    api.directory(),
    api.weatherAlerts(appState.gps.lat, appState.gps.lng),
  ]);
  const stateKeys = ["health", "profile", "contacts", "reports", "places", "journeys", "emergencies", "directory", "weatherData"];
  results.forEach((result, i) => {
    if (result.status === "fulfilled") appState[stateKeys[i]] = result.value;
  });
  const failed = results.flatMap((result, i) => result.status === "rejected" ? [names[i]] : []);
  if (failed.length) showToast(`Could not refresh ${failed.join(", ")}. Other sections are still available.`, "error");
  updateHeaderAndNav();
  updateJourneyStrip();
}

function requestGps(showFeedback = false) {
  return new Promise((resolve) => {
    if (!navigator.geolocation) {
      appState.gps.status = "error";
      appState.gps.error = "not supported";
      updateHeaderAndNav();
      if (showFeedback) showToast("Geolocation is not supported in this browser.", "error");
      resolve(false);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        appState.gps = {
          status: "ready",
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: Math.round(pos.coords.accuracy || 0),
          error: null,
        };
        updateHeaderAndNav();
        if (showFeedback) showToast("GPS location updated.", "success");
        try {
          appState.places = await api.nearbyPlaces("all", appState.gps.lat, appState.gps.lng);
        } catch {}
        resolve(true);
      },
      (err) => {
        appState.gps.status = "error";
        appState.gps.error = err.code === 1 ? "permission denied" : err.code === 3 ? "timed out" : "unavailable";
        updateHeaderAndNav();
        if (showFeedback) showToast(`GPS ${appState.gps.error}. Manual location mode is available.`, "error");
        resolve(false);
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 15000 }
    );
  });
}

async function handleReportAction(reportId, action) {
  try {
    await api.confirmReport(reportId, action);
    await refreshAllData();
    showToast(
      action === "fixed" ? "Recorded fixed vote for this report." : "Confirmed hazard still exists.",
      "success"
    );
    if (["home", "map"].includes(appState.route)) {
      renderCurrentRoute();
    }
  } catch (err) {
    showToast(err.message, "error");
  }
}

function navigate(routeName) {
  const clean = VALID_ROUTES.has(routeName) ? routeName : "home";
  appState.route = clean;
  if (window.location.hash !== `#${clean}`) {
    window.history.pushState(null, "", `#${clean}`);
  }
  renderCurrentRoute();
}

function renderCurrentRoute() {
  if (typeof activeCleanup === "function") {
    try { activeCleanup(); } catch {}
    activeCleanup = null;
  }
  destroyAllMaps();
  const root = document.getElementById("view-root");
  clearEl(root);
  updateHeaderAndNav();
  updateJourneyStrip();

  const ctx = {
    navigate,
    requestGps,
    onRefreshData: refreshAllData,
    onReportAction: handleReportAction,
    onJourneyBarUpdate: updateJourneyStrip,
  };

  switch (appState.route) {
    case "sos":
      activeCleanup = mountSosView(root, ctx);
      break;
    case "map":
      mountMapView(root, ctx);
      break;
    case "journey":
      activeCleanup = mountJourneyView(root, ctx);
      break;
    case "reports":
      mountReportsView(root, ctx);
      break;
    case "nearby":
      mountNearbyView(root, ctx);
      break;
    case "alerts":
      mountAlertsView(root);
      break;
    case "directory":
      mountDirectoryView(root);
      break;
    case "profile":
      mountProfileView(root, ctx);
      break;
    case "home":
    default:
      mountHomeView(root, ctx);
      break;
  }
  window.scrollTo({ top: 0, behavior: "auto" });
}

function wireShellEvents() {
  document.addEventListener("click", (e) => {
    const link = e.target.closest("[data-nav]");
    if (!link) return;
    e.preventDefault();
    navigate(link.getAttribute("data-nav"));
  });

  document.getElementById("topbar-gps-btn").addEventListener("click", async () => {
    await requestGps(true);
    if (["home", "map", "nearby", "sos"].includes(appState.route)) {
      renderCurrentRoute();
    }
  });

  document.getElementById("active-journey-open").addEventListener("click", () => navigate("journey"));
  document.getElementById("active-journey-checkin-btn").addEventListener("click", async () => {
    const active = getActiveJourney();
    if (!active) return;
    try {
      await api.checkinJourney(active.id, {});
      await refreshAllData();
      showToast("Checked in! Timer reset.", "success");
      if (appState.route === "journey") renderCurrentRoute();
    } catch (err) {
      showToast(err.message, "error");
    }
  });

  document.getElementById("modal-close-btn").addEventListener("click", closeModal);
  document.getElementById("modal-root").addEventListener("click", (e) => {
    if (e.target.id === "modal-root") closeModal();
  });
  document.addEventListener("keydown", (e) => {
    if (e.key === "Escape") closeModal();
  });

  window.addEventListener("hashchange", () => {
    const h = window.location.hash.replace(/^#/, "");
    appState.route = VALID_ROUTES.has(h) ? h : "home";
    renderCurrentRoute();
  });

  window.addEventListener("online", updateOnlineStrip);
  window.addEventListener("offline", updateOnlineStrip);
}

async function init() {
  hydrateStaticIcons(document);
  wireShellEvents();
  updateOnlineStrip();

  const initialHash = window.location.hash.replace(/^#/, "");
  if (VALID_ROUTES.has(initialHash)) {
    appState.route = initialHash;
  }

  await refreshAllData();
  renderCurrentRoute();
}

init();

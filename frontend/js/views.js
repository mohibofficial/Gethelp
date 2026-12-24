// View renderers for Gethelp: Home, Map, Journey, Reports (+AI Voice), Nearby, Alerts, Directory, Profile.

import { api } from "./api.js";
import { renderJourneyMap, renderPickerMap, renderSafetyMap } from "./map.js";
import {
  CATEGORIES,
  KARACHI_CENTER,
  appState,
  buildWhatsAppUrl,
  clearEl,
  copyText,
  el,
  formatDateTime,
  formatMMSS,
  formatRelativeTime,
  getActiveJourney,
  getCategoryLabel,
  getMarkerColor,
  getStatusBadgeClass,
  iconSpan,
  openModal,
  closeModal,
  showToast,
} from "./state.js";

function renderLegend() {
  return el("div", { class: "map-legend" }, [
    legendItem("#C84333", "Serious hazard"),
    legendItem("#D9772B", "Road / infrastructure"),
    legendItem("#C99712", "Poor lighting"),
    legendItem("#2D6A9F", "Helpful place"),
    legendItem("#2E7D5B", "Resolved"),
  ]);
}

function legendItem(color, text) {
  const dot = el("span", { class: "pin-dot", style: `background:${color}` });
  return el("span", { class: "legend-item" }, [dot, text]);
}

// =========================================================================
// 1. HOME DASHBOARD
// =========================================================================

export function mountHomeView(root, { navigate, requestGps, onReportAction }) {
  const wrap = el("div", { class: "stack" });

  // Prominent SOS Hero
  const gpsReady = appState.gps.lat !== null && appState.gps.lng !== null;
  const gpsDotCls = gpsReady ? "gps-dot is-ready" : appState.gps.status === "error" ? "gps-dot is-error" : "gps-dot";
  const gpsText = gpsReady
    ? `GPS ready: ${appState.gps.lat.toFixed(4)}, ${appState.gps.lng.toFixed(4)} (+/-${appState.gps.accuracy || 0} m)`
    : appState.gps.status === "error"
      ? `GPS unavailable (${appState.gps.error || "permission denied"}) — manual mode available`
      : "Location not enabled yet — click Locate to enable GPS";

  const hero = el("section", { class: "sos-hero-card" }, [
    el("div", { class: "sos-hero-copy" }, [
      el("span", { class: "sos-hero-eyebrow" }, [iconSpan("shield", 14), "KARACHI PERSONAL SAFETY"]),
      el("h2", { text: "Stay prepared across Karachi." }),
      el("p", {
        text: "Alert your trusted contacts, share your commute, check community hazards, and reach emergency numbers quickly.",
      }),
      el("button", {
        type: "button",
        class: "gps-chip",
        style: "cursor:pointer",
        onclick: () => requestGps(true),
      }, [
        el("span", { class: gpsDotCls }),
        el("span", { text: gpsText }),
      ]),
    ]),
    el("button", {
      type: "button",
      class: "sos-big-btn",
      onclick: () => navigate("sos"),
    }, [
      iconSpan("alert-triangle", 26),
      el("strong", { text: "NEED HELP?" }),
      el("span", { text: "Open Emergency SOS" }),
    ]),
  ]);
  wrap.appendChild(hero);

  // Quick Actions
  const qaGrid = el("section", { class: "grid-4" }, [
    quickAction("Start Safe Journey", "Share check-ins with contacts", "navigation", "", () => navigate("journey")),
    quickAction("Report a Hazard", "Manholes, wires, flooding", "camera", "coral", () => {
      appState.reportsTab = "submit";
      navigate("reports");
    }),
    quickAction("Find Nearby Help", "Live hospitals, police & rescue", "map-pin", "blue", () => navigate("nearby")),
    quickAction("Emergency Contacts", `${appState.contacts.length} saved contact(s)`, "users", "mustard", () => navigate("profile")),
  ]);
  wrap.appendChild(qaGrid);

  // Main 2-column dashboard body
  const grid = el("div", { class: "home-grid" });

  // Left: Safety Map Preview + Emergency Numbers
  const left = el("div", { class: "stack" });

  const mapHost = el("div", { class: "leaflet-host" });
  const mapCard = el("section", { class: "card", style: "padding:0;overflow:hidden" }, [
    el("div", { class: "row-between", style: "padding:14px 16px;border-bottom:1px solid #E9E6DE" }, [
      el("div", {}, [
        el("h3", { class: "card-title", text: "Safety Map Preview" }),
        el("p", { class: "card-desc", text: "Community hazard reports around Karachi." }),
      ]),
      el("button", { type: "button", class: "btn btn-navy btn-xs", text: "Open Map", onclick: () => navigate("map") }),
    ]),
    el("div", { class: "map-box map-preview", style: "border:0;border-radius:0" }, [mapHost]),
    renderLegend(),
  ]);
  left.appendChild(mapCard);

  // Priority emergency numbers: Police 15, Rescue 1122, Edhi 115, Fire Brigade 16
  const priorityNums = (appState.directory.numbers || []).filter((n) => n.priority);
  const helplinesCard = el("section", { class: "card" }, [
    el("div", { class: "card-head" }, [
      el("div", {}, [
        el("h3", { class: "card-title", text: "Emergency Numbers" }),
        el("p", { class: "card-desc", text: "Direct phone dial links — work without internet." }),
      ]),
      el("button", { type: "button", class: "btn btn-outline btn-xs", text: "Full directory", onclick: () => navigate("directory") }),
    ]),
    el("div", { class: "helpline-mini-grid" }, priorityNums.map((item) =>
      el("a", { href: `tel:${item.number}`, class: "helpline-tile" }, [
        el("div", {}, [
          el("strong", { text: item.name }),
          el("small", { text: item.category }),
        ]),
        el("span", { class: "helpline-num tabular", text: item.number }),
      ])
    )),
  ]);
  left.appendChild(helplinesCard);

  // Right: Community Alerts + Rain link
  const right = el("div", { class: "stack" });
  const recentReports = appState.reports.slice(0, 5);
  const alertsCard = el("section", { class: "card" }, [
    el("div", { class: "card-head" }, [
      el("div", {}, [
        el("h3", { class: "card-title", text: "Community Alerts" }),
        el("p", { class: "card-desc", text: "Recently logged reports & verification statuses." }),
      ]),
      el("button", {
        type: "button",
        class: "btn btn-outline btn-xs",
        text: "All reports",
        onclick: () => {
          appState.reportsTab = "all";
          navigate("reports");
        },
      }),
    ]),
  ]);

  if (!recentReports.length) {
    alertsCard.appendChild(
      el("div", { class: "empty-state" }, [
        el("strong", { text: "No alerts yet" }),
        el("p", { text: "Submit the first hazard report to inform your community." }),
      ])
    );
  } else {
    const list = el("div");
    for (const r of recentReports) {
      list.appendChild(
        el("div", { class: "alert-row" }, [
          el("span", { class: "alert-dot", style: `background:${getMarkerColor(r)}` }),
          el("div", { class: "alert-main" }, [
            el("div", { class: "alert-title", text: r.title }),
            el("div", { class: "alert-meta", text: `${r.location_label} · ${formatRelativeTime(r.created_at)}` }),
            el("div", { class: "row", style: "margin-top:5px;gap:5px" }, [
              el("span", { class: `badge ${getStatusBadgeClass(r.status)}`, text: r.status }),
            ]),
          ]),
        ])
      );
    }
    alertsCard.appendChild(list);
  }
  right.appendChild(alertsCard);

  right.appendChild(
    el("div", { class: "card card-sage stack-sm" }, [
      el("div", { class: "row", style: "gap:8px" }, [
        iconSpan("cloud-rain", 18),
        el("strong", { style: "color:#172B50", text: "Rain & Monsoon Hazard Watch" }),
      ]),
      el("p", {
        class: "hint",
        style: "color:#2B3E50",
        text: "Review community-reported flooding, open drains, and exposed electrical wires before commuting.",
      }),
      el("button", { type: "button", class: "btn btn-navy btn-sm", text: "View rain alerts", onclick: () => navigate("alerts") }),
    ])
  );

  grid.appendChild(left);
  grid.appendChild(right);
  wrap.appendChild(grid);
  root.appendChild(wrap);

  setTimeout(() => {
    renderSafetyMap("home-preview", mapHost, {
      reports: appState.reports,
      places: appState.places.slice(0, 6),
      zoom: 12,
      onReportAction,
    });
  }, 40);
}

function quickAction(title, sub, iconName, colorCls, onclick) {
  const iconBox = el("span", { class: `qa-icon ${colorCls}` }, [iconSpan(iconName, 18)]);
  return el("button", { type: "button", class: "quick-action", onclick }, [
    iconBox,
    el("strong", { text: title }),
    el("small", { text: sub }),
  ]);
}

// =========================================================================
// 2. SAFETY MAP
// =========================================================================

export function mountMapView(root, { navigate, requestGps, onReportAction }) {
  const filters = [
    { id: "all", label: "All" },
    { id: "serious", label: "Serious hazards" },
    { id: "road", label: "Road problems" },
    { id: "flooding", label: "Flooding" },
    { id: "lighting", label: "Lighting" },
    { id: "personal", label: "Personal safety" },
    { id: "resolved", label: "Resolved" },
  ];

  const wrap = el("div", { class: "stack" });
  wrap.appendChild(
    el("div", { class: "page-header" }, [
      el("div", {}, [
        el("h2", { class: "page-title", text: "Karachi Safety Map" }),
        el("p", {
          class: "page-subtitle",
          text: "Interactive community hazard map powered by Leaflet and OpenStreetMap. No fake heatmaps or unverified claims.",
        }),
      ]),
      el("div", { class: "row" }, [
        el("button", { type: "button", class: "btn btn-outline btn-sm", onclick: () => requestGps(true) }, [
          iconSpan("locate", 15),
          "Center GPS",
        ]),
        el("button", {
          type: "button",
          class: "btn btn-coral btn-sm",
          onclick: () => {
            appState.reportsTab = "submit";
            navigate("reports");
          },
        }, [iconSpan("plus", 15), "Report hazard"]),
      ]),
    ])
  );

  wrap.appendChild(
    el("div", { class: "notice notice-info" }, [
      iconSpan("info", 16),
      el("span", {
        text: "Reports are community submissions. No marker does not mean an area is safe.",
      }),
    ])
  );

  const filterBar = el("div", { class: "filter-bar" });
  const mapHost = el("div", { class: "leaflet-host" });
  const countEl = el("span", { class: "hint" });

  function filterReports() {
    const g = appState.mapFilterGroup;
    return appState.reports.filter((r) => {
      if (g === "all") return true;
      if (g === "serious") return r.severity === "high" && r.status !== "RESOLVED";
      if (g === "road") return ["open_manhole", "damaged_road", "accident"].includes(r.category) && r.status !== "RESOLVED";
      if (g === "flooding") return ["flooded_road", "exposed_wire"].includes(r.category) && r.status !== "RESOLVED";
      if (g === "lighting") return r.category === "broken_streetlight" && r.status !== "RESOLVED";
      if (g === "personal") return r.category === "harassment_safety" && r.status !== "RESOLVED";
      if (g === "resolved") return r.status === "RESOLVED";
      return true;
    });
  }

  function refreshMap() {
    clearEl(filterBar);
    for (const f of filters) {
      filterBar.appendChild(
        el("button", {
          type: "button",
          class: `chip${appState.mapFilterGroup === f.id ? " is-active" : ""}`,
          text: f.label,
          onclick: () => {
            appState.mapFilterGroup = f.id;
            refreshMap();
          },
        })
      );
    }
    const visible = filterReports();
    countEl.textContent = `Showing ${visible.length} hazard report(s) and ${appState.places.length} helpful place pin(s).`;
    renderSafetyMap("full-safety-map", mapHost, {
      reports: visible,
      places: appState.places,
      zoom: 12,
      onReportAction,
    });
  }

  wrap.appendChild(filterBar);
  wrap.appendChild(
    el("div", { class: "card", style: "padding:0;overflow:hidden" }, [
      el("div", { class: "map-box map-full", style: "border:0;border-radius:0" }, [mapHost]),
      el("div", { class: "row-between", style: "padding:8px 14px;border-top:1px solid #E9E6DE;background:#FAF9F6" }, [
        countEl,
      ]),
      renderLegend(),
    ])
  );

  root.appendChild(wrap);
  setTimeout(refreshMap, 40);
}

// =========================================================================
// 3. SAFE JOURNEY
// =========================================================================

export function mountJourneyView(root, { requestGps, onRefreshData, onJourneyBarUpdate }) {
  let journeyInterval = null;
  const wrap = el("div", { class: "stack" });

  wrap.appendChild(
    el("div", { class: "page-header" }, [
      el("div", {}, [
        el("h2", { class: "page-title", text: "Safe Journey" }),
        el("p", {
          class: "page-subtitle",
          text: "Track scheduled check-ins and prepare a share link for trusted contacts. You choose when to send it; sharing stops when you end the journey.",
        }),
      ]),
    ])
  );

  const body = el("div", { class: "stack" });
  wrap.appendChild(body);
  root.appendChild(wrap);

  function cleanup() {
    if (journeyInterval) {
      clearInterval(journeyInterval);
      journeyInterval = null;
    }
  }

  function render() {
    cleanup();
    clearEl(body);
    onJourneyBarUpdate();

    const active = getActiveJourney();
    if (active) {
      renderActiveJourney(active);
    } else {
      renderStartForm();
    }
    renderHistory();
  }

  function renderActiveJourney(j) {
    const mapHost = el("div", { class: "leaflet-host" });
    const elapsedEl = el("strong", { class: "tabular", text: "00:00" });
    const nextEl = el("strong", { class: "tabular", text: "15:00" });
    const statusBadgeCls =
      j.status === "MISSED" ? "badge-verified" : j.status === "CHECKIN_DUE" ? "badge-pending" : "badge-resolved";

    const selectedContacts = appState.contacts.filter((c) => j.contact_ids.includes(c.id));
    const shareUrl = `${window.location.origin}/api/journeys/share/${j.share_token}`;

    if (j.status === "MISSED") {
      body.appendChild(
        el("div", { class: "notice notice-danger" }, [
          iconSpan("alert-triangle", 18),
          el("div", {}, [
            el("strong", { text: "Check-in missed. " }),
            "You can still respond below. If notifying contacts, state clearly that a check-in was missed — NOT that an emergency is confirmed.",
          ]),
        ])
      );
    } else if (j.status === "CHECKIN_DUE") {
      body.appendChild(
        el("div", { class: "notice notice-warning" }, [
          iconSpan("clock", 18),
          el("span", { text: "Check-in is due. Please confirm you are okay within the grace period." }),
        ])
      );
    }

    const activeCard = el("div", { class: "card stack" }, [
      el("div", { class: "row-between" }, [
        el("div", {}, [
          el("div", { class: "row", style: "gap:6px;margin-bottom:4px" }, [
            el("span", { class: `badge ${statusBadgeCls}`, text: j.status }),
          ]),
          el("h3", { class: "card-title", text: `Heading to: ${j.destination_label}` }),
          el("p", { class: "card-desc", text: `From: ${j.start_label}` }),
        ]),
        el("button", {
          type: "button",
          class: "btn btn-outline btn-xs",
          text: "Copy share link",
          onclick: () => copyText(shareUrl),
        }),
      ]),
      el("div", { class: "metric-grid" }, [
        el("div", { class: "metric-box" }, [el("small", { text: "Elapsed" }), elapsedEl]),
        el("div", { class: "metric-box" }, [el("small", { text: "Next check-in" }), nextEl]),
        el("div", { class: "metric-box" }, [
          el("small", { text: "Grace period" }),
          el("strong", { class: "tabular", text: `${j.grace_period_min} min` }),
        ]),
      ]),
      el("div", { class: "map-box map-journey" }, [mapHost]),
      el("div", { class: "grid-2" }, [
        el("button", {
          type: "button",
          class: "btn btn-navy btn-lg",
          onclick: async () => {
            try {
              await api.checkinJourney(j.id, {
                current_lat: appState.gps.lat ?? undefined,
                current_lng: appState.gps.lng ?? undefined,
              });
              await onRefreshData();
              showToast("Checked in! Timer reset.", "success");
              render();
            } catch (err) {
              showToast(err.message, "error");
            }
          },
        }, [iconSpan("check-circle", 16), "Check in now"]),
        el("button", {
          type: "button",
          class: "btn btn-sage btn-lg",
          onclick: async () => {
            try {
              await api.updateJourney(j.id, { status: "COMPLETED" });
              await onRefreshData();
              showToast("Journey ended. Location sharing stopped.", "success");
              render();
            } catch (err) {
              showToast(err.message, "error");
            }
          },
        }, "End journey safely"),
      ]),
      el("div", { class: "row-between", style: "padding-top:8px;border-top:1px solid #E9E6DE" }, [
        el("span", {
          class: "hint",
          text: `Selected contacts: ${selectedContacts.length ? selectedContacts.map((c) => c.name).join(", ") : "None selected"}`,
        }),
        j.status !== "MISSED"
          ? el("button", {
              type: "button",
              class: "btn btn-outline btn-xs",
              text: "Preview missed check-in",
              onclick: async () => {
                try {
                  await api.updateJourney(j.id, { status: "MISSED" });
                  await onRefreshData();
                  render();
                } catch (err) {
                  showToast(err.message, "error");
                }
              },
            })
          : null,
      ]),
    ]);

    if (selectedContacts.length) {
      const msg =
        j.status === "MISSED"
          ? `Gethelp notice: Check-in missed during journey to ${j.destination_label}. This does NOT confirm an emergency — please call or message me to verify. Shared status: ${shareUrl}`
          : `I am on a Gethelp Safe Journey to ${j.destination_label}. Track check-in status (expires when journey ends): ${shareUrl}`;
      const shareRow = el("div", { class: "row" });
      for (const c of selectedContacts) {
        shareRow.appendChild(
          el("a", {
            class: "btn btn-whatsapp btn-sm",
            href: buildWhatsAppUrl(c.phone_intl, msg),
            target: "_blank",
            rel: "noopener noreferrer",
            text: `WhatsApp ${c.name}`,
          })
        );
      }
      activeCard.appendChild(shareRow);
    }

    body.appendChild(activeCard);

    function tick() {
      const started = new Date(j.started_at).getTime();
      const due = new Date(j.next_checkin_at).getTime();
      elapsedEl.textContent = formatMMSS((Date.now() - started) / 1000);
      const diff = (due - Date.now()) / 1000;
      nextEl.textContent = diff > 0 ? formatMMSS(diff) : "DUE";
    }
    tick();
    journeyInterval = setInterval(tick, 1000);
    setTimeout(() => renderJourneyMap("journey-live-map", mapHost, j), 40);
  }

  function renderStartForm() {
    let dest = "University Road / Home";
  let startLabel = appState.profile?.home_area || "Current location";
    let intervalMin = 15;
    let graceMin = 5;
    const pickedIds = new Set(appState.contacts.filter((c) => c.receive_journey_alerts).map((c) => c.id));

    const form = el("form", {
      class: "card stack",
      onsubmit: async (e) => {
        e.preventDefault();
        if (dest.trim().length < 2) {
          showToast("Enter a destination name.", "error");
          return;
        }
        try {
          await api.createJourney({
            destination_label: dest.trim(),
            start_label: startLabel.trim() || "Current location",
            start_lat: appState.gps.lat,
            start_lng: appState.gps.lng,
            // A typed destination has no verified coordinates, so keep it label-only.
            dest_lat: null,
            dest_lng: null,
            contact_ids: Array.from(pickedIds),
            checkin_interval_min: Number(intervalMin) || 15,
            grace_period_min: Number(graceMin) || 5,
          });
          await onRefreshData();
          showToast("Safe journey started.", "success");
          render();
        } catch (err) {
          showToast(err.message, "error");
        }
      },
    }, [
      el("div", { class: "card-head" }, [
        el("div", {}, [
          el("h3", { class: "card-title", text: "Start a new journey" }),
          el("p", { class: "card-desc", text: "We only share your location status with your explicit start action and stop when you end the trip." }),
        ]),
        el("button", {
          type: "button",
          class: "btn btn-outline btn-xs",
          onclick: () => requestGps(true),
        }, [iconSpan("locate", 14), "Update GPS"]),
      ]),
      el("div", { class: "grid-2" }, [
        el("div", { class: "field" }, [
          el("label", { class: "label", for: "j-dest", text: "Destination" }),
          el("input", {
            id: "j-dest",
            class: "input",
            type: "text",
            required: true,
            value: dest,
            placeholder: "e.g., Clifton Block 4",
            oninput: (e) => { dest = e.target.value; },
          }),
        ]),
        el("div", { class: "field" }, [
          el("label", { class: "label", for: "j-start", text: "Starting point" }),
          el("input", {
            id: "j-start",
            class: "input",
            type: "text",
            value: startLabel,
            oninput: (e) => { startLabel = e.target.value; },
          }),
        ]),
      ]),
      el("div", { class: "grid-2" }, [
        el("div", { class: "field" }, [
          el("label", { class: "label", for: "j-interval", text: "Check-in interval (minutes)" }),
          el("select", {
            id: "j-interval",
            class: "select",
            onchange: (e) => { intervalMin = Number(e.target.value); },
          }, [5, 10, 15, 30, 45, 60].map((m) =>
            el("option", { value: m, text: `Every ${m} minutes`, selected: m === intervalMin })
          )),
        ]),
        el("div", { class: "field" }, [
          el("label", { class: "label", for: "j-grace", text: "Grace period before missed status" }),
          el("select", {
            id: "j-grace",
            class: "select",
            onchange: (e) => { graceMin = Number(e.target.value); },
          }, [2, 5, 10, 15].map((m) =>
            el("option", { value: m, text: `${m} minutes`, selected: m === graceMin })
          )),
        ]),
      ]),
    ]);

    const contactGroup = el("div", { class: "field" }, [
      el("span", { class: "label", text: "Contacts to share the journey with" }),
      el("p", { class: "hint", text: "Gethelp will not send messages automatically. After starting, use a WhatsApp button to share the link." }),
    ]);
    if (!appState.contacts.length) {
      contactGroup.appendChild(el("p", { class: "hint", text: "No contacts saved yet. Add contacts in Profile & Contacts." }));
    } else {
      const cGrid = el("div", { class: "grid-2" });
      for (const c of appState.contacts) {
        cGrid.appendChild(
          el("label", { class: "checkbox-card" }, [
            el("input", {
              type: "checkbox",
              checked: pickedIds.has(c.id),
              onchange: (e) => {
                if (e.target.checked) pickedIds.add(c.id);
                else pickedIds.delete(c.id);
              },
            }),
            el("div", {}, [
              el("strong", { style: "display:block;font-size:0.84rem", text: c.name }),
              el("span", { class: "hint", text: c.relationship_label || c.phone_local }),
            ]),
          ])
        );
      }
      contactGroup.appendChild(cGrid);
    }
    form.appendChild(contactGroup);

    form.appendChild(
      el("button", { type: "submit", class: "btn btn-navy btn-lg" }, [
        iconSpan("navigation", 16),
        "Start Safe Journey",
      ])
    );

    body.appendChild(form);
  }

  function renderHistory() {
    const past = appState.journeys.filter((j) => ["COMPLETED", "CANCELLED"].includes(j.status));
    const card = el("div", { class: "card" }, [
      el("h3", { class: "card-title", text: "My Journeys" }),
    ]);
    if (!past.length) {
      card.appendChild(el("p", { class: "hint", style: "margin-top:8px", text: "No completed journeys yet." }));
    } else {
      const list = el("div", { style: "margin-top:10px" });
      for (const j of past) {
        list.appendChild(
          el("div", { class: "alert-row" }, [
            el("div", { class: "alert-main" }, [
              el("div", { class: "alert-title", text: `${j.start_label} -> ${j.destination_label}` }),
              el("div", { class: "alert-meta", text: `Started ${formatDateTime(j.started_at)}` }),
            ]),
            el("div", { class: "row", style: "gap:5px" }, [
              el("span", { class: "badge badge-resolved", text: j.status }),
            ]),
          ])
        );
      }
      card.appendChild(list);
    }
    body.appendChild(card);
  }

  render();
  return cleanup;
}

// =========================================================================
// 4. COMMUNITY REPORTS (+ AI VOICE-TO-REPORT)
// =========================================================================

export function mountReportsView(root, { requestGps, onRefreshData, onReportAction, navigate }) {
  const wrap = el("div", { class: "stack" });

  wrap.appendChild(
    el("div", { class: "page-header" }, [
      el("div", {}, [
        el("h2", { class: "page-title", text: "Community Reports" }),
        el("p", {
          class: "page-subtitle",
          text: "Report dangerous infrastructure, verify existing reports, and track moderation status. Never publish personal phone numbers or accuse individuals.",
        }),
      ]),
    ])
  );

  const tabBar = el("div", { class: "filter-bar" });
  const content = el("div", { class: "stack" });
  wrap.appendChild(tabBar);
  wrap.appendChild(content);
  root.appendChild(wrap);

  function renderTabs() {
    clearEl(tabBar);
    const tabs = [
      { id: "all", label: `All Reports (${appState.reports.length})` },
      { id: "mine", label: `My Reports (${appState.reports.filter((r) => r.submitted_by_owner).length})` },
      { id: "submit", label: "+ Report a Hazard" },
    ];
    for (const tb of tabs) {
      tabBar.appendChild(
        el("button", {
          type: "button",
          class: `chip${appState.reportsTab === tb.id ? " is-active" : ""}`,
          text: tb.label,
          onclick: () => {
            appState.reportsTab = tb.id;
            renderContent();
          },
        })
      );
    }
  }

  function renderContent() {
    renderTabs();
    clearEl(content);
    if (appState.reportsTab === "submit") {
      renderSubmitForm();
    } else {
      renderList(appState.reportsTab === "mine");
    }
  }

  function renderList(onlyMine) {
    const statusFilter = el("div", { class: "filter-bar" });
    ["all", "PENDING", "UNDER REVIEW", "VERIFIED", "RESOLVED"].forEach((st) => {
      statusFilter.appendChild(
        el("button", {
          type: "button",
          class: `chip${appState.reportFilterStatus === st ? " is-active" : ""}`,
          text: st === "all" ? "Any status" : st,
          onclick: () => {
            appState.reportFilterStatus = st;
            renderContent();
          },
        })
      );
    });
    content.appendChild(statusFilter);

    const rows = appState.reports.filter((r) => {
      if (onlyMine && !r.submitted_by_owner) return false;
      if (appState.reportFilterStatus !== "all" && r.status !== appState.reportFilterStatus) return false;
      return true;
    });

    if (!rows.length) {
      content.appendChild(
        el("div", { class: "empty-state" }, [
          el("strong", { text: onlyMine ? "You have not submitted any reports yet" : "No matching reports" }),
          el("p", { text: "Submit a new hazard report to place it on the Karachi safety map." }),
          el("button", {
            type: "button",
            class: "btn btn-coral btn-sm",
            text: "Report a Hazard",
            onclick: () => {
              appState.reportsTab = "submit";
              renderContent();
            },
          }),
        ])
      );
      return;
    }

    const grid = el("div", { class: "grid-2" });
    for (const r of rows) {
      const card = el("article", { class: "report-card" }, [
        el("div", { class: "row-between" }, [
          el("div", { class: "row", style: "gap:6px" }, [
            el("span", { class: `badge ${getStatusBadgeClass(r.status)}`, text: r.status }),
            el("span", { class: `badge badge-severity-${r.severity}`, text: r.severity.toUpperCase() }),
          ]),
          el("span", { class: "hint", text: formatRelativeTime(r.created_at) }),
        ]),
        el("h3", { class: "card-title", text: r.title }),
        el("p", { class: "hint", text: `${getCategoryLabel(r.category)} · ${r.location_label}` }),
        r.photo_url ? el("img", { src: r.photo_url, alt: r.title, class: "report-photo" }) : null,
        el("p", { class: "report-description", text: r.description || "No description provided." }),
        el("div", { class: "row-between", style: "padding-top:8px;border-top:1px solid #E9E6DE" }, [
          el("span", { class: "hint tabular", text: `${r.confirmations} confirm(s) · ${r.fixed_votes} fixed vote(s)` }),
          el("div", { class: "row", style: "gap:6px" }, [
            r.status !== "RESOLVED"
              ? el("button", {
                  type: "button",
                  class: "btn btn-outline btn-xs",
                  text: "Still exists",
                  onclick: async () => {
                    await onReportAction(r.id, "confirm");
                    renderContent();
                  },
                })
              : null,
            r.status !== "RESOLVED"
              ? el("button", {
                  type: "button",
                  class: "btn btn-sage btn-xs",
                  text: "Mark fixed",
                  onclick: async () => {
                    await onReportAction(r.id, "fixed");
                    renderContent();
                  },
                })
              : null,
            r.submitted_by_owner
              ? el("button", {
                  type: "button",
                  class: "btn btn-danger-outline btn-xs",
                  text: "Delete",
                  onclick: () => confirmDeleteReport(r),
                })
              : null,
          ]),
        ]),
      ]);

      if (r.updates && r.updates.length) {
        const tl = el("div", { class: "timeline" });
        for (const u of r.updates.slice(0, 3)) {
          tl.appendChild(
            el("div", { class: "timeline-item" }, [
              el("strong", { text: `${u.status}: ` }),
              u.note,
            ])
          );
        }
        card.appendChild(tl);
      }

      grid.appendChild(card);
    }
    content.appendChild(grid);
  }

  function confirmDeleteReport(r) {
    openModal({
      title: "Delete report?",
      bodyNodes: el("p", { class: "hint", text: `Permanently delete "${r.title}" from the database?` }),
      footerNodes: [
        el("button", { type: "button", class: "btn btn-outline btn-sm", text: "Cancel", onclick: closeModal }),
        el("button", {
          type: "button",
          class: "btn btn-coral btn-sm",
          text: "Delete",
          onclick: async () => {
            closeModal();
            try {
              await api.deleteReport(r.id);
              await onRefreshData();
              showToast("Report deleted.", "success");
              renderContent();
            } catch (err) {
              showToast(err.message, "error");
            }
          },
        }),
      ],
    });
  }

  function renderSubmitForm() {
    let lat = appState.gps.lat ?? KARACHI_CENTER.lat;
    let lng = appState.gps.lng ?? KARACHI_CENTER.lng;
    let uploadedPhotoUrl = null;
    let pickerController = null;

    const categoryEl = el("select", { class: "select", id: "rep-cat" },
      Object.entries(CATEGORIES).map(([k, v]) => el("option", { value: k, text: v.label }))
    );
    const severityEl = el("select", { class: "select", id: "rep-sev" }, [
      el("option", { value: "low", text: "Low" }),
      el("option", { value: "medium", text: "Medium", selected: true }),
      el("option", { value: "high", text: "High" }),
    ]);
    const titleEl = el("input", {
      class: "input",
      id: "rep-title",
      type: "text",
      maxLength: 120,
      required: true,
      placeholder: "e.g., Uncovered manhole near Gulshan Chowrangi",
    });
    const locEl = el("input", {
      class: "input",
      id: "rep-loc",
      type: "text",
      maxLength: 160,
      placeholder: "Area or landmark in Karachi",
    });
    const descEl = el("textarea", {
      class: "textarea",
      id: "rep-desc",
      maxLength: 600,
      placeholder: "Describe the hazard clearly. Do not include personal phone numbers or named accusations.",
    });
    const coordReadout = el("span", { class: "hint tabular", text: `Pin coordinates: ${lat.toFixed(5)}, ${lng.toFixed(5)}` });
    const photoStatus = el("span", { class: "hint", text: "Optional JPG, PNG, or WEBP (max 4 MB)." });
    const errorBox = el("div", { class: "error-text", hidden: true });

    // AI Voice-to-Report section (Gemini API with honest fallback)
    const transcriptEl = el("textarea", {
      class: "textarea",
      rows: 2,
      placeholder: "Example: There is a large open manhole outside the main market near Gulshan Chowrangi.",
    });
    const aiStatus = el("p", {
      class: "hint",
      text: appState.health?.ai_configured
        ? "Gemini API configured on server. Review AI output before submitting."
        : "Gemini API key not configured on server — speech/text stays manual unless GEMINI_API_KEY is added in .env.",
    });
    let listening = false;
    let rec = null;
    let spokenAudioUrl = "";
    const speakBtn = el("button", {
      type: "button",
      class: "btn btn-outline btn-sm",
      hidden: true,
      onclick: async () => {
        const message = [titleEl.value, descEl.value, locEl.value && `Location: ${locEl.value}`]
          .filter(Boolean).join(". ");
        if (message.length < 3) {
          showToast("Structure a report first so there is a help message to read.", "error");
          return;
        }
        speakBtn.disabled = true;
        const oldLabel = speakBtn.textContent;
        speakBtn.textContent = "Generating speech…";
        try {
          const blob = await api.aiSpeakHelpMessage(message);
          if (spokenAudioUrl) URL.revokeObjectURL(spokenAudioUrl);
          spokenAudioUrl = URL.createObjectURL(blob);
          spokenAudio.src = spokenAudioUrl;
          spokenAudio.hidden = false;
          await spokenAudio.play();
        } catch (err) {
          aiStatus.textContent = err.message;
          showToast("Could not generate spoken help message.", "error");
        } finally {
          speakBtn.disabled = false;
          speakBtn.textContent = oldLabel;
        }
      },
    }, [iconSpan("volume", 15), " Listen to help message"]);
    const spokenAudio = el("audio", { controls: true, hidden: true, style: "width:100%;margin-top:4px" });

    const micLabel = el("span", { text: "Speak hazard" });
    const micBtn = el("button", {
      type: "button",
      class: "btn btn-outline btn-sm",
      onclick: () => {
        const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (!SR) {
          showToast("Speech recognition not supported in this browser — type your description below.", "error");
          return;
        }
        if (listening && rec) {
          rec.stop();
          return;
        }
        rec = new SR();
        rec.lang = "en-PK";
        rec.interimResults = true;
        rec.onstart = () => {
          listening = true;
          micLabel.textContent = "Stop listening";
        };
        rec.onresult = (ev) => {
          let txt = "";
          for (let i = 0; i < ev.results.length; i++) txt += ev.results[i][0].transcript + " ";
          transcriptEl.value = txt.trim();
        };
        rec.onerror = () => {
          listening = false;
          micLabel.textContent = "Speak hazard";
        };
        rec.onend = () => {
          listening = false;
          micLabel.textContent = "Speak hazard";
        };
        rec.start();
      },
    }, [iconSpan("mic", 15), micLabel]);

    const parseBtn = el("button", {
      type: "button",
      class: "btn btn-navy btn-sm",
      onclick: async () => {
        const txt = transcriptEl.value.trim();
        if (txt.length < 5) {
          showToast("Speak or type at least a short sentence first.", "error");
          return;
        }
        parseBtn.disabled = true;
        try {
          const res = await api.aiParseReport(txt, locEl.value);
          if (!res.available) {
            aiStatus.textContent = res.message;
            showToast("AI unavailable — fill the manual form below.", "error");
            return;
          }
          const s = res.suggestion;
          categoryEl.value = s.category;
          titleEl.value = s.title;
          descEl.value = s.description;
          if (s.location_label) locEl.value = s.location_label;
          severityEl.value = s.severity;
          aiStatus.textContent = res.note;
          speakBtn.hidden = false;
          showToast("AI suggestion filled — review before submitting.", "success");
        } catch (err) {
          aiStatus.textContent = err.message;
        } finally {
          parseBtn.disabled = false;
        }
      },
    }, [iconSpan("sparkles", 15), "Structure with Gemini AI"]);

    const voiceBox = el("div", { class: "voice-box" }, [
      el("div", { class: "row-between" }, [
        el("div", { class: "row", style: "gap:8px" }, [
          iconSpan("sparkles", 17),
          el("strong", { style: "color:#172B50", text: "AI Voice-to-Report (Gemini)" }),
        ]),
        el("span", {
          class: `badge ${appState.health?.ai_configured ? "badge-resolved" : "badge-pending"}`,
          text: appState.health?.ai_configured ? "AI READY" : "MANUAL FALLBACK",
        }),
      ]),
      transcriptEl,
      el("div", { class: "row" }, [micBtn, parseBtn]),
      el("div", { class: "row", style: "gap:8px;flex-wrap:wrap" }, [speakBtn, spokenAudio]),
      aiStatus,
    ]);

    const mapHost = el("div", { class: "leaflet-host" });
    const photoInput = el("input", {
      type: "file",
      accept: "image/jpeg,image/png,image/webp",
      class: "input",
      onchange: async (e) => {
        const file = e.target.files && e.target.files[0];
        if (!file) return;
        photoStatus.textContent = "Uploading image…";
        try {
          const res = await api.uploadPhoto(file);
          uploadedPhotoUrl = res.photo_url;
          photoStatus.textContent = "Photo attached securely.";
        } catch (err) {
          uploadedPhotoUrl = null;
          photoStatus.textContent = err.message;
        }
      },
    });

    const form = el("form", {
      class: "card stack",
      onsubmit: async (e) => {
        e.preventDefault();
        errorBox.hidden = true;
        try {
          const res = await api.createReport({
            title: titleEl.value.trim(),
            category: categoryEl.value,
            description: descEl.value.trim(),
            location_label: locEl.value.trim() || "Karachi",
            lat,
            lng,
            severity: severityEl.value,
            photo_url: uploadedPhotoUrl,
          });
          await onRefreshData();
          if (res.merged_duplicate) {
            showToast(`Matched nearby report (${res.distance_m} m away) — confirmation added!`, "success");
          } else {
            showToast("Hazard report submitted to database.", "success");
          }
          appState.reportsTab = "all";
          navigate("map");
        } catch (err) {
          errorBox.textContent = err.message;
          errorBox.hidden = false;
        }
      },
    }, [
      el("h3", { class: "card-title", text: "Manual report details" }),
      el("div", { class: "grid-2" }, [
        el("div", { class: "field" }, [el("label", { class: "label", for: "rep-cat", text: "Hazard category" }), categoryEl]),
        el("div", { class: "field" }, [el("label", { class: "label", for: "rep-sev", text: "Suggested severity" }), severityEl]),
      ]),
      el("div", { class: "field" }, [el("label", { class: "label", for: "rep-title", text: "Short title" }), titleEl]),
      el("div", { class: "field" }, [el("label", { class: "label", for: "rep-loc", text: "Location / landmark" }), locEl]),
      el("div", { class: "field" }, [el("label", { class: "label", for: "rep-desc", text: "Description" }), descEl]),
      el("div", { class: "field" }, [el("label", { class: "label", text: "Attach photograph (optional)" }), photoInput, photoStatus]),
      el("div", { class: "field" }, [
        el("div", { class: "row-between" }, [
          el("span", { class: "label", text: "Adjust exact map pin (click or drag)" }),
          el("button", {
            type: "button",
            class: "btn btn-outline btn-xs",
            onclick: async () => {
              await requestGps(true);
              if (appState.gps.lat !== null && appState.gps.lng !== null) {
                lat = appState.gps.lat;
                lng = appState.gps.lng;
                coordReadout.textContent = `Pin coordinates: ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
                if (pickerController) pickerController.setCoords(lat, lng);
              }
            },
          }, [iconSpan("locate", 14), "Use my GPS"]),
        ]),
        el("div", { class: "map-box map-picker" }, [mapHost]),
        coordReadout,
      ]),
      errorBox,
      el("button", { type: "submit", class: "btn btn-coral btn-lg" }, "Submit hazard report"),
    ]);

    content.appendChild(voiceBox);
    content.appendChild(form);

    setTimeout(() => {
      pickerController = renderPickerMap("report-picker", mapHost, lat, lng, (nLat, nLng) => {
        lat = nLat;
        lng = nLng;
        coordReadout.textContent = `Pin coordinates: ${lat.toFixed(5)}, ${lng.toFixed(5)}`;
      });
    }, 40);
  }

  renderContent();
}

// =========================================================================
// 5. NEARBY HELP
// =========================================================================

export function mountNearbyView(root, { requestGps, onRefreshData }) {
  const wrap = el("div", { class: "stack" });
  wrap.appendChild(
    el("div", { class: "page-header" }, [
      el("div", {}, [
        el("h2", { class: "page-title", text: "Nearby Help" }),
        el("p", {
          class: "page-subtitle",
          text: "Live nearby hospitals, police, rescue services, and pharmacies, sorted by distance when GPS is on.",
        }),
      ]),
      el("button", {
        type: "button",
        class: "btn btn-outline btn-sm",
        onclick: async () => {
          await requestGps(true);
          await onRefreshData();
          renderList();
        },
      }, [iconSpan("locate", 15), "Sort by my GPS"]),
    ])
  );

  wrap.appendChild(el("div", { class: "notice notice-info" }, [
    iconSpan("info", 16),
    el("span", { text: "Nearby place listings come from OpenStreetMap and can be incomplete. Emergency call buttons use verified service numbers." }),
  ]));

  const filterBar = el("div", { class: "filter-bar" });
  const grid = el("div", { class: "grid-2" });
  wrap.appendChild(filterBar);
  wrap.appendChild(grid);
  root.appendChild(wrap);

  function renderList() {
    clearEl(filterBar);
    [
      { id: "all", label: "All" },
      { id: "hospital", label: "Hospitals" },
      { id: "police", label: "Police" },
      { id: "rescue", label: "Rescue" },
      { id: "pharmacy", label: "Pharmacies" },
    ].forEach((c) => {
      filterBar.appendChild(
        el("button", {
          type: "button",
          class: `chip${appState.nearbyCategory === c.id ? " is-active" : ""}`,
          text: c.label,
          onclick: () => {
            appState.nearbyCategory = c.id;
            renderList();
          },
        })
      );
    });

    clearEl(grid);
    const items = appState.places.filter((p) => appState.nearbyCategory === "all" || p.category === appState.nearbyCategory);
    if (appState.nearbyCategory === "pharmacy") {
      for (const pharmacy of (appState.directory.pharmacies || [])) {
        grid.appendChild(el("section", { class: "card nearby-search-card" }, [
          el("div", { class: "qa-icon blue" }, [iconSpan("pill", 20)]),
          el("div", { class: "nearby-card-copy" }, [
            el("h3", { class: "card-title", text: pharmacy.name }),
            el("p", { class: "card-desc", text: pharmacy.area }),
            el("p", { class: "hint", text: pharmacy.note }),
          ]),
          el("div", { class: "row nearby-card-actions" }, [
            el("a", { class: "btn btn-coral btn-sm", href: `tel:${pharmacy.phone}`, text: `Call ${pharmacy.phone}` }),
            el("a", {
              class: "btn btn-outline btn-sm",
              href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${pharmacy.name}, Karachi`)}`,
              target: "_blank",
              rel: "noopener noreferrer",
              text: "Find a branch",
            }),
          ]),
        ]));
      }
    }
    if (!items.length) {
      if (appState.nearbyCategory === "pharmacy" && appState.directory.pharmacies?.length) return;
      const categoryName = {
        all: "hospitals, police, and rescue services",
        hospital: "hospitals",
        police: "police stations",
        rescue: "rescue services",
        pharmacy: "pharmacies",
      }[appState.nearbyCategory] || "help";
      const location = appState.gps.lat !== null && appState.gps.lng !== null
        ? `${appState.gps.lat},${appState.gps.lng}`
        : "Karachi";
      const categories = appState.nearbyCategory === "all"
        ? ["hospital", "police", "rescue", "pharmacy"]
        : [appState.nearbyCategory];
      for (const id of categories) {
        const label = {
          hospital: "Hospitals",
          police: "Police stations",
          rescue: "Rescue services",
          pharmacy: "Pharmacies",
        }[id];
        if (id === "hospital" && appState.nearbyCategory === "hospital" && appState.directory.hospitals?.length) {
          for (const hospital of appState.directory.hospitals) {
            const mapsQuery = `${hospital.name}, ${hospital.address}`;
            grid.appendChild(el("section", { class: "card nearby-search-card" }, [
              el("div", { class: "qa-icon coral" }, [iconSpan("hospital", 20)]),
              el("div", { class: "nearby-card-copy" }, [
                el("h3", { class: "card-title", text: hospital.name }),
                el("p", { class: "card-desc", text: hospital.address }),
                el("p", { class: "hint", text: "Phone and address listed by Commissioner Office Karachi." }),
              ]),
              el("div", { class: "row nearby-card-actions" }, [
                el("a", { class: "btn btn-coral btn-sm", href: `tel:${hospital.phone}`, text: `Call ${hospital.phone}` }),
                el("a", { class: "btn btn-outline btn-sm", href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(mapsQuery)}`, target: "_blank", rel: "noopener noreferrer", text: "Directions" }),
              ]),
            ]));
          }
          continue;
        }
        const query = `${label.toLowerCase()} near ${location}`;
        const actions = [
          el("a", {
            class: "btn btn-navy btn-sm",
            href: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`,
            target: "_blank",
            rel: "noopener noreferrer",
            text: `Find ${label}`,
          }),
        ];
        if (id === "police") actions.push(el("a", { class: "btn btn-coral btn-sm", href: "tel:15", text: "Call Police 15" }));
        if (id === "rescue") actions.push(el("a", { class: "btn btn-coral btn-sm", href: "tel:1122", text: "Call Rescue 1122" }));
        grid.appendChild(el("section", { class: "card nearby-search-card" }, [
          el("div", { class: "qa-icon blue" }, [iconSpan(id === "hospital" ? "hospital" : id === "pharmacy" ? "pill" : id === "police" ? "shield" : "phone-call", 20)]),
          el("div", { class: "nearby-card-copy" }, [
            el("h3", { class: "card-title", text: `Nearby ${label.toLowerCase()}` }),
            el("p", { class: "card-desc", text: `Search live map listings around ${location}.` }),
          ]),
          el("div", { class: "row nearby-card-actions" }, actions),
        ]));
      }
      return;
    }

    for (const p of items) {
      grid.appendChild(
        el("div", { class: "card stack-sm" }, [
          el("div", { class: "row-between" }, [
            el("div", { class: "row", style: "gap:6px" }, [
              el("span", { class: "badge badge-review", text: p.category.toUpperCase() }),
            ]),
            p.distance_km !== null && p.distance_km !== undefined
              ? el("span", { class: "hint tabular", text: `${p.distance_km} km away` })
              : null,
          ]),
          el("h3", { class: "card-title", text: p.name }),
          el("p", { class: "hint", text: p.address }),
          p.phone_verified_note ? el("p", { class: "hint", text: p.phone_verified_note }) : null,
          el("div", { class: "row" }, [
            el("a", {
              class: "btn btn-navy btn-sm",
              href: p.directions_url,
              target: "_blank",
              rel: "noopener noreferrer",
            }, [iconSpan("external-link", 14), "Directions"]),
            p.phone
              ? el("a", { class: "btn btn-coral btn-sm", href: `tel:${p.phone}` }, [
                  iconSpan("phone-call", 14),
                  `Call ${p.phone}`,
                ])
              : el("span", { class: "hint", text: "No verified direct number" }),
          ]),
        ])
      );
    }
  }

  renderList();
}

// =========================================================================
// 6. RAIN & HAZARD ALERTS
// =========================================================================

export function mountAlertsView(root) {
  const wrap = el("div", { class: "stack" });
  wrap.appendChild(
    el("div", { class: "page-header" }, [
      el("div", {}, [
        el("h2", { class: "page-title", text: "Rain & Hazard Alerts" }),
        el("p", { class: "page-subtitle", text: "Flooding, waterlogging, and exposed electrical hazards reported around Karachi." }),
      ]),
    ])
  );

  const data = appState.weatherData;
  const w = data?.weather;
  if (w) {
    wrap.appendChild(
      el("section", { class: "weather-card" }, [
        el("div", { class: "row-between" }, [
          el("div", {}, [
            el("span", { class: "badge badge-navy", text: w.provider_label }),
            el("h3", { style: "color:#FFFFFF;margin-top:8px;font-size:1.15rem", text: w.condition }),
          ]),
          el("div", { class: "weather-temp tabular", text: `${w.temperature_c ?? "—"}°C` }),
        ]),
        el("div", { class: "weather-stats" }, [
          el("div", { class: "weather-stat" }, [el("small", { text: "Humidity" }), el("strong", { class: "tabular", text: `${w.humidity_pct ?? "—"}%` })]),
          el("div", { class: "weather-stat" }, [el("small", { text: "Precipitation" }), el("strong", { class: "tabular", text: `${w.precipitation_mm ?? "—"} mm` })]),
          el("div", { class: "weather-stat" }, [el("small", { text: "Wind" }), el("strong", { class: "tabular", text: `${w.wind_kmh ?? "—"} km/h` })]),
        ]),
        el("p", { style: "color:#DCE5F5;font-size:0.86rem", text: w.advisory }),
      ])
    );
  }

  wrap.appendChild(
    el("div", { class: "notice notice-warning" }, [
      iconSpan("alert-triangle", 17),
      el("span", {
        text: data?.disclaimer || "Gethelp cannot predict electrocution or guarantee road safety during rain. Stay away from standing water near poles.",
      }),
    ])
  );

  const related = data?.related_reports || appState.reports.filter((r) => ["flooded_road", "exposed_wire", "open_manhole"].includes(r.category));
  const card = el("section", { class: "card" }, [
    el("h3", { class: "card-title", text: "Community flooding, drain & electrical reports" }),
  ]);
  if (!related.length) {
    card.appendChild(el("p", { class: "hint", style: "margin-top:8px", text: "No related reports logged yet." }));
  } else {
    const list = el("div", { style: "margin-top:10px" });
    for (const r of related) {
      list.appendChild(
        el("div", { class: "alert-row" }, [
          el("span", { class: "alert-dot", style: `background:${getMarkerColor(r)}` }),
          el("div", { class: "alert-main" }, [
            el("div", { class: "alert-title", text: r.title }),
            el("div", { class: "alert-meta", text: `${getCategoryLabel(r.category)} · ${r.location_label} · ${formatRelativeTime(r.created_at)}` }),
          ]),
          el("div", { class: "row", style: "gap:5px" }, [
            el("span", { class: `badge ${getStatusBadgeClass(r.status)}`, text: r.status }),
          ]),
        ])
      );
    }
    card.appendChild(list);
  }
  wrap.appendChild(card);

  root.appendChild(wrap);
}

// =========================================================================
// 7. EMERGENCY DIRECTORY + RESEARCH REFERENCES
// =========================================================================

export function mountDirectoryView(root) {
  const wrap = el("div", { class: "stack" });
  wrap.appendChild(
    el("div", { class: "page-header" }, [
      el("div", {}, [
        el("h2", { class: "page-title", text: "Karachi Emergency Directory" }),
        el("p", {
          class: "page-subtitle",
          text: appState.directory.notice || "Contact emergency services directly in life-threatening situations.",
        }),
      ]),
    ])
  );

  wrap.appendChild(
    el("div", { class: "notice notice-danger" }, [
      iconSpan("phone-call", 17),
      el("span", { text: "In any immediate life-threatening emergency, dial Police (15) or Rescue 1122 directly from your phone dialer." }),
    ])
  );

  const grid = el("div", { class: "grid-2" });
  for (const item of appState.directory.numbers || []) {
    grid.appendChild(
      el("div", { class: "dir-card" }, [
        el("div", { class: "dir-info" }, [
          el("div", { class: "row", style: "gap:6px;margin-bottom:4px" }, [
            el("span", { class: "badge badge-navy", text: item.category }),
            item.priority ? el("span", { class: "badge badge-verified", text: "PRIORITY" }) : null,
          ]),
          el("h3", { text: item.name }),
          el("p", { text: item.description }),
          el("p", { class: "hint", style: "margin-top:4px", text: item.verification_note }),
        ]),
        el("a", { href: `tel:${item.number}`, class: `btn ${item.priority ? "btn-coral" : "btn-outline"} btn-lg tabular` }, [
          iconSpan("phone-call", 16),
          item.number,
        ]),
      ])
    );
  }
  wrap.appendChild(grid);

  const refs = appState.directory.research_references || [];
  if (refs.length) {
    wrap.appendChild(
      el("section", { class: "card stack-sm" }, [
        el("h3", { class: "card-title", text: "Research References" }),
        el("p", { class: "card-desc", text: "Documented Karachi safety reporting that informed Gethelp. Gethelp does not invent crime statistics or claim police intelligence." }),
        el("div", { class: "ref-list" }, refs.map((ref) =>
          el("a", { class: "ref-link", href: ref.url, target: "_blank", rel: "noopener noreferrer" }, [
            el("span", { text: ref.title }),
            iconSpan("external-link", 14),
          ])
        )),
      ])
    );
  }

  root.appendChild(wrap);
}

// =========================================================================
// 8. PROFILE & TRUSTED CONTACTS
// =========================================================================

export function mountProfileView(root, { onRefreshData, navigate }) {
  const wrap = el("div", { class: "stack" });
  wrap.appendChild(
    el("div", { class: "page-header" }, [
      el("div", {}, [
        el("h2", { class: "page-title", text: "Profile & Trusted Contacts" }),
        el("p", { class: "page-subtitle", text: "Manage your profile, trusted emergency contacts, privacy settings, and saved data." }),
      ]),
    ])
  );

  const grid = el("div", { class: "split-layout" });
  const left = el("div", { class: "stack" });
  const right = el("div", { class: "stack" });

  // Profile form
  const p = appState.profile || {};
  const nameIn = el("input", { class: "input", type: "text", value: p.name || "", required: true });
  const phoneIn = el("input", { class: "input", type: "tel", value: p.phone || "", placeholder: "0300-1234567" });
  const bloodIn = el("select", { class: "select" }, ["", "A+", "A-", "B+", "B-", "AB+", "AB-", "O+", "O-"].map((bg) =>
    el("option", { value: bg, text: bg || "Not specified", selected: bg === (p.blood_group || "") })
  ));
  const homeIn = el("input", { class: "input", type: "text", value: p.home_area || "" });
  const medIn = el("textarea", { class: "textarea", value: p.medical_note || "", placeholder: "Optional allergies or emergency note" });
  const discreetChk = el("input", { type: "checkbox", checked: p.discreet_sos !== false });
  const shareGpsChk = el("input", { type: "checkbox", checked: p.share_gps_in_sos !== false });
  const notifChk = el("input", { type: "checkbox", checked: p.notifications_enabled !== false });
  const privacyChk = el("input", { type: "checkbox", checked: p.privacy_hide_exact_home !== false });

  left.appendChild(
    el("form", {
      class: "card stack-sm",
      onsubmit: async (e) => {
        e.preventDefault();
        try {
          await api.updateProfile({
            name: nameIn.value.trim(),
            phone: phoneIn.value.trim(),
            blood_group: bloodIn.value,
            home_area: homeIn.value.trim(),
            medical_note: medIn.value.trim(),
            discreet_sos: discreetChk.checked,
            share_gps_in_sos: shareGpsChk.checked,
            notifications_enabled: notifChk.checked,
            privacy_hide_exact_home: privacyChk.checked,
          });
          await onRefreshData();
          showToast("Profile and preferences saved.", "success");
          navigate("profile");
        } catch (err) {
          showToast(err.message, "error");
        }
      },
    }, [
      el("h3", { class: "card-title", text: "Personal details" }),
      el("div", { class: "grid-2" }, [
        el("div", { class: "field" }, [el("label", { class: "label", text: "Full name" }), nameIn]),
        el("div", { class: "field" }, [el("label", { class: "label", text: "Phone number" }), phoneIn]),
      ]),
      el("div", { class: "grid-2" }, [
        el("div", { class: "field" }, [el("label", { class: "label", text: "Blood group" }), bloodIn]),
        el("div", { class: "field" }, [el("label", { class: "label", text: "Home area" }), homeIn]),
      ]),
      el("div", { class: "field" }, [el("label", { class: "label", text: "Medical note" }), medIn]),
      el("div", { style: "margin-top:6px" }, [
        el("h3", { class: "card-title", text: "Emergency & Privacy Settings" }),
        toggleRow("Discreet press-and-hold SOS", "Prevents accidental SOS activation.", discreetChk),
        toggleRow("Include GPS coordinates in SOS messages", "Only sent when you explicitly share a message.", shareGpsChk),
        toggleRow("Check-in reminder alerts", "Show visual reminders during Safe Journeys.", notifChk),
        toggleRow("Hide exact home address", "Store area name only instead of street address.", privacyChk),
      ]),
      el("button", { type: "submit", class: "btn btn-navy" }, "Save profile & settings"),
    ])
  );

  // Trusted Contacts
  const contactsCard = el("div", { class: "card stack-sm" }, [
    el("div", { class: "row-between" }, [
      el("div", {}, [
        el("h3", { class: "card-title", text: "Trusted contacts" }),
        el("p", { class: "card-desc", text: "Private — never exposed on public reports or journey links." }),
      ]),
      el("button", {
        type: "button",
        class: "btn btn-navy btn-xs",
        onclick: () => openContactModal(null, onRefreshData, navigate),
      }, [iconSpan("plus", 14), "Add"]),
    ]),
  ]);

  if (!appState.contacts.length) {
    contactsCard.appendChild(
      el("div", { class: "empty-state" }, [
        el("strong", { text: "No trusted contacts yet" }),
        el("p", { text: "Add family members or friends to alert quickly." }),
      ])
    );
  } else {
    for (const c of appState.contacts) {
      contactsCard.appendChild(
        el("div", { class: "report-card", style: "padding:12px" }, [
          el("div", { class: "row-between" }, [
            el("div", {}, [
              el("div", { class: "row", style: "gap:5px" }, [
                el("strong", { text: c.name }),
                c.is_primary ? el("span", { class: "badge badge-verified", text: "PRIMARY" }) : null,
              ]),
              el("span", { class: "hint tabular", text: `${c.relationship_label || "Contact"} · ${c.phone_local}` }),
            ]),
            el("div", { class: "row", style: "gap:5px" }, [
              el("button", {
                type: "button",
                class: "icon-btn",
                "aria-label": `Edit ${c.name}`,
                onclick: () => openContactModal(c, onRefreshData, navigate),
              }, [iconSpan("edit", 15)]),
              el("button", {
                type: "button",
                class: "icon-btn",
                "aria-label": `Delete ${c.name}`,
                onclick: async () => {
                  try {
                    await api.deleteContact(c.id);
                    await onRefreshData();
                    showToast("Contact removed.", "success");
                    navigate("profile");
                  } catch (err) {
                    showToast(err.message, "error");
                  }
                },
              }, [iconSpan("trash", 15)]),
            ]),
          ]),
          el("span", {
            class: "hint",
            text: c.receive_journey_alerts ? "Included in Safe Journey alerts by default" : "Not selected for Safe Journey alerts",
          }),
        ])
      );
    }
  }
  right.appendChild(contactsCard);

  // Privacy and data controls
  right.appendChild(
    el("div", { class: "card stack-sm" }, [
      el("h3", { class: "card-title", text: "Privacy & Data" }),
      el("p", {
        class: "hint",
        text: "Gethelp stores data in SQLite locally and does not claim end-to-end encryption.",
      }),
      el("button", {
        type: "button",
        class: "btn btn-danger-outline btn-full",
        onclick: () => {
          openModal({
            title: "Delete your submitted data?",
            bodyNodes: el("p", { class: "hint", text: "This deletes your reports, SOS history, journeys, and trusted contacts from this device." }),
            footerNodes: [
              el("button", { type: "button", class: "btn btn-outline btn-sm", text: "Cancel", onclick: closeModal }),
              el("button", {
                type: "button",
                class: "btn btn-coral btn-sm",
                text: "Delete my data",
                onclick: async () => {
                  closeModal();
                  try {
                    await api.deleteUserData();
                    appState.activeSos = null;
                    await onRefreshData();
                    showToast("User-submitted data deleted.", "success");
                    navigate("profile");
                  } catch (err) {
                    showToast(err.message, "error");
                  }
                },
              }),
            ],
          });
        },
      }, [iconSpan("trash", 15), "Delete my submitted data"]),
    ])
  );

  grid.appendChild(left);
  grid.appendChild(right);
  wrap.appendChild(grid);
  root.appendChild(wrap);
}

function toggleRow(title, desc, checkboxEl) {
  return el("label", { class: "toggle-line", style: "cursor:pointer" }, [
    el("div", {}, [
      el("strong", { style: "display:block;font-size:0.84rem;color:#172B50", text: title }),
      el("span", { class: "hint", text: desc }),
    ]),
    checkboxEl,
  ]);
}

function openContactModal(existing, onRefreshData, navigate) {
  const nameIn = el("input", { class: "input", type: "text", value: existing?.name || "", placeholder: "e.g., Ammi", required: true });
  const relIn = el("input", { class: "input", type: "text", value: existing?.relationship_label || "", placeholder: "e.g., Mother, Brother, Friend" });
  const phoneIn = el("input", { class: "input", type: "tel", value: existing?.phone_local || "", placeholder: "0300-1234567", required: true });
  const primaryChk = el("input", { type: "checkbox", checked: existing?.is_primary || false });
  const journeyChk = el("input", { type: "checkbox", checked: existing ? existing.receive_journey_alerts : true });
  const errEl = el("div", { class: "error-text", hidden: true });

  openModal({
    title: existing ? "Edit trusted contact" : "Add trusted contact",
    bodyNodes: [
      el("div", { class: "field" }, [el("label", { class: "label", text: "Name" }), nameIn]),
      el("div", { class: "field" }, [el("label", { class: "label", text: "Relationship" }), relIn]),
      el("div", { class: "field" }, [el("label", { class: "label", text: "Phone number" }), phoneIn]),
      el("label", { class: "checkbox-card" }, [primaryChk, el("span", { text: "Set as primary emergency contact" })]),
      el("label", { class: "checkbox-card" }, [journeyChk, el("span", { text: "Receive Safe Journey notifications" })]),
      errEl,
    ],
    footerNodes: [
      el("button", { type: "button", class: "btn btn-outline btn-sm", text: "Cancel", onclick: closeModal }),
      el("button", {
        type: "button",
        class: "btn btn-navy btn-sm",
        text: "Save contact",
        onclick: async () => {
          errEl.hidden = true;
          try {
            const payload = {
              name: nameIn.value.trim(),
              relationship_label: relIn.value.trim(),
              phone: phoneIn.value.trim(),
              is_primary: primaryChk.checked,
              receive_journey_alerts: journeyChk.checked,
            };
            if (existing) await api.updateContact(existing.id, payload);
            else await api.createContact(payload);
            closeModal();
            await onRefreshData();
            showToast("Trusted contact saved.", "success");
            navigate("profile");
          } catch (err) {
            errEl.textContent = err.message;
            errEl.hidden = false;
          }
        },
      }),
    ],
  });
}

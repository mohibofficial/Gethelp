// Emergency SOS workflow controller with honest status reporting.

import { api } from "./api.js";
import {
  appState,
  buildSmsUrl,
  buildWhatsAppUrl,
  clearEl,
  copyText,
  el,
  formatDateTime,
  iconSpan,
  showToast,
} from "./state.js";

const HOLD_MS = 1400;
const COUNTDOWN_SEC = 5;

let countdownTimer = null;

function clearCountdown() {
  if (countdownTimer) {
    clearInterval(countdownTimer);
    countdownTimer = null;
  }
}

export function buildLocalFallbackSos({ emergencyType, locationLabel, notes }) {
  const name = (appState.profile && appState.profile.name) || "Gethelp user";
  const includeGps = appState.profile?.share_gps_in_sos !== false;
  const hasGps = includeGps && appState.gps.lat !== null && appState.gps.lng !== null;
  const ts = new Date().toLocaleString("en-PK", { dateStyle: "medium", timeStyle: "short" });
  const lines = [
    "EMERGENCY ALERT!",
    "",
    "I may need immediate assistance.",
    "",
    `Name: ${name}`,
    `Type: ${emergencyType}`,
    `Location: ${locationLabel || "Karachi (not specified)"}`,
  ];
  if (hasGps) {
    lines.push(`Coordinates: ${appState.gps.lat.toFixed(6)}, ${appState.gps.lng.toFixed(6)}`);
    lines.push(`Map: https://www.google.com/maps?q=${appState.gps.lat.toFixed(6)},${appState.gps.lng.toFixed(6)}`);
  } else {
    lines.push("Map: GPS unavailable — manual location above");
  }
  lines.push(`Time: ${ts}`);
  if (notes) lines.push(`Note: ${notes}`);
  lines.push("", "Please contact me immediately.");
  return {
    id: `local_${Date.now()}`,
    emergency_type: emergencyType,
    location_label: locationLabel || "Karachi",
    lat: appState.gps.lat,
    lng: appState.gps.lng,
    message_text: lines.join("\n"),
    status: "ACTIVE",
    communication_note:
      "Prepared offline on this device. Gethelp has NOT sent this message automatically — use Call, WhatsApp, or SMS below.",
    is_demo: false,
    created_at: new Date().toISOString(),
    offline: true,
  };
}

export function mountSosView(root, { requestGps, onRefreshData }) {
  clearCountdown();

  let selectedType = "Personal safety";
  let manualLocation = appState.profile?.home_area || "";
  let extraNote = "";
  let phase = appState.activeSos ? "active" : "ready"; // ready | countdown | active
  let remaining = COUNTDOWN_SEC;

  const container = el("div", { class: "stack" });

  container.appendChild(
    el("div", { class: "page-header" }, [
      el("div", {}, [
        el("h2", { class: "page-title", text: "Emergency SOS" }),
        el("p", {
          class: "page-subtitle",
          text: "Prepare a clear emergency alert with your location, then call services or share via WhatsApp and SMS.",
        }),
      ]),
    ])
  );

  container.appendChild(
    el("div", { class: "notice notice-warning" }, [
      iconSpan("alert-triangle", 17),
      el("div", {}, [
        el("strong", { text: "Important: " }),
        "Gethelp does NOT automatically contact police, ambulances, or your contacts. Use the direct call, WhatsApp, or SMS buttons after preparing your alert.",
      ]),
    ])
  );

  const stage = el("div", { class: "split-layout" });
  const leftCol = el("div", { class: "stack" });
  const rightCol = el("div", { class: "stack" });
  stage.appendChild(leftCol);
  stage.appendChild(rightCol);
  container.appendChild(stage);

  function renderRightColumn() {
    clearEl(rightCol);

    // Direct call shortcuts (always work offline via tel:)
    const quickCard = el("div", { class: "card" }, [
      el("div", { class: "card-head" }, [
        el("div", {}, [
          el("h3", { class: "card-title", text: "Direct emergency lines" }),
          el("p", { class: "card-desc", text: "Works without internet on mobile devices." }),
        ]),
      ]),
      el("div", { class: "helpline-mini-grid" }, [
        makeHelplineTile("Police", "Crime & harassment", "15"),
        makeHelplineTile("Rescue 1122", "Medical & rescue", "1122"),
        makeHelplineTile("Edhi", "Ambulance", "115"),
        makeHelplineTile("Fire Brigade", "Fire & smoke", "16"),
      ]),
    ]);
    rightCol.appendChild(quickCard);

    // Trusted contact quick call list
    const contactsCard = el("div", { class: "card" }, [
      el("div", { class: "card-head" }, [
        el("div", {}, [
          el("h3", { class: "card-title", text: "Trusted contacts" }),
          el("p", { class: "card-desc", text: "One-tap call or private WhatsApp share." }),
        ]),
        el("a", { href: "#profile", class: "btn btn-outline btn-xs", text: "Manage" }),
      ]),
    ]);
    if (!appState.contacts.length) {
      contactsCard.appendChild(
        el("div", { class: "empty-state" }, [
          el("strong", { text: "No trusted contacts yet" }),
          el("p", { text: "Add contacts in Profile & Contacts to share alerts faster." }),
        ])
      );
    } else {
      const list = el("div", { class: "stack-sm" });
      for (const c of appState.contacts) {
        list.appendChild(
          el("div", { class: "row-between", style: "padding:8px 0;border-bottom:1px solid #E9E6DE" }, [
            el("div", {}, [
              el("div", { class: "row", style: "gap:6px" }, [
                el("strong", { text: c.name }),
                c.is_primary ? el("span", { class: "badge badge-verified", text: "PRIMARY" }) : null,
              ]),
              el("span", { class: "hint tabular", text: `${c.relationship_label || "Trusted contact"} · ${c.phone_local}` }),
            ]),
            el("a", { href: `tel:${c.phone_local.replace(/\D/g, "")}`, class: "btn btn-navy btn-xs" }, [
              iconSpan("phone-call", 14),
              "Call",
            ]),
          ])
        );
      }
      contactsCard.appendChild(list);
    }
    rightCol.appendChild(contactsCard);

    // Recent SOS logs
    const historyCard = el("div", { class: "card" }, [
      el("h3", { class: "card-title", text: "Recent SOS logs" }),
    ]);
    if (!appState.emergencies.length) {
      historyCard.appendChild(
        el("p", { class: "hint", style: "margin-top:8px", text: "No SOS alerts prepared yet in this session." })
      );
    } else {
      const hList = el("div", { class: "stack-sm", style: "margin-top:10px" });
      for (const ev of appState.emergencies.slice(0, 5)) {
        hList.appendChild(
          el("div", { class: "alert-row" }, [
            el("div", { class: "alert-main" }, [
              el("div", { class: "alert-title", text: `${ev.emergency_type} — ${ev.location_label}` }),
              el("div", { class: "alert-meta", text: formatDateTime(ev.created_at) }),
            ]),
            el("div", { class: "row", style: "gap:4px" }, [
              el("span", { class: "badge badge-navy", text: ev.status }),
            ]),
          ])
        );
      }
      historyCard.appendChild(hList);
    }
    rightCol.appendChild(historyCard);
  }

  function makeHelplineTile(name, desc, num) {
    return el("a", { href: `tel:${num}`, class: "helpline-tile" }, [
      el("div", {}, [
        el("strong", { text: name }),
        el("small", { text: desc }),
      ]),
      el("span", { class: "helpline-num tabular", text: num }),
    ]);
  }

  async function finalizeEmergency() {
    phase = "active";
    let eventObj;
    const includeGps = appState.profile?.share_gps_in_sos !== false;
    const lat = includeGps ? appState.gps.lat : null;
    const lng = includeGps ? appState.gps.lng : null;
    try {
      eventObj = await api.createEmergency({
        emergency_type: selectedType,
        location_label: manualLocation,
        lat,
        lng,
        accuracy_m: includeGps ? appState.gps.accuracy : null,
        notes: extraNote,
      });
      await onRefreshData();
    } catch {
      eventObj = buildLocalFallbackSos({
        emergencyType: selectedType,
        locationLabel: manualLocation,
        notes: extraNote,
      });
      showToast("Backend unreachable — SOS prepared offline on this device.", "error");
    }
    appState.activeSos = eventObj;
    if (navigator.vibrate) {
      try { navigator.vibrate([200, 100, 200]); } catch {}
    }
    renderLeftColumn();
    renderRightColumn();
  }

  function startCountdown() {
    clearCountdown();
    phase = "countdown";
    remaining = COUNTDOWN_SEC;
    renderLeftColumn();
    countdownTimer = setInterval(() => {
      remaining -= 1;
      const numEl = document.getElementById("sos-countdown-value");
      if (numEl) numEl.textContent = String(Math.max(0, remaining));
      if (remaining <= 0) {
        clearCountdown();
        finalizeEmergency();
      }
    }, 1000);
  }

  function renderLeftColumn() {
    clearEl(leftCol);

    if (phase === "countdown") {
      leftCol.appendChild(
        el("div", { class: "countdown-panel" }, [
          el("span", { class: "badge badge-verified", text: "ALERT PREPARING" }),
          el("h3", { style: "color:#FFFFFF;font-size:1.2rem", text: "Preparing emergency message in…" }),
          el("div", { class: "countdown-num tabular", id: "sos-countdown-value", text: String(remaining) }),
          el("p", { style: "color:#D2DCEB;font-size:0.86rem;max-width:34ch", text: "Cancel now if this was pressed accidentally. Nothing has been sent." }),
          el("div", { class: "row" }, [
            el("button", {
              type: "button",
              class: "btn btn-yellow btn-lg",
              text: "Cancel SOS",
              onclick: () => {
                clearCountdown();
                phase = "ready";
                renderLeftColumn();
              },
            }),
            el("button", {
              type: "button",
              class: "btn btn-coral btn-lg",
              text: "Prepare now",
              onclick: () => {
                clearCountdown();
                finalizeEmergency();
              },
            }),
          ]),
        ])
      );
      return;
    }

    if (phase === "active" && appState.activeSos) {
      const sos = appState.activeSos;
      const phones = appState.contacts.map((c) => c.phone_local.replace(/\D/g, ""));

      const card = el("div", { class: "card stack" }, [
        el("div", { class: "row-between" }, [
          el("div", { class: "row" }, [
            el("span", { class: "badge badge-verified", text: sos.status }),
            sos.offline ? el("span", { class: "badge badge-pending", text: "OFFLINE MODE" }) : null,
          ]),
          el("button", {
            type: "button",
            class: "btn btn-outline btn-xs",
            text: "New alert",
            onclick: () => {
              appState.activeSos = null;
              phase = "ready";
              renderLeftColumn();
            },
          }),
        ]),
        el("div", {}, [
          el("h3", { class: "card-title", text: "Emergency message ready" }),
          el("p", { class: "card-desc", id: "sos-comm-status", text: sos.communication_note }),
        ]),
        el("pre", { class: "message-preview", text: sos.message_text }),
        el("div", { class: "grid-2" }, [
          el("button", {
            type: "button",
            class: "btn btn-outline",
            onclick: () => copyText(sos.message_text),
          }, [iconSpan("copy", 16), "Copy message"]),
          el("a", {
            class: "btn btn-navy",
            href: buildSmsUrl(phones, sos.message_text),
      onclick: () => updateCommNote(sos, "SMS app requested — delivery is NOT confirmed by Gethelp."),
          }, [iconSpan("message-square", 16), "Open SMS app"]),
        ]),
      ]);

      // WhatsApp share buttons per trusted contact
      const waSection = el("div", { class: "stack-sm" }, [
        el("strong", { class: "label", text: "Share via WhatsApp (delivery not tracked)" }),
      ]);
      if (!appState.contacts.length) {
        waSection.appendChild(
          el("a", {
            class: "btn btn-whatsapp btn-full",
            href: `https://wa.me/?text=${encodeURIComponent(sos.message_text)}`,
            target: "_blank",
            rel: "noopener noreferrer",
      onclick: () => updateCommNote(sos, "WhatsApp share window opened — delivery is NOT confirmed by Gethelp."),
          }, [iconSpan("external-link", 16), "Open WhatsApp & choose recipient"])
        );
      } else {
        for (const c of appState.contacts) {
          waSection.appendChild(
            el("a", {
              class: "btn btn-whatsapp btn-full",
              style: "justify-content:space-between",
              href: buildWhatsAppUrl(c.phone_intl, sos.message_text),
              target: "_blank",
              rel: "noopener noreferrer",
              onclick: () =>
                updateCommNote(
                  sos,
              `WhatsApp window opened for ${c.name} — Gethelp cannot confirm message delivery.`
                ),
            }, [
              el("span", { text: `WhatsApp ${c.name}` }),
              el("span", { class: "tabular", text: c.phone_local }),
            ])
          );
        }
      }
      card.appendChild(waSection);

      card.appendChild(
        el("div", { class: "grid-2" }, [
          el("a", { href: "tel:15", class: "btn btn-coral btn-lg" }, [iconSpan("phone-call", 16), "Call Police 15"]),
          el("a", { href: "tel:1122", class: "btn btn-coral btn-lg" }, [iconSpan("phone-call", 16), "Call Rescue 1122"]),
        ])
      );

      card.appendChild(
        el("button", {
          type: "button",
          class: "btn btn-sage btn-full",
          text: "Mark situation resolved / I am safe",
          onclick: async () => {
            if (!sos.offline) {
              try {
                await api.updateEmergency(sos.id, {
                  status: "RESOLVED",
                  communication_note: "Marked resolved by user.",
                });
                await onRefreshData();
              } catch {}
            }
            appState.activeSos = null;
            phase = "ready";
            showToast("SOS alert closed.", "success");
            renderLeftColumn();
            renderRightColumn();
          },
        })
      );

      leftCol.appendChild(card);
      return;
    }

    // READY STATE: Step 1 location + type + discreet press-and-hold trigger
    const gpsOk = appState.gps.lat !== null && appState.gps.lng !== null;
    const progressFill = el("div", { class: "hold-progress-fill" });
    const holdBtn = el("button", { type: "button", class: "hold-ring-btn", "aria-label": "Press and hold to prepare SOS" }, [
      el("strong", { text: "HOLD SOS" }),
      el("span", { text: "Hold 1.4s for discreet activation" }),
    ]);

    let holdRaf = null;
    let holdStart = 0;

    function stopHold() {
      if (holdRaf) {
        cancelAnimationFrame(holdRaf);
        holdRaf = null;
      }
      holdBtn.classList.remove("is-holding");
      progressFill.style.width = "0%";
    }

    holdBtn.addEventListener("pointerdown", (e) => {
      e.preventDefault();
      holdBtn.classList.add("is-holding");
      holdStart = performance.now();
      const step = (now) => {
        const pct = Math.min(100, ((now - holdStart) / HOLD_MS) * 100);
        progressFill.style.width = `${pct}%`;
        if (pct >= 100) {
          stopHold();
          startCountdown();
          return;
        }
        holdRaf = requestAnimationFrame(step);
      };
      holdRaf = requestAnimationFrame(step);
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach((evt) => holdBtn.addEventListener(evt, stopHold));

    const center = el("div", { class: "sos-control-center" }, [
      el("span", { class: `badge ${gpsOk ? "badge-resolved" : "badge-pending"}`, text: gpsOk ? "GPS READY" : "GPS NOT SET — MANUAL LOCATION AVAILABLE" }),
      holdBtn,
      el("div", { class: "hold-progress-bar" }, [progressFill]),
      el("button", {
        type: "button",
        class: "btn btn-outline btn-sm",
        text: "Tap to prepare alert (no hold)",
        onclick: () => startCountdown(),
      }),
      el("p", {
        class: "hint",
        text: "A 5-second cancel countdown prevents accidental activation.",
      }),
    ]);

    const configCard = el("div", { class: "card stack-sm" }, [
      el("h3", { class: "card-title", text: "Alert details" }),
      el("div", { class: "field" }, [
        el("label", { class: "label", for: "sos-type-select", text: "Emergency type" }),
        el("select", {
          id: "sos-type-select",
          class: "select",
          onchange: (e) => { selectedType = e.target.value; },
        }, ["Personal safety", "Medical emergency", "Street crime / theft", "Harassment", "Accident", "Fire"].map((opt) =>
          el("option", { value: opt, text: opt, selected: opt === selectedType })
        )),
      ]),
      el("div", { class: "field" }, [
        el("div", { class: "row-between" }, [
          el("label", { class: "label", for: "sos-loc-input", text: "Location description (manual fallback)" }),
          el("button", {
            type: "button",
            class: "btn btn-outline btn-xs",
            onclick: () => {
              requestGps(true).then(() => renderLeftColumn());
            },
          }, [iconSpan("locate", 14), "Use GPS"]),
        ]),
        el("input", {
          id: "sos-loc-input",
          type: "text",
          class: "input",
          value: manualLocation,
          placeholder: "e.g., Gulshan Chowrangi near University Road",
          oninput: (e) => { manualLocation = e.target.value; },
        }),
        gpsOk
          ? el("span", { class: "hint tabular", text: `GPS locked: ${appState.gps.lat.toFixed(5)}, ${appState.gps.lng.toFixed(5)} (+/-${appState.gps.accuracy || 0} m)` })
          : el("span", { class: "hint", text: "If GPS is denied or unavailable, your typed location above will be included." }),
      ]),
      el("div", { class: "field" }, [
        el("label", { class: "label", for: "sos-note-input", text: "Optional short note" }),
        el("input", {
          id: "sos-note-input",
          type: "text",
          class: "input",
          value: extraNote,
          placeholder: "e.g., Wearing blue shirt near main gate",
          oninput: (e) => { extraNote = e.target.value; },
        }),
      ]),
    ]);

    leftCol.appendChild(center);
    leftCol.appendChild(configCard);
  }

  async function updateCommNote(sos, noteText) {
    sos.communication_note = noteText;
    const node = document.getElementById("sos-comm-status");
    if (node) node.textContent = noteText;
    if (!sos.offline) {
      try {
        await api.updateEmergency(sos.id, {
          status: "SHARED_ATTEMPTED",
          communication_note: noteText,
        });
      } catch {}
    }
  }

  renderLeftColumn();
  renderRightColumn();
  root.appendChild(container);
  return clearCountdown;
}

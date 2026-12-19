/* ==========================================================================
   RELIEFMULE UAV Emergency Monitoring Dashboard — Real-Time Client
   ========================================================================== */

(() => {
  "use strict";

  const BUILTIN_SAMPLE_STATE = {
    hardware_connected: true,
    nrf: {
      status: "ACTIVE",
      rssi_dbm: -58,
      channel: 76,
      packet_count: 3,
    },
    gps: {
      fix: "GPS FIXED",
      quality: "3D FIX",
      satellites: 8,
      latitude: 13.0827,
      longitude: 80.2707,
      latitude_formatted: "13.0827° N",
      longitude_formatted: "80.2707° E",
    },
    mpu: {
      status: "STABLE",
      pitch: 1.2,
      roll: -0.5,
      yaw: 180.0,
    },
    da16600: {
      status: "CONNECTED · HELIOS WI-FI",
      ssid: "HELIOS",
      server_ip: "192.168.137.1",
      tcp_port: 9000,
      tcp_clients: 1,
    },
  };

  const BUILTIN_SAMPLE_MESSAGES = [
    {
      message_id: "Message 001",
      received_at: "2026-12-19 16:50:12",
      sos_box_id: "SOS_001",
      category: "EMERGENCY",
      message: "Immediate emergency assistance required.",
      latitude_formatted: "11.0168° N",
      longitude_formatted: "76.9558° E",
      comm_status: "RECEIVED",
      is_sample: true,
    },
    {
      message_id: "Message 002",
      received_at: "2026-12-19 16:48:45",
      sos_box_id: "SOS_002",
      category: "MEDICAL",
      message: "Medical assistance and medicines required.",
      latitude_formatted: "11.0175° N",
      longitude_formatted: "76.9562° E",
      comm_status: "RECEIVED",
      is_sample: true,
    },
    {
      message_id: "Message 003",
      received_at: "2026-12-19 16:45:19",
      sos_box_id: "SOS_003",
      category: "FOOD",
      message: "Food and drinking water required.",
      latitude_formatted: "11.0180° N",
      longitude_formatted: "76.9570° E",
      comm_status: "RECEIVED",
      is_sample: true,
    },
  ];

  const isStaticHost =
    window.location.hostname.endsWith("github.io") ||
    window.location.protocol === "file:";

  const state = {
    previewMode: isStaticHost,
    soundEnabled: true,
    historyFilter: "ALL",
    liveState: null,
    liveMessages: [],
    sampleMessages: BUILTIN_SAMPLE_MESSAGES,
    seenMsgIds: new Set(),
    toastTimer: null,
    socket: null,
  };

  const els = {
    previewToggle: document.getElementById("previewToggle"),
    previewBanner: document.getElementById("previewBanner"),
    soundToggleBtn: document.getElementById("soundToggleBtn"),
    soundToggleLabel: document.getElementById("soundToggleLabel"),
    systemStatusPill: document.getElementById("systemStatusPill"),
    systemStatusText: document.getElementById("systemStatusText"),

    nrfBadge: document.getElementById("nrfBadge"),
    nrfStatus: document.getElementById("nrfStatus"),
    nrfRssi: document.getElementById("nrfRssi"),
    nrfChannel: document.getElementById("nrfChannel"),
    nrfPackets: document.getElementById("nrfPackets"),

    gpsBadge: document.getElementById("gpsBadge"),
    gpsFix: document.getElementById("gpsFix"),
    gpsSats: document.getElementById("gpsSats"),
    gpsQuality: document.getElementById("gpsQuality"),
    coordsBadge: document.getElementById("coordsBadge"),
    gpsLat: document.getElementById("gpsLat"),
    gpsLon: document.getElementById("gpsLon"),

    mpuBadge: document.getElementById("mpuBadge"),
    mpuStatus: document.getElementById("mpuStatus"),
    mpuPitch: document.getElementById("mpuPitch"),
    mpuRoll: document.getElementById("mpuRoll"),
    mpuYaw: document.getElementById("mpuYaw"),

    emergencyModeBadge: document.getElementById("emergencyModeBadge"),
    sumTotal: document.getElementById("sumTotal"),
    sumEmergency: document.getElementById("sumEmergency"),
    sumMedical: document.getElementById("sumMedical"),
    sumFood: document.getElementById("sumFood"),
    sumBoxes: document.getElementById("sumBoxes"),

    liveMsgSourceBadge: document.getElementById("liveMsgSourceBadge"),
    liveMessagesContainer: document.getElementById("liveMessagesContainer"),
    historyTableBody: document.getElementById("historyTableBody"),
    filterBtns: document.querySelectorAll(".filter-btn[data-filter]"),

    wifiBadge: document.getElementById("wifiBadge"),
    wifiStatus: document.getElementById("wifiStatus"),
    wifiSsid: document.getElementById("wifiSsid"),
    wifiIp: document.getElementById("wifiIp"),
    wifiTcpPort: document.getElementById("wifiTcpPort"),
    wifiClients: document.getElementById("wifiClients"),

    alertToast: document.getElementById("alertToast"),
    alertToastTitle: document.getElementById("alertToastTitle"),
    alertToastText: document.getElementById("alertToastText"),
    alertToastClose: document.getElementById("alertToastClose"),
  };

  if (els.previewToggle) {
    els.previewToggle.checked = state.previewMode;
  }

  function escapeHtml(str) {
    return String(str ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function playAlertBeep() {
    if (!state.soundEnabled) return;
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(880, ctx.currentTime);
      osc.frequency.setValueAtTime(1174, ctx.currentTime + 0.12);
      gain.gain.setValueAtTime(0.08, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.28);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.28);
    } catch (_) {}
  }

  function showToast(msg) {
    if (!els.alertToast) return;
    els.alertToastTitle.textContent = `NEW ${msg.category} REQUEST · ${msg.sos_box_id}`;
    els.alertToastText.textContent = `${msg.message_id}: "${msg.message}"`;
    els.alertToast.hidden = false;
    if (state.toastTimer) clearTimeout(state.toastTimer);
    state.toastTimer = setTimeout(() => {
      els.alertToast.hidden = true;
    }, 6500);
  }

  function renderTelemetry(hw) {
    if (!hw) {
      els.systemStatusPill.dataset.state = "waiting";
      els.systemStatusText.textContent = "WAITING FOR HARDWARE";
      return;
    }

    if (state.previewMode) {
      els.systemStatusPill.dataset.state = "connected";
      els.systemStatusText.textContent = "UI PREVIEW ACTIVE";
    } else if (hw.hardware_connected) {
      els.systemStatusPill.dataset.state = "connected";
      els.systemStatusText.textContent = "RA6E2 LIVE CONNECTED";
    } else {
      els.systemStatusPill.dataset.state = "waiting";
      els.systemStatusText.textContent = "WAITING FOR HARDWARE";
    }

    const nrf = hw.nrf || {};
    els.nrfStatus.textContent = nrf.status || "WAITING FOR SIGNAL";
    els.nrfRssi.textContent = nrf.rssi_dbm != null ? `${nrf.rssi_dbm} dBm` : "---";
    els.nrfChannel.textContent = nrf.channel != null ? `CH ${nrf.channel}` : "---";
    els.nrfPackets.textContent = String(nrf.packet_count ?? 0);
    els.nrfBadge.textContent = nrf.status === "ACTIVE" ? "ACTIVE" : "WAITING";
    els.nrfBadge.className = `badge ${nrf.status === "ACTIVE" ? "badge-green" : "badge-neutral"}`;

    const gps = hw.gps || {};
    const hasFix = gps.latitude != null && gps.longitude != null;
    els.gpsFix.textContent = hasFix ? (gps.fix || "GPS FIXED") : "WAITING FOR GPS";
    els.gpsSats.textContent = gps.satellites != null ? String(gps.satellites).padStart(2, "0") : "---";
    if (els.gpsQuality) {
      els.gpsQuality.textContent = hasFix ? (gps.quality || "3D FIX") : "---";
    }
    els.gpsBadge.textContent = hasFix ? "GPS FIXED" : "NO FIX";
    els.gpsBadge.className = `badge ${hasFix ? "badge-green" : "badge-neutral"}`;

    els.gpsLat.textContent = gps.latitude_formatted || "---";
    els.gpsLon.textContent = gps.longitude_formatted || "---";
    els.coordsBadge.textContent = hasFix ? "LOCATION ACQUIRED" : "STANDBY";
    els.coordsBadge.className = `badge ${hasFix ? "badge-green" : "badge-neutral"}`;

    const mpu = hw.mpu || {};
    els.mpuStatus.textContent = mpu.status || "WAITING FOR SENSOR";
    els.mpuPitch.textContent = mpu.pitch != null ? `${Number(mpu.pitch).toFixed(1)}°` : "---";
    els.mpuRoll.textContent = mpu.roll != null ? `${Number(mpu.roll).toFixed(1)}°` : "---";
    els.mpuYaw.textContent = mpu.yaw != null ? `${Number(mpu.yaw).toFixed(1)}°` : "---";
    els.mpuBadge.textContent = mpu.pitch != null ? "ACTIVE" : "WAITING";
    els.mpuBadge.className = `badge ${mpu.pitch != null ? "badge-green" : "badge-neutral"}`;

    const wifi = hw.da16600 || {};
    els.wifiStatus.textContent = wifi.status || "LISTENING (LOCAL WI-FI)";
    els.wifiSsid.textContent = wifi.ssid || "HELIOS";
    els.wifiIp.textContent = wifi.server_ip || "---";
    els.wifiTcpPort.textContent = String(wifi.tcp_port ?? 9000);
    els.wifiClients.textContent = String(wifi.tcp_clients ?? 0);
  }

  function renderEmergencySummary(messages) {
    const counts = { total: messages.length, EMERGENCY: 0, MEDICAL: 0, FOOD: 0 };
    const boxes = new Set();
    for (const m of messages) {
      if (counts[m.category] != null) counts[m.category] += 1;
      if (m.sos_box_id) boxes.add(m.sos_box_id);
    }
    els.sumTotal.textContent = String(counts.total);
    els.sumEmergency.textContent = String(counts.EMERGENCY);
    els.sumMedical.textContent = String(counts.MEDICAL);
    els.sumFood.textContent = String(counts.FOOD);
    els.sumBoxes.textContent = String(boxes.size);

    els.emergencyModeBadge.textContent = state.previewMode ? "SAMPLE PREVIEW" : "LIVE HARDWARE";
    els.emergencyModeBadge.className = `badge ${state.previewMode ? "badge-amber" : "badge-green"}`;
  }

  function renderLiveMessages(messages) {
    els.previewBanner.hidden = !state.previewMode;
    els.liveMsgSourceBadge.textContent = state.previewMode ? "SAMPLE PREVIEW DATA" : "LIVE RA6E2 STREAM";
    els.liveMsgSourceBadge.className = `badge ${state.previewMode ? "badge-amber" : "badge-green"}`;

    if (!messages.length) {
      els.liveMessagesContainer.innerHTML = `
        <div class="empty-state" id="waitingMessagesState">
          <div class="empty-radar" aria-hidden="true"></div>
          <p class="empty-title">Waiting for messages...</p>
          <p class="empty-sub">Listening for NRF SOS packets via Renesas RA6E2 &rarr; DA16600 Local Wi-Fi. No fake live data is generated.</p>
        </div>
      `;
      return;
    }

    els.liveMessagesContainer.innerHTML = messages
      .map((msg, idx) => {
        const isLatest = idx === 0;
        const sourceClass = msg.is_sample ? "is-sample" : "is-live";
        const sourceLabel = msg.is_sample ? "SAMPLE PREVIEW" : "LIVE HARDWARE";
        const catClass = `cat-${escapeHtml(msg.category)}`;
        return `
          <article class="msg-card ${isLatest ? "is-latest" : ""}">
            <div class="msg-card-top">
              <div class="msg-id-group">
                <span class="msg-id">${escapeHtml(msg.message_id)}</span>
                <span class="msg-source-tag ${sourceClass}">${sourceLabel}</span>
              </div>
              <span class="cat-badge ${catClass}">${escapeHtml(msg.category)}</span>
            </div>

            <div class="msg-body-quote">&ldquo;${escapeHtml(msg.message)}&rdquo;</div>

            <div class="msg-meta-grid">
              <div class="msg-meta-item">
                <span class="msg-meta-label">SOS Box ID</span>
                <span class="msg-meta-val accent-text">${escapeHtml(msg.sos_box_id)}</span>
              </div>
              <div class="msg-meta-item">
                <span class="msg-meta-label">Received Date &amp; Time</span>
                <span class="msg-meta-val">${escapeHtml(msg.received_at)}</span>
              </div>
              <div class="msg-meta-item">
                <span class="msg-meta-label">GPS Latitude</span>
                <span class="msg-meta-val">${escapeHtml(msg.latitude_formatted)}</span>
              </div>
              <div class="msg-meta-item">
                <span class="msg-meta-label">GPS Longitude</span>
                <span class="msg-meta-val">${escapeHtml(msg.longitude_formatted)}</span>
              </div>
              <div class="msg-meta-item" style="grid-column: 1 / -1;">
                <span class="msg-meta-label">Communication Status</span>
                <span class="msg-meta-val accent-text">${escapeHtml(msg.comm_status)}</span>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderHistory(messages) {
    const filtered = state.historyFilter === "ALL"
      ? messages
      : messages.filter((m) => m.category === state.historyFilter);

    if (!filtered.length) {
      els.historyTableBody.innerHTML = `
        <tr>
          <td colspan="8" class="history-empty">No messages recorded for filter "${escapeHtml(state.historyFilter)}".</td>
        </tr>
      `;
      return;
    }

    els.historyTableBody.innerHTML = filtered
      .map((msg) => `
        <tr>
          <td class="mono accent-text">${escapeHtml(msg.message_id)}</td>
          <td class="mono">${escapeHtml(msg.received_at)}</td>
          <td class="mono">${escapeHtml(msg.sos_box_id)}</td>
          <td><span class="cat-badge cat-${escapeHtml(msg.category)}">${escapeHtml(msg.category)}</span></td>
          <td>${escapeHtml(msg.message)}</td>
          <td class="mono">${escapeHtml(msg.latitude_formatted)}, ${escapeHtml(msg.longitude_formatted)}</td>
          <td class="mono accent-text">${escapeHtml(msg.comm_status)}</td>
          <td class="mono">${msg.is_sample ? "SAMPLE" : "LIVE"}</td>
        </tr>
      `)
      .join("");
  }

  function renderAll() {
    const activeState = state.previewMode ? BUILTIN_SAMPLE_STATE : state.liveState;
    const activeMessages = state.previewMode ? state.sampleMessages : state.liveMessages;
    renderTelemetry(activeState);
    renderEmergencySummary(activeMessages);
    renderLiveMessages(activeMessages);
    renderHistory(activeMessages);
  }

  async function fetchLiveState() {
    if (isStaticHost) {
      renderAll();
      return;
    }
    try {
      const res = await fetch("/api/state", { cache: "no-store" });
      if (!res.ok) return;
      const data = await res.json();
      state.liveState = data.state;
      const incoming = Array.isArray(data.messages) ? data.messages : [];
      if (incoming.length && state.seenMsgIds.size > 0 && !state.seenMsgIds.has(incoming[0].message_id)) {
        showToast(incoming[0]);
        playAlertBeep();
      }
      incoming.forEach((m) => state.seenMsgIds.add(m.message_id));
      state.liveMessages = incoming;
      renderAll();
    } catch (_) {
      renderAll();
    }
  }

  function connectSocketIfAvailable() {
    if (isStaticHost) return;
    const script = document.createElement("script");
    script.src = "/socket.io/socket.io.js";
    script.onload = () => {
      if (typeof window.io !== "function") return;
      state.socket = window.io();
      state.socket.on("telemetry_update", (payload) => {
        if (payload && payload.state) {
          state.liveState = payload.state;
          renderAll();
        }
      });
      state.socket.on("new_message", (payload) => {
        if (payload && payload.state) {
          state.liveState = payload.state;
        }
        if (payload && payload.message) {
          state.seenMsgIds.add(payload.message.message_id);
          state.liveMessages.unshift(payload.message);
          showToast(payload.message);
          playAlertBeep();
        }
        renderAll();
      });
    };
    script.onerror = () => {};
    document.body.appendChild(script);
  }

  // Event Listeners
  els.previewToggle.addEventListener("change", (e) => {
    state.previewMode = Boolean(e.target.checked);
    renderAll();
  });

  els.soundToggleBtn.addEventListener("click", () => {
    state.soundEnabled = !state.soundEnabled;
    els.soundToggleBtn.classList.toggle("is-active", state.soundEnabled);
    els.soundToggleLabel.textContent = `ALERT SOUND: ${state.soundEnabled ? "ON" : "OFF"}`;
  });
  els.soundToggleBtn.classList.add("is-active");

  els.alertToastClose.addEventListener("click", () => {
    els.alertToast.hidden = true;
  });

  els.filterBtns.forEach((btn) => {
    btn.addEventListener("click", () => {
      els.filterBtns.forEach((b) => b.classList.remove("is-active"));
      btn.classList.add("is-active");
      state.historyFilter = btn.dataset.filter || "ALL";
      renderAll();
    });
  });

  // Initial load + 2s polling when connected to local RA6E2 backend
  renderAll();
  fetchLiveState();
  connectSocketIfAvailable();
  if (!isStaticHost) {
    setInterval(fetchLiveState, 2000);
  }
})();

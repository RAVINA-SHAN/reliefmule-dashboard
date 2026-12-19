/* ==========================================================================
   RELIEFMULE UAV Emergency Monitoring Dashboard — Live Hardware Client
   ========================================================================== */

(() => {
  "use strict";

  const isStaticHost =
    window.location.hostname.endsWith("github.io") ||
    window.location.protocol === "file:";

  const state = {
    soundEnabled: true,
    historyFilter: "ALL",
    searchQuery: "",
    liveState: null,
    liveMessages: [],
    seenMsgIds: new Set(),
    toastTimer: null,
    socket: null,
  };

  const els = {
    soundToggleBtn: document.getElementById("soundToggleBtn"),
    soundToggleLabel: document.getElementById("soundToggleLabel"),
    systemStatusPill: document.getElementById("systemStatusPill"),
    systemStatusText: document.getElementById("systemStatusText"),

    // 1. Renesas RA6E2
    ra6e2Badge: document.getElementById("ra6e2Badge"),
    ra6e2Firmware: document.getElementById("ra6e2Firmware"),
    ra6e2Uptime: document.getElementById("ra6e2Uptime"),
    ra6e2Status: document.getElementById("ra6e2Status"),

    // 2. NRF Wireless Module
    nrfBadge: document.getElementById("nrfBadge"),
    nrfInit: document.getElementById("nrfInit"),
    nrfStatus: document.getElementById("nrfStatus"),
    nrfPackets: document.getElementById("nrfPackets"),
    nrfValidPackets: document.getElementById("nrfValidPackets"),
    nrfInvalidPackets: document.getElementById("nrfInvalidPackets"),
    nrfLastTime: document.getElementById("nrfLastTime"),
    nrfRssi: document.getElementById("nrfRssi"),
    nrfChannel: document.getElementById("nrfChannel"),

    // 3. NEO-6M GPS
    gpsBadge: document.getElementById("gpsBadge"),
    gpsFix: document.getElementById("gpsFix"),
    gpsLat: document.getElementById("gpsLat"),
    gpsLon: document.getElementById("gpsLon"),
    gpsAlt: document.getElementById("gpsAlt"),
    gpsSats: document.getElementById("gpsSats"),
    gpsQuality: document.getElementById("gpsQuality"),
    gpsLastUpdate: document.getElementById("gpsLastUpdate"),

    // 4. DA16600 Wi-Fi Pmod
    wifiBadge: document.getElementById("wifiBadge"),
    wifiMode: document.getElementById("wifiMode"),
    wifiSsid: document.getElementById("wifiSsid"),
    wifiIp: document.getElementById("wifiIp"),
    wifiTcpPort: document.getElementById("wifiTcpPort"),
    wifiClients: document.getElementById("wifiClients"),
    wifiStatus: document.getElementById("wifiStatus"),

    // 5. Arduino SOS Box (SOS_001)
    sosBoxBadge: document.getElementById("sosBoxBadge"),
    btnEmergency: document.getElementById("btnEmergency"),
    btnMedical: document.getElementById("btnMedical"),
    btnFood: document.getElementById("btnFood"),
    btnSupplies: document.getElementById("btnSupplies"),
    sosBoxTotal: document.getElementById("sosBoxTotal"),
    sosBoxLastReq: document.getElementById("sosBoxLastReq"),
    sosBoxLastComm: document.getElementById("sosBoxLastComm"),
    sosBoxStatus: document.getElementById("sosBoxStatus"),

    // 6. MPU6050
    mpuBadge: document.getElementById("mpuBadge"),
    mpuDetected: document.getElementById("mpuDetected"),
    mpuAccel: document.getElementById("mpuAccel"),
    mpuGyro: document.getElementById("mpuGyro"),
    mpuPRY: document.getElementById("mpuPRY"),

    emergencyModeBadge: document.getElementById("emergencyModeBadge"),
    sumTotal: document.getElementById("sumTotal"),
    sumEmergency: document.getElementById("sumEmergency"),
    sumMedical: document.getElementById("sumMedical"),
    sumFood: document.getElementById("sumFood"),
    sumSupplies: document.getElementById("sumSupplies"),
    sumBoxes: document.getElementById("sumBoxes"),
    sumPending: document.getElementById("sumPending"),
    sumDuplicates: document.getElementById("sumDuplicates"),
    sosBoxesTableBody: document.getElementById("sosBoxesTableBody"),

    liveMsgSourceBadge: document.getElementById("liveMsgSourceBadge"),
    liveMessagesContainer: document.getElementById("liveMessagesContainer"),
    historyTableBody: document.getElementById("historyTableBody"),
    historySearchInput: document.getElementById("historySearchInput"),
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
    if (!hw || !hw.hardware_connected) {
      els.systemStatusPill.dataset.state = "waiting";
      els.systemStatusText.textContent = "WAITING FOR HARDWARE";
    } else {
      els.systemStatusPill.dataset.state = "connected";
      els.systemStatusText.textContent = "RA6E2 LIVE CONNECTED";
    }

    // 1. Renesas RA6E2
    const ctrl = (hw && hw.controller) || {};
    const ctrlOnline = Boolean(hw && hw.hardware_connected);
    els.ra6e2Firmware.textContent = ctrl.firmware || "WAITING";
    els.ra6e2Uptime.textContent = ctrl.uptime || "--";
    els.ra6e2Status.textContent = ctrl.status || "UNKNOWN";
    els.ra6e2Badge.textContent = ctrlOnline ? "LIVE DATA" : "WAITING FOR LIVE DATA";
    els.ra6e2Badge.className = `badge ${ctrlOnline ? "badge-green" : "badge-neutral"}`;

    // 2. NRF Wireless Module
    const nrf = (hw && hw.nrf) || {};
    const nrfActive = nrf.status === "ACTIVE";
    els.nrfInit.textContent = nrf.initialization || "UNKNOWN";
    els.nrfStatus.textContent = nrfActive ? "ACTIVE" : (nrf.status || "NO SIGNAL");
    els.nrfPackets.textContent = String(nrf.packet_count ?? 0);
    els.nrfValidPackets.textContent = String(nrf.valid_packets ?? 0);
    els.nrfInvalidPackets.textContent = String(nrf.invalid_packets ?? 0);
    els.nrfLastTime.textContent = nrf.last_packet_time || "--";
    els.nrfRssi.textContent = nrf.rssi_dbm != null ? `${nrf.rssi_dbm} dBm` : "N/A";
    els.nrfChannel.textContent = nrf.channel != null ? `CH ${nrf.channel}` : "--";
    els.nrfBadge.textContent = nrfActive ? "ACTIVE" : "WAITING FOR LIVE DATA";
    els.nrfBadge.className = `badge ${nrfActive ? "badge-green" : "badge-neutral"}`;

    // 3. NEO-6M GPS
    const gps = (hw && hw.gps) || {};
    const hasFix = gps.latitude != null && gps.longitude != null;
    els.gpsFix.textContent = hasFix ? (gps.fix || "GPS FIXED") : "NO FIX";
    els.gpsLat.textContent = hasFix ? (gps.latitude_formatted || "--") : "--";
    els.gpsLon.textContent = hasFix ? (gps.longitude_formatted || "--") : "--";
    els.gpsAlt.textContent = gps.altitude || "--";
    els.gpsSats.textContent = gps.satellites != null ? String(gps.satellites).padStart(2, "0") : "--";
    els.gpsQuality.textContent = hasFix ? (gps.quality || "3D FIX") : "0 / NO FIX";
    els.gpsLastUpdate.textContent = gps.last_update || "--";
    els.gpsBadge.textContent = hasFix ? "GPS FIXED" : "WAITING FOR GPS FIX";
    els.gpsBadge.className = `badge ${hasFix ? "badge-green" : "badge-neutral"}`;

    // 4. DA16600 Wi-Fi Pmod
    const wifi = (hw && hw.da16600) || {};
    const wifiOnline = Boolean(hw && hw.hardware_connected);
    els.wifiMode.textContent = wifi.wifi_mode || "SoftAP (intended)";
    els.wifiSsid.textContent = wifi.ssid || "HELIOS (intended)";
    els.wifiIp.textContent = wifi.server_ip || "--";
    els.wifiTcpPort.textContent = String(wifi.tcp_port ?? "9000 (intended)");
    els.wifiClients.textContent = String(wifi.tcp_clients ?? 0);
    els.wifiStatus.textContent = wifi.status || "UNKNOWN";
    els.wifiBadge.textContent = wifiOnline ? "CONNECTED" : "WAITING FOR LIVE DATA";
    els.wifiBadge.className = `badge ${wifiOnline ? "badge-green" : "badge-neutral"}`;

    // 5. Arduino SOS Box (SOS_001)
    const boxes = (hw && Array.isArray(hw.sos_boxes)) ? hw.sos_boxes : [];
    const box1 = boxes.find((b) => b.sos_box_id === "SOS_001") || boxes[0] || null;
    if (box1) {
      els.sosBoxTotal.textContent = String(box1.valid_requests ?? 0);
      els.sosBoxLastReq.textContent = box1.last_category || "--";
      els.sosBoxLastComm.textContent = box1.last_communication_time || "--";
      els.sosBoxStatus.textContent = box1.status || "ACTIVE";
      els.sosBoxBadge.textContent = box1.status === "ACTIVE" ? "ACTIVE" : "TIMEOUT";
      els.sosBoxBadge.className = `badge ${box1.status === "ACTIVE" ? "badge-green" : "badge-neutral"}`;
      els.btnEmergency.textContent = box1.last_category === "EMERGENCY" ? "TRIGGERED (LAST)" : "RELEASED / UNKNOWN";
      els.btnMedical.textContent = box1.last_category === "MEDICAL" ? "TRIGGERED (LAST)" : "RELEASED / UNKNOWN";
      els.btnFood.textContent = box1.last_category === "FOOD" ? "TRIGGERED (LAST)" : "RELEASED / UNKNOWN";
      els.btnSupplies.textContent = box1.last_category === "SUPPLIES" ? "TRIGGERED (LAST)" : "RELEASED / UNKNOWN";
    } else {
      els.sosBoxTotal.textContent = "0";
      els.sosBoxLastReq.textContent = "--";
      els.sosBoxLastComm.textContent = "--";
      els.sosBoxStatus.textContent = "NOT DETECTED";
      els.sosBoxBadge.textContent = "WAITING FOR FIRST PACKET";
      els.sosBoxBadge.className = "badge badge-neutral";
      els.btnEmergency.textContent = "RELEASED / UNKNOWN";
      els.btnMedical.textContent = "RELEASED / UNKNOWN";
      els.btnFood.textContent = "RELEASED / UNKNOWN";
      els.btnSupplies.textContent = "RELEASED / UNKNOWN";
    }

    // 6. MPU6050
    const mpu = (hw && hw.mpu) || {};
    const mpuInstalled = mpu.detected && mpu.detected !== "NOT INSTALLED";
    els.mpuDetected.textContent = mpu.detected || "NOT INSTALLED";
    els.mpuAccel.textContent = mpu.accel_xyz || "N/A";
    els.mpuGyro.textContent = mpu.gyro_xyz || "N/A";
    els.mpuPRY.textContent = mpu.pitch != null
      ? `${Number(mpu.pitch).toFixed(1)}° / ${Number(mpu.roll).toFixed(1)}° / ${Number(mpu.yaw).toFixed(1)}°`
      : "N/A";
    els.mpuBadge.textContent = mpuInstalled ? "DETECTED" : "NOT IN CURRENT HARDWARE LIST";
    els.mpuBadge.className = `badge ${mpuInstalled ? "badge-green" : "badge-neutral"}`;
  }

  function renderAnalyticsAndBoxes(hw, messages) {
    const analytics = hw && hw.analytics;
    if (analytics) {
      els.sumTotal.textContent = String(analytics.total_requests ?? 0);
      els.sumEmergency.textContent = String(analytics.by_category?.EMERGENCY ?? 0);
      els.sumMedical.textContent = String(analytics.by_category?.MEDICAL ?? 0);
      els.sumFood.textContent = String(analytics.by_category?.FOOD ?? 0);
      els.sumSupplies.textContent = String(analytics.by_category?.SUPPLIES ?? 0);
      els.sumBoxes.textContent = String(analytics.active_sos_boxes ?? 0);
      els.sumPending.textContent = String(analytics.by_status?.PENDING ?? 0);
      els.sumDuplicates.textContent = String(analytics.duplicate_packets ?? 0);
    } else {
      els.sumTotal.textContent = String(messages.length);
      els.sumEmergency.textContent = "0";
      els.sumMedical.textContent = "0";
      els.sumFood.textContent = "0";
      els.sumSupplies.textContent = "0";
      els.sumBoxes.textContent = "0";
      els.sumPending.textContent = "0";
      els.sumDuplicates.textContent = "0";
    }

    els.emergencyModeBadge.textContent = "LIVE HARDWARE";
    els.emergencyModeBadge.className = "badge badge-green";

    const boxes = (hw && Array.isArray(hw.sos_boxes)) ? hw.sos_boxes : [];
    if (!boxes.length) {
      els.sosBoxesTableBody.innerHTML = `
        <tr>
          <td colspan="7" class="history-empty">NO DATA RECEIVED</td>
        </tr>
      `;
      return;
    }

    els.sosBoxesTableBody.innerHTML = boxes
      .map((box) => {
        const gpsStr = box.latitude != null && box.longitude != null
          ? `${escapeHtml(box.latitude_formatted)}, ${escapeHtml(box.longitude_formatted)}`
          : "GPS UNAVAILABLE";
        const statusCls = box.status === "ACTIVE" ? "badge-green" : "badge-neutral";
        return `
          <tr>
            <td class="mono accent-text">${escapeHtml(box.sos_box_id)}</td>
            <td>${escapeHtml(box.last_message)}</td>
            <td class="mono">${escapeHtml(box.last_communication_time)}</td>
            <td class="mono">${escapeHtml(box.valid_requests)}</td>
            <td><span class="cat-badge cat-${escapeHtml(box.last_category)}">${escapeHtml(box.last_category)}</span></td>
            <td class="mono">${gpsStr}</td>
            <td><span class="badge ${statusCls}">${escapeHtml(box.status)}</span></td>
          </tr>
        `;
      })
      .join("");
  }

  function renderLiveMessages(messages) {
    els.liveMsgSourceBadge.textContent = "LIVE RA6E2 STREAM";
    els.liveMsgSourceBadge.className = "badge badge-green";

    if (!messages.length) {
      els.liveMessagesContainer.innerHTML = `
        <div class="empty-state" id="waitingMessagesState">
          <div class="empty-radar" aria-hidden="true"></div>
          <p class="empty-title">NO DATA RECEIVED</p>
          <p class="empty-sub">Waiting for NRF SOS packets via Renesas RA6E2 &rarr; DA16600 Local Wi-Fi.</p>
        </div>
      `;
      return;
    }

    els.liveMessagesContainer.innerHTML = messages
      .map((msg, idx) => {
        const isLatest = idx === 0;
        const cat = escapeHtml(msg.category);
        const latStr = msg.latitude != null ? escapeHtml(msg.latitude_formatted) : "GPS UNAVAILABLE";
        const lonStr = msg.longitude != null ? escapeHtml(msg.longitude_formatted) : "GPS UNAVAILABLE";
        return `
          <article class="msg-card card-${cat} ${isLatest ? "is-latest" : ""}">
            <div class="msg-card-top">
              <div class="msg-id-group">
                <span class="msg-id">${escapeHtml(msg.message_id)}</span>
                <span class="msg-source-tag is-live">${escapeHtml(msg.source || "NRF")}</span>
              </div>
              <span class="cat-badge cat-${cat}">${cat}</span>
            </div>

            <div class="msg-body-quote">&ldquo;${escapeHtml(msg.message)}&rdquo;</div>

            <div class="msg-meta-grid">
              <div class="msg-meta-item">
                <span class="msg-meta-label">SOS Box ID</span>
                <span class="msg-meta-val accent-text">${escapeHtml(msg.sos_box_id)}</span>
              </div>
              <div class="msg-meta-item">
                <span class="msg-meta-label">Received Date &amp; Time</span>
                <span class="msg-meta-val">${escapeHtml(msg.received_time || msg.received_at)}</span>
              </div>
              <div class="msg-meta-item">
                <span class="msg-meta-label">GPS Latitude</span>
                <span class="msg-meta-val">${latStr}</span>
              </div>
              <div class="msg-meta-item">
                <span class="msg-meta-label">GPS Longitude</span>
                <span class="msg-meta-val">${lonStr}</span>
              </div>
              <div class="msg-meta-item" style="grid-column: 1 / -1;">
                <span class="msg-meta-label">Packet Status</span>
                <span class="msg-meta-val accent-text">${escapeHtml(msg.status || msg.comm_status || "RECEIVED")}</span>
              </div>
            </div>
          </article>
        `;
      })
      .join("");
  }

  function renderHistory(messages) {
    const q = state.searchQuery.trim().toLowerCase();
    const filtered = messages.filter((m) => {
      const catOk = state.historyFilter === "ALL" || m.category === state.historyFilter;
      if (!catOk) return false;
      if (!q) return true;
      return (
        String(m.sos_box_id || "").toLowerCase().includes(q) ||
        String(m.message_id || "").toLowerCase().includes(q)
      );
    });

    if (!filtered.length) {
      els.historyTableBody.innerHTML = `
        <tr>
          <td colspan="8" class="history-empty">NO DATA RECEIVED</td>
        </tr>
      `;
      return;
    }

    els.historyTableBody.innerHTML = filtered
      .map((msg) => {
        const gpsStr = msg.latitude != null && msg.longitude != null
          ? `${escapeHtml(msg.latitude_formatted)}, ${escapeHtml(msg.longitude_formatted)}`
          : "GPS UNAVAILABLE";
        return `
          <tr>
            <td class="mono accent-text">${escapeHtml(msg.message_id)}</td>
            <td class="mono">${escapeHtml(msg.received_time || msg.received_at)}</td>
            <td class="mono">${escapeHtml(msg.sos_box_id)}</td>
            <td><span class="cat-badge cat-${escapeHtml(msg.category)}">${escapeHtml(msg.category)}</span></td>
            <td>${escapeHtml(msg.message)}</td>
            <td class="mono">${gpsStr}</td>
            <td class="mono accent-text">${escapeHtml(msg.status || msg.comm_status || "RECEIVED")}</td>
            <td class="mono">${escapeHtml(msg.source || "NRF")}</td>
          </tr>
        `;
      })
      .join("");
  }

  function renderAll() {
    renderTelemetry(state.liveState);
    renderAnalyticsAndBoxes(state.liveState, state.liveMessages);
    renderLiveMessages(state.liveMessages);
    renderHistory(state.liveMessages);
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
        if (payload && payload.message && !state.seenMsgIds.has(payload.message.message_id)) {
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

  if (els.historySearchInput) {
    els.historySearchInput.addEventListener("input", (e) => {
      state.searchQuery = e.target.value || "";
      renderHistory(state.liveMessages);
    });
  }

  // Initial load + 2s polling when connected to local RA6E2 backend
  renderAll();
  fetchLiveState();
  connectSocketIfAvailable();
  if (!isStaticHost) {
    setInterval(fetchLiveState, 2000);
  }
})();

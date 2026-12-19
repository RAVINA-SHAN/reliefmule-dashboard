/* ==========================================================================
   RELIEFMULE UAV Emergency Monitoring Dashboard
   Strictly Separated Modes: DEMONSTRATION MODE (DEMO DATA) vs LIVE HARDWARE MODE
   ========================================================================== */

(() => {
  "use strict";

  const isStaticHost =
    window.location.hostname.endsWith("github.io") ||
    window.location.protocol === "file:";

  const DEMO_STATE = {
    hardware_connected: true,
    controller: {
      device_id: "RA6E2_MAIN",
      board: "BGK-RA6E2",
      mcu: "R7FA6E2BB3CFM",
      iclk: "200 MHz",
      pclka: "100 MHz",
      pclkb: "50 MHz",
      pclkd: "100 MHz",
      firmware: "RELIEFMULE_FW_v1.0 (DEMO)",
      uptime: "00:42:18",
      status: "DEMO ACTIVE",
    },
    nrf: {
      device_id: "NRF_001",
      initialization: "DEMO OK",
      status: "DEMO RECEIVING",
      rssi_dbm: null,
      channel: 100,
      packet_count: 186,
      valid_packets: 182,
      invalid_packets: 4,
      last_packet_time: "2026-12-19 17:28:40",
    },
    gps: {
      device_id: "GPS_001",
      fix: "DEMO GPS FIX",
      quality: "1 (DEMO GPS FIX)",
      satellites: 9,
      latitude: 13.0827,
      longitude: 80.2707,
      altitude: "18.5 m",
      latitude_formatted: "13.082700° N",
      longitude_formatted: "80.270700° E",
      last_update: "2026-12-19 17:28:40",
    },
    da16600: {
      device_id: "WIFI_001",
      status: "DEMO LISTENING",
      wifi_mode: "SoftAP (DEMO)",
      ssid: "HELIOS",
      server_ip: "192.168.4.1",
      tcp_port: 9000,
      tcp_clients: 2,
    },
    mpu: {
      device_id: "IMU_001",
      detected: "NOT INSTALLED",
      accel_xyz: "N/A",
      gyro_xyz: "N/A",
      pitch: null,
      roll: null,
      yaw: null,
    },
    analytics: {
      total_requests: 24,
      by_category: { EMERGENCY: 8, MEDICAL: 6, FOOD: 5, SUPPLIES: 5 },
      by_status: { RECEIVED: 22, PENDING: 2, ACKNOWLEDGED: 0 },
      active_sos_boxes: 4,
      duplicate_packets: 3,
    },
    sos_boxes: [
      {
        sos_box_id: "SOS_001",
        last_message: "Emergency assistance required",
        last_communication_time: "2026-12-19 17:28:40",
        valid_requests: 8,
        last_category: "EMERGENCY",
        latitude: 13.0827,
        longitude: 80.2707,
        latitude_formatted: "13.082700° N",
        longitude_formatted: "80.270700° E",
        status: "DEMO ACTIVE",
      },
      {
        sos_box_id: "SOS_002",
        last_message: "Medical assistance required",
        last_communication_time: "2026-12-19 17:27:15",
        valid_requests: 6,
        last_category: "MEDICAL",
        latitude: 13.0827,
        longitude: 80.2707,
        latitude_formatted: "13.082700° N",
        longitude_formatted: "80.270700° E",
        status: "DEMO ACTIVE",
      },
      {
        sos_box_id: "SOS_003",
        last_message: "Food required",
        last_communication_time: "2026-12-19 17:25:50",
        valid_requests: 5,
        last_category: "FOOD",
        latitude: 13.0827,
        longitude: 80.2707,
        latitude_formatted: "13.082700° N",
        longitude_formatted: "80.270700° E",
        status: "DEMO ACTIVE",
      },
      {
        sos_box_id: "SOS_004",
        last_message: "Supplies required",
        last_communication_time: "2026-12-19 17:24:10",
        valid_requests: 5,
        last_category: "SUPPLIES",
        latitude: 13.0827,
        longitude: 80.2707,
        latitude_formatted: "13.082700° N",
        longitude_formatted: "80.270700° E",
        status: "DEMO ACTIVE",
      },
    ],
  };

  const DEMO_MESSAGES = [
    {
      message_id: "MSG_0024",
      sos_box_id: "SOS_001",
      category: "EMERGENCY",
      message: "Emergency assistance required",
      latitude: 13.0827,
      longitude: 80.2707,
      latitude_formatted: "13.082700° N",
      longitude_formatted: "80.270700° E",
      received_time: "2026-12-19 17:28:40",
      status: "RECEIVED",
      source: "DEMO DATA",
    },
    {
      message_id: "MSG_0023",
      sos_box_id: "SOS_002",
      category: "MEDICAL",
      message: "Medical assistance required",
      latitude: 13.0827,
      longitude: 80.2707,
      latitude_formatted: "13.082700° N",
      longitude_formatted: "80.270700° E",
      received_time: "2026-12-19 17:27:15",
      status: "RECEIVED",
      source: "DEMO DATA",
    },
    {
      message_id: "MSG_0022",
      sos_box_id: "SOS_003",
      category: "FOOD",
      message: "Food required",
      latitude: 13.0827,
      longitude: 80.2707,
      latitude_formatted: "13.082700° N",
      longitude_formatted: "80.270700° E",
      received_time: "2026-12-19 17:25:50",
      status: "RECEIVED",
      source: "DEMO DATA",
    },
    {
      message_id: "MSG_0021",
      sos_box_id: "SOS_004",
      category: "SUPPLIES",
      message: "Supplies required",
      latitude: 13.0827,
      longitude: 80.2707,
      latitude_formatted: "13.082700° N",
      longitude_formatted: "80.270700° E",
      received_time: "2026-12-19 17:24:10",
      status: "RECEIVED",
      source: "DEMO DATA",
    },
  ];

  const DEMO_LOGS = [
    "[DEMO DATA] 17:28:40 | Arduino SOS_001 -> NRF TX (code=1) -> RA6E2_MAIN RX",
    "[DEMO DATA] 17:28:40 | RA6E2_MAIN Packet validation OK (valid=182, invalid=4)",
    "[DEMO DATA] 17:28:40 | NEO-6M GPS_001 fix=DEMO GPS FIX (13.082700° N, 80.270700° E, alt=18.5 m, sats=9)",
    "[DEMO DATA] 17:28:40 | DA16600 WIFI_001 (HELIOS @ 192.168.4.1:9000, clients=2) -> Mobile Dashboard MSG_0024",
  ];

  const state = {
    demoMode: isStaticHost,
    soundEnabled: true,
    historyFilter: "ALL",
    searchQuery: "",
    liveState: null,
    liveMessages: [],
    liveLogs: [],
    seenMsgIds: new Set(),
    toastTimer: null,
    socket: null,
  };

  const els = {
    demoModeToggle: document.getElementById("demoModeToggle"),
    modeToggleLabel: document.getElementById("modeToggleLabel"),
    soundToggleBtn: document.getElementById("soundToggleBtn"),
    soundToggleLabel: document.getElementById("soundToggleLabel"),
    systemStatusPill: document.getElementById("systemStatusPill"),
    systemStatusText: document.getElementById("systemStatusText"),

    ra6e2Badge: document.getElementById("ra6e2Badge"),
    ra6e2Firmware: document.getElementById("ra6e2Firmware"),
    ra6e2Uptime: document.getElementById("ra6e2Uptime"),
    ra6e2Status: document.getElementById("ra6e2Status"),

    nrfBadge: document.getElementById("nrfBadge"),
    nrfInit: document.getElementById("nrfInit"),
    nrfStatus: document.getElementById("nrfStatus"),
    nrfPackets: document.getElementById("nrfPackets"),
    nrfValidPackets: document.getElementById("nrfValidPackets"),
    nrfInvalidPackets: document.getElementById("nrfInvalidPackets"),
    nrfLastTime: document.getElementById("nrfLastTime"),
    nrfRssi: document.getElementById("nrfRssi"),
    nrfChannel: document.getElementById("nrfChannel"),

    gpsBadge: document.getElementById("gpsBadge"),
    gpsFix: document.getElementById("gpsFix"),
    gpsLat: document.getElementById("gpsLat"),
    gpsLon: document.getElementById("gpsLon"),
    gpsAlt: document.getElementById("gpsAlt"),
    gpsSats: document.getElementById("gpsSats"),
    gpsQuality: document.getElementById("gpsQuality"),
    gpsLastUpdate: document.getElementById("gpsLastUpdate"),

    wifiBadge: document.getElementById("wifiBadge"),
    wifiMode: document.getElementById("wifiMode"),
    wifiSsid: document.getElementById("wifiSsid"),
    wifiIp: document.getElementById("wifiIp"),
    wifiTcpPort: document.getElementById("wifiTcpPort"),
    wifiClients: document.getElementById("wifiClients"),
    wifiStatus: document.getElementById("wifiStatus"),

    sosBoxBadge: document.getElementById("sosBoxBadge"),
    btnEmergency: document.getElementById("btnEmergency"),
    btnMedical: document.getElementById("btnMedical"),
    btnFood: document.getElementById("btnFood"),
    btnSupplies: document.getElementById("btnSupplies"),
    sosBoxTotal: document.getElementById("sosBoxTotal"),
    sosBoxLastReq: document.getElementById("sosBoxLastReq"),
    sosBoxLastComm: document.getElementById("sosBoxLastComm"),
    sosBoxStatus: document.getElementById("sosBoxStatus"),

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

    archModeBadge: document.getElementById("archModeBadge"),
    eventLogBox: document.getElementById("eventLogBox"),

    alertToast: document.getElementById("alertToast"),
    alertToastTitle: document.getElementById("alertToastTitle"),
    alertToastText: document.getElementById("alertToastText"),
    alertToastClose: document.getElementById("alertToastClose"),
  };

  if (els.demoModeToggle) {
    els.demoModeToggle.checked = state.demoMode;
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

  function appendLiveLog(line) {
    state.liveLogs.unshift(line);
    if (state.liveLogs.length > 30) state.liveLogs.length = 30;
  }

  function renderTelemetry(hw) {
    const isDemo = state.demoMode;
    els.modeToggleLabel.textContent = isDemo ? "DEMONSTRATION MODE" : "LIVE HARDWARE MODE";

    if (isDemo) {
      els.systemStatusPill.dataset.state = "waiting";
      els.systemStatusText.textContent = "DEMO DATA";
    } else if (hw && hw.hardware_connected) {
      els.systemStatusPill.dataset.state = "connected";
      els.systemStatusText.textContent = "LIVE HARDWARE";
    } else {
      els.systemStatusPill.dataset.state = "waiting";
      els.systemStatusText.textContent = "WAITING FOR HARDWARE";
    }

    // 1. Renesas RA6E2
    const ctrl = (hw && hw.controller) || {};
    const ctrlOnline = Boolean(hw && hw.hardware_connected);
    els.ra6e2Firmware.textContent = ctrl.firmware || "WAITING";
    els.ra6e2Uptime.textContent = ctrl.uptime || "--";
    els.ra6e2Status.textContent = ctrl.status || "UNKNOWN";
    els.ra6e2Badge.textContent = isDemo ? "DEMO DATA" : (ctrlOnline ? "LIVE HARDWARE" : "WAITING FOR LIVE DATA");
    els.ra6e2Badge.className = `badge ${isDemo ? "badge-amber" : (ctrlOnline ? "badge-green" : "badge-neutral")}`;

    // 2. NRF Wireless Module
    const nrf = (hw && hw.nrf) || {};
    const nrfActive = nrf.status === "ACTIVE" || nrf.status === "DEMO RECEIVING";
    els.nrfInit.textContent = nrf.initialization || "UNKNOWN";
    els.nrfStatus.textContent = nrf.status || "NO SIGNAL";
    els.nrfPackets.textContent = String(nrf.packet_count ?? 0);
    els.nrfValidPackets.textContent = String(nrf.valid_packets ?? 0);
    els.nrfInvalidPackets.textContent = String(nrf.invalid_packets ?? 0);
    els.nrfLastTime.textContent = nrf.last_packet_time || "--";
    els.nrfRssi.textContent = nrf.rssi_dbm != null ? `${nrf.rssi_dbm} dBm` : "N/A";
    els.nrfChannel.textContent = nrf.channel != null ? `CH ${nrf.channel}` : "--";
    els.nrfBadge.textContent = isDemo ? "DEMO DATA" : (nrfActive ? "LIVE HARDWARE" : "WAITING FOR LIVE DATA");
    els.nrfBadge.className = `badge ${isDemo ? "badge-amber" : (nrfActive ? "badge-green" : "badge-neutral")}`;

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
    els.gpsBadge.textContent = isDemo ? "DEMO DATA" : (hasFix ? "LIVE HARDWARE" : "WAITING FOR GPS FIX");
    els.gpsBadge.className = `badge ${isDemo ? "badge-amber" : (hasFix ? "badge-green" : "badge-neutral")}`;

    // 4. DA16600 Wi-Fi Pmod
    const wifi = (hw && hw.da16600) || {};
    const wifiOnline = Boolean(hw && hw.hardware_connected);
    els.wifiMode.textContent = wifi.wifi_mode || "SoftAP (intended)";
    els.wifiSsid.textContent = wifi.ssid || "HELIOS (intended)";
    els.wifiIp.textContent = wifi.server_ip || "--";
    els.wifiTcpPort.textContent = String(wifi.tcp_port ?? "9000 (intended)");
    els.wifiClients.textContent = String(wifi.tcp_clients ?? 0);
    els.wifiStatus.textContent = wifi.status || "UNKNOWN";
    els.wifiBadge.textContent = isDemo ? "DEMO DATA" : (wifiOnline ? "LIVE HARDWARE" : "WAITING FOR LIVE DATA");
    els.wifiBadge.className = `badge ${isDemo ? "badge-amber" : (wifiOnline ? "badge-green" : "badge-neutral")}`;

    // 5. Arduino SOS Box (SOS_001)
    const boxes = (hw && Array.isArray(hw.sos_boxes)) ? hw.sos_boxes : [];
    const box1 = boxes.find((b) => b.sos_box_id === "SOS_001") || boxes[0] || null;
    if (box1) {
      els.sosBoxTotal.textContent = String(box1.valid_requests ?? 0);
      els.sosBoxLastReq.textContent = box1.last_category || "--";
      els.sosBoxLastComm.textContent = box1.last_communication_time || "--";
      els.sosBoxStatus.textContent = box1.status || "ACTIVE";
      els.sosBoxBadge.textContent = isDemo ? "DEMO DATA" : (box1.status === "ACTIVE" ? "LIVE HARDWARE" : "TIMEOUT");
      els.sosBoxBadge.className = `badge ${isDemo ? "badge-amber" : (box1.status === "ACTIVE" ? "badge-green" : "badge-neutral")}`;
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
    const isDemo = state.demoMode;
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

    els.emergencyModeBadge.textContent = isDemo ? "DEMO DATA" : "LIVE HARDWARE";
    els.emergencyModeBadge.className = `badge ${isDemo ? "badge-amber" : "badge-green"}`;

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
        const statusCls = isDemo ? "badge-amber" : (box.status === "ACTIVE" ? "badge-green" : "badge-neutral");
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
    const isDemo = state.demoMode;
    els.liveMsgSourceBadge.textContent = isDemo ? "DEMO DATA" : "LIVE HARDWARE";
    els.liveMsgSourceBadge.className = `badge ${isDemo ? "badge-amber" : "badge-green"}`;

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
        const srcBadge = isDemo ? "DEMO DATA" : escapeHtml(msg.source || "LIVE HARDWARE");
        const srcCls = isDemo ? "is-sample" : "is-live";
        return `
          <article class="msg-card card-${cat} ${isLatest ? "is-latest" : ""}">
            <div class="msg-card-top">
              <div class="msg-id-group">
                <span class="msg-id">${escapeHtml(msg.message_id)}</span>
                <span class="msg-source-tag ${srcCls}">${srcBadge}</span>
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
    const isDemo = state.demoMode;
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
            <td class="mono">${isDemo ? "DEMO DATA" : escapeHtml(msg.source || "LIVE")}</td>
          </tr>
        `;
      })
      .join("");
  }

  function renderEventLog() {
    const isDemo = state.demoMode;
    els.archModeBadge.textContent = isDemo ? "DEMO DATA" : "LIVE HARDWARE";
    els.archModeBadge.className = `badge ${isDemo ? "badge-amber" : "badge-green"}`;

    const lines = isDemo ? DEMO_LOGS : state.liveLogs;
    if (!lines.length) {
      els.eventLogBox.innerHTML = `<div class="event-log-line">[LIVE HARDWARE] Waiting for RA6E2 / NRF / DA16600 events...</div>`;
      return;
    }
    els.eventLogBox.innerHTML = lines
      .map((l) => `<div class="event-log-line ${isDemo ? "is-demo" : "is-live"}">${escapeHtml(l)}</div>`)
      .join("");
  }

  function renderAll() {
    const activeState = state.demoMode ? DEMO_STATE : state.liveState;
    const activeMessages = state.demoMode ? DEMO_MESSAGES : state.liveMessages;
    renderTelemetry(activeState);
    renderAnalyticsAndBoxes(activeState, activeMessages);
    renderLiveMessages(activeMessages);
    renderHistory(activeMessages);
    renderEventLog();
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
      if (data.state && data.state.hardware_connected && state.demoMode) {
        state.demoMode = false;
        if (els.demoModeToggle) els.demoModeToggle.checked = false;
      }
      if (incoming.length && state.seenMsgIds.size > 0 && !state.seenMsgIds.has(incoming[0].message_id)) {
        showToast(incoming[0]);
        playAlertBeep();
        appendLiveLog(`[LIVE] ${incoming[0].received_time} | ${incoming[0].sos_box_id} -> ${incoming[0].message_id} (${incoming[0].category})`);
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
          if (payload.state.hardware_connected && state.demoMode) {
            state.demoMode = false;
            if (els.demoModeToggle) els.demoModeToggle.checked = false;
          }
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
          appendLiveLog(`[LIVE] ${payload.message.received_time} | ${payload.message.sos_box_id} -> ${payload.message.message_id} (${payload.message.category})`);
          if (state.demoMode) {
            state.demoMode = false;
            if (els.demoModeToggle) els.demoModeToggle.checked = false;
          }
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
  if (els.demoModeToggle) {
    els.demoModeToggle.addEventListener("change", (e) => {
      state.demoMode = Boolean(e.target.checked);
      renderAll();
    });
  }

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
      renderHistory(state.demoMode ? DEMO_MESSAGES : state.liveMessages);
    });
  }

  renderAll();
  fetchLiveState();
  connectSocketIfAvailable();
  if (!isStaticHost) {
    setInterval(fetchLiveState, 2000);
  }
})();

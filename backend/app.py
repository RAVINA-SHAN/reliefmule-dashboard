"""RELIEFMULE UAV Emergency Monitoring Dashboard — Backend Server.

Architecture:
  Arduino SOS BOX -> NRF TX -> NRF RX -> Renesas RA6E2 -> DA16600 Wi-Fi -> Local Mobile Dashboard

Features:
- TCP JSON-line listener (port 9000) for DA16600 socket streaming.
- HTTP REST + Socket.IO (port 5000) for real-time local Wi-Fi dashboard updates.
- Strict packet validation, duplicate detection, multi-SOS-box timeout tracking,
  and analytics computed directly from validated message records.
- Zero fake hardware data: all live fields remain in waiting/unavailable states until
  real RA6E2/NRF packets arrive.
"""

from __future__ import annotations

import json
import os
import socket
import threading
import time
from datetime import datetime
from typing import Any, Dict, List, Optional, Tuple

from flask import Flask, jsonify, request, send_from_directory
from flask_socketio import SocketIO

from protocol import (
    ProtocolError,
    VALID_STATUSES,
    format_coord,
    parse_sos_packet,
)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DASHBOARD_DIR = os.path.abspath(os.path.join(BASE_DIR, ".."))

HTTP_PORT = int(os.environ.get("RELIEFMULE_HTTP_PORT", "5000"))
TCP_PORT = int(os.environ.get("RELIEFMULE_TCP_PORT", "9000"))
WIFI_SSID = os.environ.get("RELIEFMULE_WIFI_SSID", "HELIOS")
SOS_BOX_TIMEOUT_SEC = float(os.environ.get("RELIEFMULE_BOX_TIMEOUT_SEC", "60"))


def detect_local_ipv4() -> str:
    """Detect local LAN/hotspot IPv4 address without requiring internet access."""
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("192.168.137.1", 80))
            return s.getsockname()[0]
    except OSError:
        try:
            return socket.gethostbyname(socket.gethostname())
        except OSError:
            return "127.0.0.1"


app = Flask(__name__, static_folder=DASHBOARD_DIR, static_url_path="")
app.config["SECRET_KEY"] = "reliefmule-local-vlsi-2026"
socketio = SocketIO(app, cors_allowed_origins="*", async_mode="threading")


@app.after_request
def add_cors_headers(response: Any) -> Any:
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    return response


state_lock = threading.Lock()
message_seq = 0
duplicate_packet_count = 0
seen_packet_keys: set[Tuple[str, Any]] = set()
sos_boxes_registry: Dict[str, Dict[str, Any]] = {}
live_messages: List[Dict[str, Any]] = []

live_state: Dict[str, Any] = {
    "hardware_connected": False,
    "last_packet_at": None,
    "controller": {
        "device_id": "RA6E2_MAIN",
        "board": "BGK-RA6E2",
        "mcu": "R7FA6E2BB3CFM",
        "iclk": "200 MHz",
        "pclka": "100 MHz",
        "pclkb": "50 MHz",
        "pclkd": "100 MHz",
        "firmware": "WAITING",
        "uptime": "--",
        "status": "UNKNOWN",
    },
    "nrf": {
        "device_id": "NRF_001",
        "initialization": "UNKNOWN",
        "status": "NO SIGNAL",
        "rssi_dbm": None,
        "channel": None,
        "packet_count": 0,
        "valid_packets": 0,
        "invalid_packets": 0,
        "last_packet_time": "--",
    },
    "gps": {
        "device_id": "GPS_001",
        "fix": "NO FIX",
        "quality": "0 / NO FIX",
        "satellites": None,
        "latitude": None,
        "longitude": None,
        "altitude": "--",
        "latitude_formatted": "--",
        "longitude_formatted": "--",
        "last_update": "--",
    },
    "mpu": {
        "device_id": "IMU_001",
        "detected": "NOT INSTALLED",
        "status": "NOT IN CURRENT HARDWARE LIST",
        "accel_xyz": "N/A",
        "gyro_xyz": "N/A",
        "pitch": None,
        "roll": None,
        "yaw": None,
    },
    "da16600": {
        "device_id": "WIFI_001",
        "status": "UNKNOWN",
        "wifi_mode": "SoftAP (intended)",
        "ssid": f"{WIFI_SSID} (intended)",
        "server_ip": "--",
        "http_port": HTTP_PORT,
        "tcp_port": f"{TCP_PORT} (intended)",
        "tcp_clients": 0,
        "internet_required": False,
    },
}


def compute_analytics() -> Dict[str, Any]:
    """Compute all request and box analytics directly from validated message records."""
    by_category = {"EMERGENCY": 0, "MEDICAL": 0, "FOOD": 0, "SUPPLIES": 0}
    by_status = {"RECEIVED": 0, "PENDING": 0, "ACKNOWLEDGED": 0}
    unique_boxes = set()
    gps_available_count = 0

    for msg in live_messages:
        cat = msg.get("category")
        if cat in by_category:
            by_category[cat] += 1
        st = msg.get("status", "RECEIVED")
        if st in by_status:
            by_status[st] += 1
        if msg.get("sos_box_id"):
            unique_boxes.add(msg["sos_box_id"])
        if msg.get("latitude") is not None and msg.get("longitude") is not None:
            gps_available_count += 1

    active_boxes = sum(1 for b in get_sos_boxes_snapshot() if b["status"] == "ACTIVE")

    return {
        "total_requests": len(live_messages),
        "by_category": by_category,
        "by_status": by_status,
        "unique_sos_boxes": len(unique_boxes),
        "active_sos_boxes": active_boxes,
        "duplicate_packets": duplicate_packet_count,
        "gps_available_count": gps_available_count,
        "latest_message_id": live_messages[0]["message_id"] if live_messages else None,
    }


def get_sos_boxes_snapshot() -> List[Dict[str, Any]]:
    """Return per-SOS-box status using real communication timeout evaluation."""
    now_mono = time.monotonic()
    boxes: List[Dict[str, Any]] = []
    for box_id, entry in sos_boxes_registry.items():
        elapsed = now_mono - entry["last_seen_monotonic"]
        is_active = elapsed <= SOS_BOX_TIMEOUT_SEC
        boxes.append({
            "sos_box_id": box_id,
            "last_message": entry["last_message"],
            "last_communication_time": entry["last_communication_time"],
            "valid_requests": entry["valid_requests"],
            "last_category": entry["last_category"],
            "latitude": entry["latitude"],
            "longitude": entry["longitude"],
            "latitude_formatted": entry["latitude_formatted"],
            "longitude_formatted": entry["longitude_formatted"],
            "status": "ACTIVE" if is_active else "TIMEOUT",
        })
    boxes.sort(key=lambda b: b["last_communication_time"], reverse=True)
    return boxes


def _update_telemetry_fields(payload: Dict[str, Any]) -> None:
    """Update NRF, GPS, MPU, and DA16600 fields from an incoming hardware packet."""
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    live_state["hardware_connected"] = True
    live_state["last_packet_at"] = now_str
    live_state["controller"]["status"] = str(payload.get("controller_status", "ONLINE")).upper()
    if "firmware" in payload:
        live_state["controller"]["firmware"] = str(payload["firmware"])
    if "uptime" in payload:
        live_state["controller"]["uptime"] = str(payload["uptime"])

    live_state["da16600"]["status"] = "CONNECTED · HELIOS WI-FI"
    live_state["da16600"]["ssid"] = WIFI_SSID
    live_state["da16600"]["server_ip"] = detect_local_ipv4()
    live_state["da16600"]["tcp_port"] = str(TCP_PORT)

    nrf_in = payload.get("nrf")
    if isinstance(nrf_in, dict):
        live_state["nrf"]["initialization"] = str(nrf_in.get("initialization", "OK")).upper()
        live_state["nrf"]["status"] = str(nrf_in.get("status", "ACTIVE")).upper()
        live_state["nrf"]["last_packet_time"] = now_str
        if "rssi_dbm" in nrf_in:
            live_state["nrf"]["rssi_dbm"] = nrf_in["rssi_dbm"]
        if "channel" in nrf_in:
            live_state["nrf"]["channel"] = nrf_in["channel"]
        if "packet_count" in nrf_in:
            live_state["nrf"]["packet_count"] = nrf_in["packet_count"]
        if "valid_packets" in nrf_in:
            live_state["nrf"]["valid_packets"] = nrf_in["valid_packets"]
        if "invalid_packets" in nrf_in:
            live_state["nrf"]["invalid_packets"] = nrf_in["invalid_packets"]

    gps_in = payload.get("gps")
    if isinstance(gps_in, dict):
        lat = gps_in.get("lat")
        lon = gps_in.get("lon")
        if lat is not None and lon is not None:
            live_state["gps"]["latitude"] = float(lat)
            live_state["gps"]["longitude"] = float(lon)
            live_state["gps"]["latitude_formatted"] = format_coord(float(lat), "N", "S")
            live_state["gps"]["longitude_formatted"] = format_coord(float(lon), "E", "W")
            live_state["gps"]["fix"] = str(gps_in.get("fix", "GPS FIXED")).upper()
            live_state["gps"]["quality"] = str(gps_in.get("quality", "3D FIX")).upper()
            live_state["gps"]["last_update"] = now_str
            if "altitude" in gps_in:
                live_state["gps"]["altitude"] = f"{gps_in['altitude']} m"
        elif "fix" in gps_in and str(gps_in["fix"]).upper() in {"NO FIX", "NO GPS FIX"}:
            live_state["gps"]["fix"] = "NO FIX"
            live_state["gps"]["quality"] = "0 / NO FIX"
            live_state["gps"]["latitude"] = None
            live_state["gps"]["longitude"] = None
            live_state["gps"]["latitude_formatted"] = "--"
            live_state["gps"]["longitude_formatted"] = "--"
        if "satellites" in gps_in:
            live_state["gps"]["satellites"] = gps_in["satellites"]

    mpu_in = payload.get("mpu")
    if isinstance(mpu_in, dict):
        live_state["mpu"]["detected"] = str(mpu_in.get("detected", "DETECTED")).upper()
        live_state["mpu"]["status"] = str(mpu_in.get("status", "ACTIVE")).upper()
        for key in ("pitch", "roll", "yaw", "accel_xyz", "gyro_xyz"):
            if key in mpu_in:
                live_state["mpu"][key] = mpu_in[key]


def _build_state_snapshot() -> Dict[str, Any]:
    snap = json.loads(json.dumps(live_state))
    snap["analytics"] = compute_analytics()
    snap["sos_boxes"] = get_sos_boxes_snapshot()
    return snap


def ingest_packet(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Process an incoming JSON packet from RA6E2 (SOS packet or telemetry)."""
    global message_seq, duplicate_packet_count

    if not isinstance(payload, dict):
        raise ProtocolError("JSON payload must be an object.")

    pkt_type = str(payload.get("type") or "").strip().lower()
    is_sos = (
        pkt_type in {"sos_message", "sos", "sos_event", "message"}
        or "sos_id" in payload
        or "sos_box_id" in payload
        or "box_id" in payload
        or "request_code" in payload
    )

    with state_lock:
        _update_telemetry_fields(payload)

        if is_sos:
            latest_gps: Optional[Dict[str, Any]] = None
            if live_state["gps"]["latitude"] is not None and live_state["gps"]["longitude"] is not None:
                latest_gps = {
                    "latitude": live_state["gps"]["latitude"],
                    "longitude": live_state["gps"]["longitude"],
                }

            message_seq += 1
            msg_record = parse_sos_packet(payload, message_seq, latest_valid_gps=latest_gps)

            # Duplicate packet detection using (sos_box_id, sequence) or message_id
            if msg_record["sequence"] is not None:
                dedup_key: Tuple[str, Any] = (msg_record["sos_box_id"], ("seq", msg_record["sequence"]))
            else:
                dedup_key = (msg_record["sos_box_id"], ("id", msg_record["message_id"]))

            if dedup_key in seen_packet_keys:
                duplicate_packet_count += 1
                snapshot = _build_state_snapshot()
                socketio.emit("telemetry_update", {"state": snapshot})
                return {
                    "accepted": True,
                    "duplicate": True,
                    "kind": "duplicate_ignored",
                    "analytics": snapshot["analytics"],
                }

            seen_packet_keys.add(dedup_key)
            live_messages.insert(0, msg_record)

            # Update NRF packet counters if not explicitly supplied
            if not (isinstance(payload.get("nrf"), dict) and "packet_count" in payload["nrf"]):
                live_state["nrf"]["packet_count"] += 1
            live_state["nrf"]["valid_packets"] += 1
            live_state["nrf"]["initialization"] = "OK"
            live_state["nrf"]["status"] = "ACTIVE"
            live_state["nrf"]["last_packet_time"] = msg_record["received_time"]

            # Update multi-SOS-box registry
            box_id = msg_record["sos_box_id"]
            prev_count = sos_boxes_registry.get(box_id, {}).get("valid_requests", 0)
            sos_boxes_registry[box_id] = {
                "last_message": msg_record["message"],
                "last_communication_time": msg_record["received_time"],
                "last_seen_monotonic": time.monotonic(),
                "valid_requests": prev_count + 1,
                "last_category": msg_record["category"],
                "latitude": msg_record["latitude"],
                "longitude": msg_record["longitude"],
                "latitude_formatted": msg_record["latitude_formatted"],
                "longitude_formatted": msg_record["longitude_formatted"],
            }

            snapshot = _build_state_snapshot()
            socketio.emit("new_message", {"message": msg_record, "state": snapshot})
            return {
                "accepted": True,
                "duplicate": False,
                "kind": "sos_message",
                "message": msg_record,
                "analytics": snapshot["analytics"],
            }

        snapshot = _build_state_snapshot()
        socketio.emit("telemetry_update", {"state": snapshot})
        return {"accepted": True, "duplicate": False, "kind": "telemetry"}


def _tcp_client_worker(conn: socket.socket, addr: tuple[str, int]) -> None:
    """Read newline-delimited JSON packets from a connected DA16600 TCP client."""
    with state_lock:
        live_state["da16600"]["tcp_clients"] += 1
        live_state["da16600"]["status"] = "CONNECTED · TCP CLIENT"
        snapshot = _build_state_snapshot()
    socketio.emit("telemetry_update", {"state": snapshot})

    buffer = ""
    try:
        with conn:
            while True:
                chunk = conn.recv(4096)
                if not chunk:
                    break
                buffer += chunk.decode("utf-8", errors="replace")
                while "\n" in buffer:
                    line, buffer = buffer.split("\n", 1)
                    line = line.strip()
                    if not line:
                        continue
                    try:
                        data = json.loads(line)
                        result = ingest_packet(data)
                        ack = json.dumps({"ok": True, **result}) + "\n"
                        conn.sendall(ack.encode("utf-8"))
                    except (json.JSONDecodeError, ProtocolError) as exc:
                        err = json.dumps({"ok": False, "error": str(exc)}) + "\n"
                        conn.sendall(err.encode("utf-8"))
    except OSError:
        pass
    finally:
        with state_lock:
            live_state["da16600"]["tcp_clients"] = max(0, live_state["da16600"]["tcp_clients"] - 1)
            if live_state["da16600"]["tcp_clients"] == 0:
                live_state["da16600"]["status"] = "WAITING FOR HARDWARE"
            snapshot = _build_state_snapshot()
        socketio.emit("telemetry_update", {"state": snapshot})


def start_tcp_server() -> None:
    """Start background TCP JSON-line server for DA16600 connections."""
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind(("0.0.0.0", TCP_PORT))
    srv.listen(8)

    def accept_loop() -> None:
        while True:
            conn, addr = srv.accept()
            threading.Thread(target=_tcp_client_worker, args=(conn, addr), daemon=True).start()

    threading.Thread(target=accept_loop, daemon=True).start()


@app.route("/")
def serve_index() -> Any:
    return send_from_directory(DASHBOARD_DIR, "index.html")


@app.route("/api/health", methods=["GET"])
def api_health() -> Any:
    return jsonify({
        "status": "ok",
        "project": "RELIEFMULE UAV Emergency Monitoring Dashboard",
        "wifi_ssid": WIFI_SSID,
        "local_ip": detect_local_ipv4(),
        "http_port": HTTP_PORT,
        "tcp_port": TCP_PORT,
    })


@app.route("/api/state", methods=["GET"])
def api_state() -> Any:
    with state_lock:
        return jsonify({
            "state": _build_state_snapshot(),
            "messages": live_messages,
        })


@app.route("/api/analytics", methods=["GET"])
def api_analytics() -> Any:
    with state_lock:
        return jsonify(compute_analytics())


@app.route("/api/boxes", methods=["GET"])
def api_boxes() -> Any:
    with state_lock:
        return jsonify({"sos_boxes": get_sos_boxes_snapshot()})


@app.route("/api/message", methods=["POST"])
@app.route("/api/telemetry", methods=["POST"])
def api_ingest() -> Any:
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict):
        return jsonify({"ok": False, "error": "Expected JSON object body"}), 400
    try:
        result = ingest_packet(payload)
        return jsonify({"ok": True, **result}), 200
    except ProtocolError as exc:
        return jsonify({"ok": False, "error": str(exc)}), 400


@app.route("/api/message/<message_id>/status", methods=["POST"])
def api_update_message_status(message_id: str) -> Any:
    payload = request.get_json(silent=True)
    if not isinstance(payload, dict) or "status" not in payload:
        return jsonify({"ok": False, "error": "Expected JSON body with 'status'"}), 400
    new_status = str(payload["status"]).strip().upper()
    if new_status not in VALID_STATUSES:
        return jsonify({"ok": False, "error": f"Status must be one of {sorted(VALID_STATUSES)}"}), 400

    with state_lock:
        target = next((m for m in live_messages if m["message_id"] == message_id), None)
        if not target:
            return jsonify({"ok": False, "error": "Message ID not found"}), 404
        target["status"] = new_status
        target["comm_status"] = new_status
        snapshot = _build_state_snapshot()
        socketio.emit("telemetry_update", {"state": snapshot})
        return jsonify({"ok": True, "message": target, "analytics": snapshot["analytics"]}), 200


if __name__ == "__main__":
    start_tcp_server()
    local_ip = detect_local_ipv4()
    print("=" * 64)
    print("  RELIEFMULE UAV EMERGENCY MONITORING DASHBOARD")
    print("=" * 64)
    print(f"  Local Wi-Fi SSID : {WIFI_SSID} (No Internet Required)")
    print(f"  Mobile Dashboard : http://{local_ip}:{HTTP_PORT}")
    print(f"  RA6E2 TCP Stream : {local_ip}:{TCP_PORT}")
    print(f"  HTTP Ingest API  : http://{local_ip}:{HTTP_PORT}/api/message")
    print("=" * 64)
    socketio.run(app, host="0.0.0.0", port=HTTP_PORT, allow_unsafe_werkzeug=True)

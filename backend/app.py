"""RELIEFMULE UAV Emergency Monitoring Dashboard — Backend Server.

Supports:
1. Direct TCP JSON-line stream from Renesas RA6E2 + DA16600 on port 9000.
2. HTTP REST ingestion (POST /api/message, POST /api/telemetry) on port 5000.
3. Real-time WebSocket (Socket.IO) push to mobile/desktop browsers on local Wi-Fi (HELIOS).
4. Zero fake live hardware data: all live fields remain in 'WAITING' state until real packets arrive.
"""

from __future__ import annotations

import json
import os
import socket
import threading
from datetime import datetime
from typing import Any, Dict, List

from flask import Flask, jsonify, request, send_from_directory
from flask_socketio import SocketIO

from protocol import (
    ProtocolError,
    format_coord,
    get_sample_preview_messages,
    parse_sos_message,
)

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DASHBOARD_DIR = os.path.abspath(os.path.join(BASE_DIR, ".."))

HTTP_PORT = int(os.environ.get("RELIEFMULE_HTTP_PORT", "5000"))
TCP_PORT = int(os.environ.get("RELIEFMULE_TCP_PORT", "9000"))
WIFI_SSID = os.environ.get("RELIEFMULE_WIFI_SSID", "HELIOS")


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
    """Allow GitHub Pages or external mobile browsers to query the local/tunneled bridge."""
    response.headers["Access-Control-Allow-Origin"] = "*"
    response.headers["Access-Control-Allow-Headers"] = "Content-Type, Authorization"
    response.headers["Access-Control-Allow-Methods"] = "GET, POST, OPTIONS"
    return response

state_lock = threading.Lock()
message_seq = 0

live_state: Dict[str, Any] = {
    "hardware_connected": False,
    "last_packet_at": None,
    "nrf": {
        "status": "WAITING FOR SIGNAL",
        "rssi_dbm": None,
        "channel": None,
        "packet_count": 0,
    },
    "gps": {
        "fix": "WAITING FOR GPS",
        "satellites": None,
        "latitude": None,
        "longitude": None,
        "latitude_formatted": "---",
        "longitude_formatted": "---",
    },
    "mpu": {
        "status": "WAITING FOR SENSOR",
        "pitch": None,
        "roll": None,
        "yaw": None,
        "accel_z": None,
    },
    "emergency_summary": {
        "total": 0,
        "emergency": 0,
        "medical": 0,
        "food": 0,
        "active_boxes": [],
        "latest_category": None,
    },
    "da16600": {
        "status": "LISTENING (LOCAL WI-FI)",
        "ssid": WIFI_SSID,
        "server_ip": detect_local_ipv4(),
        "http_port": HTTP_PORT,
        "tcp_port": TCP_PORT,
        "tcp_clients": 0,
        "internet_required": False,
    },
}

live_messages: List[Dict[str, Any]] = []


def _update_telemetry_fields(payload: Dict[str, Any]) -> None:
    """Update NRF, GPS, MPU, and DA16600 fields from an incoming hardware packet."""
    now_str = datetime.now().strftime("%Y-%m-%d %H:%M:%S")
    live_state["hardware_connected"] = True
    live_state["last_packet_at"] = now_str
    live_state["da16600"]["status"] = "CONNECTED · STREAMING"
    live_state["da16600"]["server_ip"] = detect_local_ipv4()

    nrf_in = payload.get("nrf")
    if isinstance(nrf_in, dict):
        if "status" in nrf_in:
            live_state["nrf"]["status"] = str(nrf_in["status"]).upper()
        elif "rssi_dbm" in nrf_in:
            live_state["nrf"]["status"] = "ACTIVE"
        if "rssi_dbm" in nrf_in:
            live_state["nrf"]["rssi_dbm"] = nrf_in["rssi_dbm"]
        if "channel" in nrf_in:
            live_state["nrf"]["channel"] = nrf_in["channel"]
        if "packet_count" in nrf_in:
            live_state["nrf"]["packet_count"] = nrf_in["packet_count"]

    gps_in = payload.get("gps")
    if isinstance(gps_in, dict):
        lat = gps_in.get("lat")
        lon = gps_in.get("lon")
        if lat is not None:
            live_state["gps"]["latitude"] = float(lat)
            live_state["gps"]["latitude_formatted"] = format_coord(float(lat), "N", "S")
        if lon is not None:
            live_state["gps"]["longitude"] = float(lon)
            live_state["gps"]["longitude_formatted"] = format_coord(float(lon), "E", "W")
        if "fix" in gps_in:
            live_state["gps"]["fix"] = str(gps_in["fix"]).upper()
        elif lat is not None and lon is not None:
            live_state["gps"]["fix"] = "3D FIX"
        if "satellites" in gps_in:
            live_state["gps"]["satellites"] = gps_in["satellites"]

    mpu_in = payload.get("mpu")
    if isinstance(mpu_in, dict):
        for key in ("pitch", "roll", "yaw", "accel_z"):
            if key in mpu_in:
                live_state["mpu"][key] = mpu_in[key]
        live_state["mpu"]["status"] = str(mpu_in.get("status", "ACTIVE")).upper()


def ingest_packet(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Process an incoming JSON packet from RA6E2 (SOS message or telemetry)."""
    global message_seq

    pkt_type = str(payload.get("type") or "").strip().lower()
    is_sos = pkt_type in {"sos_message", "sos", "sos_event", "message"} or (
        "sos_box_id" in payload or "box_id" in payload
    )

    with state_lock:
        _update_telemetry_fields(payload)

        if is_sos and ("message" in payload or "text" in payload or "payload" in payload):
            message_seq += 1
            msg_record = parse_sos_message(payload, message_seq)
            live_messages.insert(0, msg_record)

            # Update NRF packet counter if not explicitly provided by firmware
            if not (isinstance(payload.get("nrf"), dict) and "packet_count" in payload["nrf"]):
                live_state["nrf"]["packet_count"] += 1
                live_state["nrf"]["status"] = "ACTIVE"

            # Update GPS from SOS packet if provided
            if msg_record["latitude"] is not None:
                live_state["gps"]["latitude"] = msg_record["latitude"]
                live_state["gps"]["latitude_formatted"] = msg_record["latitude_formatted"]
            if msg_record["longitude"] is not None:
                live_state["gps"]["longitude"] = msg_record["longitude"]
                live_state["gps"]["longitude_formatted"] = msg_record["longitude_formatted"]
            if msg_record["latitude"] is not None and live_state["gps"]["fix"] == "WAITING FOR GPS":
                live_state["gps"]["fix"] = "3D FIX"

            # Update Emergency Request Monitoring summary
            summary = live_state["emergency_summary"]
            summary["total"] += 1
            cat = msg_record["category"]
            if cat == "EMERGENCY":
                summary["emergency"] += 1
            elif cat == "MEDICAL":
                summary["medical"] += 1
            elif cat == "FOOD":
                summary["food"] += 1
            summary["latest_category"] = cat
            if msg_record["sos_box_id"] not in summary["active_boxes"]:
                summary["active_boxes"].append(msg_record["sos_box_id"])

            snapshot_state = json.loads(json.dumps(live_state))
            socketio.emit("new_message", {"message": msg_record, "state": snapshot_state})
            return {"accepted": True, "kind": "sos_message", "message": msg_record}

        snapshot_state = json.loads(json.dumps(live_state))
        socketio.emit("telemetry_update", {"state": snapshot_state})
        return {"accepted": True, "kind": "telemetry"}


def _tcp_client_worker(conn: socket.socket, addr: tuple[str, int]) -> None:
    """Read newline-delimited JSON packets from a connected DA16600 TCP client."""
    with state_lock:
        live_state["da16600"]["tcp_clients"] += 1
        live_state["da16600"]["status"] = "CONNECTED · TCP CLIENT"
        snapshot = json.loads(json.dumps(live_state))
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
                        ack = json.dumps({"ok": True, "kind": result["kind"]}) + "\n"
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
                live_state["da16600"]["status"] = "LISTENING (LOCAL WI-FI)"
            snapshot = json.loads(json.dumps(live_state))
        socketio.emit("telemetry_update", {"state": snapshot})


def start_tcp_server() -> None:
    """Start the background TCP JSON-line server for DA16600 connections."""
    srv = socket.socket(socket.AF_INET, socket.SOCK_STREAM)
    srv.setsockopt(socket.SOL_SOCKET, socket.SO_REUSEADDR, 1)
    srv.bind(("0.0.0.0", TCP_PORT))
    srv.listen(8)

    def accept_loop() -> None:
        while True:
            conn, addr = srv.accept()
            t = threading.Thread(target=_tcp_client_worker, args=(conn, addr), daemon=True)
            t.start()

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
            "state": live_state,
            "messages": live_messages,
        })


@app.route("/api/sample-preview", methods=["GET"])
def api_sample_preview() -> Any:
    return jsonify({
        "is_sample": True,
        "messages": get_sample_preview_messages(),
    })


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

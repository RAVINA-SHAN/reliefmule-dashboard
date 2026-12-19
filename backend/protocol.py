"""Structured JSON protocol parser and validator for RELIEFMULE RA6E2 <-> Dashboard."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, Optional

CATEGORY_MAP = {
    "0": "EMERGENCY",
    "1": "MEDICAL",
    "2": "FOOD",
    "EMERGENCY": "EMERGENCY",
    "MEDICAL": "MEDICAL",
    "MEDICINE": "MEDICAL",
    "FOOD": "FOOD",
}


class ProtocolError(ValueError):
    """Raised when an incoming RA6E2 JSON packet is malformed."""


def format_coord(value: Optional[float], pos_dir: str, neg_dir: str) -> str:
    """Format a decimal degree coordinate into e.g. '11.0168° N'."""
    if value is None:
        return "---"
    direction = pos_dir if value >= 0 else neg_dir
    return f"{abs(value):.4f}° {direction}"


def normalize_category(raw: Any) -> str:
    """Normalize numeric or string request category into EMERGENCY, MEDICAL, or FOOD."""
    if raw is None:
        return "EMERGENCY"
    key = str(raw).strip().upper()
    return CATEGORY_MAP.get(key, key if key in {"EMERGENCY", "MEDICAL", "FOOD"} else "EMERGENCY")


def _safe_float(val: Any) -> Optional[float]:
    if val is None or isinstance(val, bool):
        return None
    try:
        return float(val)
    except (TypeError, ValueError):
        return None


def _safe_int(val: Any) -> Optional[int]:
    if val is None or isinstance(val, bool):
        return None
    try:
        return int(val)
    except (TypeError, ValueError):
        return None


def parse_sos_message(payload: Dict[str, Any], seq_num: int) -> Dict[str, Any]:
    """Parse and normalize an incoming RA6E2 SOS packet into a dashboard message record."""
    if not isinstance(payload, dict):
        raise ProtocolError("JSON payload must be an object.")

    sos_box_id = str(
        payload.get("sos_box_id")
        or payload.get("box_id")
        or payload.get("sender")
        or ""
    ).strip()
    if not sos_box_id:
        raise ProtocolError("Missing required field 'sos_box_id'.")

    raw_msg = payload.get("message") or payload.get("text") or payload.get("payload")
    if raw_msg is None or not str(raw_msg).strip():
        raise ProtocolError("Missing required field 'message'.")

    category = normalize_category(payload.get("category") or payload.get("request") or payload.get("type_code"))

    gps_raw = payload.get("gps") if isinstance(payload.get("gps"), dict) else {}
    lat = _safe_float(gps_raw.get("lat") if "lat" in gps_raw else payload.get("lat") or payload.get("latitude"))
    lon = _safe_float(gps_raw.get("lon") if "lon" in gps_raw else payload.get("lon") or payload.get("longitude"))

    now = datetime.now()
    received_iso = str(payload.get("timestamp") or now.isoformat(timespec="seconds"))
    received_display = now.strftime("%Y-%m-%d %H:%M:%S")

    msg_id = str(payload.get("message_id") or f"MSG-{seq_num:03d}")
    comm_status = str(payload.get("comm_status") or payload.get("status") or "RECEIVED").upper()

    return {
        "message_id": msg_id,
        "received_at": received_display,
        "timestamp_iso": received_iso,
        "sos_box_id": sos_box_id,
        "category": category,
        "message": str(raw_msg).strip(),
        "latitude": lat,
        "longitude": lon,
        "latitude_formatted": format_coord(lat, "N", "S"),
        "longitude_formatted": format_coord(lon, "E", "W"),
        "comm_status": comm_status,
        "source": str(payload.get("source") or "RA6E2_NRF_DA16600"),
        "is_sample": False,
        "nrf": payload.get("nrf") if isinstance(payload.get("nrf"), dict) else None,
        "gps": gps_raw if gps_raw else None,
        "mpu": payload.get("mpu") if isinstance(payload.get("mpu"), dict) else None,
    }


def get_sample_preview_messages() -> list[Dict[str, Any]]:
    """Return the 3 UI Preview sample messages (never mixed with live hardware state)."""
    return [
        {
            "message_id": "Message 001",
            "received_at": "UI PREVIEW · SAMPLE",
            "timestamp_iso": "",
            "sos_box_id": "SOS_001",
            "category": "EMERGENCY",
            "message": "Immediate emergency assistance required.",
            "latitude": 11.0168,
            "longitude": 76.9558,
            "latitude_formatted": "11.0168° N",
            "longitude_formatted": "76.9558° E",
            "comm_status": "RECEIVED",
            "source": "SAMPLE PREVIEW",
            "is_sample": True,
        },
        {
            "message_id": "Message 002",
            "received_at": "UI PREVIEW · SAMPLE",
            "timestamp_iso": "",
            "sos_box_id": "SOS_002",
            "category": "MEDICAL",
            "message": "Medical assistance and medicines required.",
            "latitude": 11.0175,
            "longitude": 76.9562,
            "latitude_formatted": "11.0175° N",
            "longitude_formatted": "76.9562° E",
            "comm_status": "RECEIVED",
            "source": "SAMPLE PREVIEW",
            "is_sample": True,
        },
        {
            "message_id": "Message 003",
            "received_at": "UI PREVIEW · SAMPLE",
            "timestamp_iso": "",
            "sos_box_id": "SOS_003",
            "category": "FOOD",
            "message": "Food and drinking water required.",
            "latitude": 11.0180,
            "longitude": 76.9570,
            "latitude_formatted": "11.0180° N",
            "longitude_formatted": "76.9570° E",
            "comm_status": "RECEIVED",
            "source": "SAMPLE PREVIEW",
            "is_sample": True,
        },
    ]

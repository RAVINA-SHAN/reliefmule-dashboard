"""Structured NRF / RA6E2 JSON protocol parser and validator for RELIEFMULE."""

from __future__ import annotations

from datetime import datetime
from typing import Any, Dict, Optional

# Standard RA6E2 / SOS Box request_code mapping:
#   1 = EMERGENCY, 2 = MEDICAL, 3 = FOOD, 4 = SUPPLIES
REQUEST_CODE_MAP = {
    1: "EMERGENCY",
    2: "MEDICAL",
    3: "FOOD",
    4: "SUPPLIES",
}

# Arduino 1-byte raw code mapping (when protocol == "arduino_1byte" or code == 0)
ARDUINO_CODE_MAP = {
    0: "EMERGENCY",
    1: "MEDICAL",
    2: "FOOD",
    3: "SUPPLIES",
}

CATEGORY_STRING_MAP = {
    "EMERGENCY": "EMERGENCY",
    "MEDICAL": "MEDICAL",
    "MEDICINE": "MEDICAL",
    "FOOD": "FOOD",
    "FOOD_WATER": "FOOD",
    "SUPPLIES": "SUPPLIES",
}

DEFAULT_MESSAGES = {
    "EMERGENCY": "Immediate emergency assistance required.",
    "MEDICAL": "Medical assistance required.",
    "FOOD": "Food and drinking water required.",
    "SUPPLIES": "Emergency supplies required.",
}

VALID_STATUSES = {"RECEIVED", "PENDING", "ACKNOWLEDGED"}


class ProtocolError(ValueError):
    """Raised when an incoming RA6E2 / NRF JSON packet fails validation."""


def format_coord(value: Optional[float], pos_dir: str, neg_dir: str) -> str:
    """Format decimal degrees into e.g. '13.0827° N', or 'GPS UNAVAILABLE' when None."""
    if value is None:
        return "GPS UNAVAILABLE"
    direction = pos_dir if value >= 0 else neg_dir
    return f"{abs(value):.4f}° {direction}"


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


def decode_category(payload: Dict[str, Any]) -> str:
    """Decode request category from request_code, code, or category string."""
    if "category" in payload and payload["category"] is not None:
        raw_cat = str(payload["category"]).strip().upper()
        if raw_cat in CATEGORY_STRING_MAP:
            return CATEGORY_STRING_MAP[raw_cat]
        raise ProtocolError(f"Unsupported category '{payload['category']}'.")

    if "request" in payload and payload["request"] is not None:
        raw_req = str(payload["request"]).strip().upper()
        if raw_req in CATEGORY_STRING_MAP:
            return CATEGORY_STRING_MAP[raw_req]

    req_code = _safe_int(payload.get("request_code"))
    if req_code is not None:
        if req_code in REQUEST_CODE_MAP:
            return REQUEST_CODE_MAP[req_code]
        raise ProtocolError(f"Invalid request_code '{req_code}'. Expected 1..4.")

    raw_code = _safe_int(payload.get("code"))
    if raw_code is not None:
        if payload.get("protocol") == "arduino_1byte" or raw_code == 0:
            if raw_code in ARDUINO_CODE_MAP:
                return ARDUINO_CODE_MAP[raw_code]
        elif raw_code in REQUEST_CODE_MAP:
            return REQUEST_CODE_MAP[raw_code]
        raise ProtocolError(f"Invalid code '{raw_code}'.")

    raise ProtocolError("Missing emergency request category or request_code.")


def parse_sos_packet(
    payload: Dict[str, Any],
    fallback_seq: int,
    latest_valid_gps: Optional[Dict[str, Any]] = None,
) -> Dict[str, Any]:
    """Validate and convert an incoming NRF/RA6E2 packet into a structured dashboard record."""
    if not isinstance(payload, dict):
        raise ProtocolError("Packet payload must be a JSON object.")

    sos_box_id = str(
        payload.get("sos_box_id")
        or payload.get("sos_id")
        or payload.get("box_id")
        or ""
    ).strip()
    if not sos_box_id:
        raise ProtocolError("Missing required field 'sos_id' or 'sos_box_id'.")

    category = decode_category(payload)

    raw_msg = payload.get("message") or payload.get("text") or payload.get("payload")
    message_text = str(raw_msg).strip() if raw_msg is not None and str(raw_msg).strip() else DEFAULT_MESSAGES[category]

    seq_num = _safe_int(payload.get("sequence"))
    if seq_num is None:
        seq_num = _safe_int(payload.get("seq_num"))

    if payload.get("message_id"):
        msg_id = str(payload["message_id"]).strip()
    elif seq_num is not None:
        msg_id = f"MSG_{seq_num:04d}"
    else:
        msg_id = f"MSG_{fallback_seq:04d}"

    # Associate GPS only if packet has valid GPS or live hardware currently has a valid GPS fix
    gps_raw = payload.get("gps") if isinstance(payload.get("gps"), dict) else {}
    lat = _safe_float(gps_raw.get("lat") if "lat" in gps_raw else payload.get("latitude", payload.get("lat")))
    lon = _safe_float(gps_raw.get("lon") if "lon" in gps_raw else payload.get("longitude", payload.get("lon")))

    if (lat is None or lon is None) and latest_valid_gps:
        if latest_valid_gps.get("latitude") is not None and latest_valid_gps.get("longitude") is not None:
            lat = float(latest_valid_gps["latitude"])
            lon = float(latest_valid_gps["longitude"])

    now = datetime.now()
    received_time = str(payload.get("received_time") or payload.get("timestamp") or now.strftime("%Y-%m-%d %H:%M:%S"))

    raw_status = str(payload.get("status") or payload.get("comm_status") or "RECEIVED").strip().upper()
    status = raw_status if raw_status in VALID_STATUSES else "RECEIVED"

    source = str(payload.get("source") or "NRF").strip().upper()

    return {
        "message_id": msg_id,
        "sos_box_id": sos_box_id,
        "sequence": seq_num,
        "category": category,
        "message": message_text,
        "latitude": lat,
        "longitude": lon,
        "latitude_formatted": format_coord(lat, "N", "S"),
        "longitude_formatted": format_coord(lon, "E", "W"),
        "received_time": received_time,
        "received_at": received_time,
        "status": status,
        "comm_status": status,
        "source": source,
    }

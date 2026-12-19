# RELIEFMULE UAV Emergency Monitoring Dashboard

Real-time local emergency monitoring dashboard for the **RELIEFMULE** UAV rescue system (VLSI Design Contest demonstration).

## Communication Architecture

```
NRF SOS BOX  ->  NRF RECEIVER  ->  RENESAS RA6E2  ->  DA16600 Wi-Fi  ->  MOBILE DASHBOARD
```

- **Local Wi-Fi Hotspot (No Internet Required)**:
  - **SSID**: `HELIOS`
  - **Password**: `975975975`
- Connect both the **DA16600** module and your **mobile phone / laptop** to the `HELIOS` Wi-Fi network.

## Running the Dashboard

```powershell
cd "D:\rescue authority\backend"
python app.py
```

Open the printed local URL (e.g. `http://<laptop-ip>:5000`) on your laptop or mobile browser.

## Structured JSON Message Format (RA6E2 -> Dashboard)

Send newline-delimited JSON over **TCP port `9000`** (via DA16600) or HTTP `POST /api/message` on **port `5000`**:

```json
{
  "type": "sos_message",
  "message_id": "MSG-001",
  "sos_box_id": "SOS_001",
  "category": "EMERGENCY",
  "message": "Immediate emergency assistance required.",
  "gps": {
    "lat": 11.0168,
    "lon": 76.9558,
    "fix": "3D FIX",
    "satellites": 8
  },
  "nrf": {
    "rssi_dbm": -58,
    "channel": 76,
    "status": "ACTIVE"
  },
  "mpu": {
    "pitch": 1.2,
    "roll": -0.5,
    "yaw": 180.0,
    "status": "STABLE"
  },
  "comm_status": "RECEIVED"
}
```

Supported `category` values: `"EMERGENCY"` (or `0`), `"MEDICAL"` (or `1`), `"FOOD"` (or `2`).

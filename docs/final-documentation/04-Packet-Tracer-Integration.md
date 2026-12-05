# 04 Packet Tracer Integration

## Confirmed facts
- PT version target: 9.0.1.0858. Lab: `packet-tracer/CloudGuard-SmartHome.pkt`.
- 35 IoT devices registered in IoT Registration Server (per project context).
- MCP Script Engine typeof check (real, single call): `ioeProcess=undefined`, `ioeManager=undefined`.
- No `pt_send_raw` IoT API probing performed. No device scripts modified.

## Why central state extraction is not proven
- Registration Server states are visible in PT GUI (Home/Conditions/Editor pages).
- PT binary contains internal IoE strings (`ioeProcess.getDevicesInfo()`, `getDeviceSummary`, `ioeManager.devices[...]`) but these are internal to PT's embedded web/UI context, not an exposed external API.
- Mats2208 MCP has no IoE state tool; Script Engine context does not expose `ioeProcess/ioeManager`.

## Practical event-collection path (no IoT script changes)
**Selected and proven: SBC `RealHTTPClient` -> Raspberry Pi bridge -> AWS IoT Core.**
1. PT IoT Conditions have no external HTTP action, so the PoC uses one SBC (`PT-SBC-POC-DOOR`) running old-style JavaScript (no `require`).
2. The SBC calls `RealHTTPClient.post("http://10.13.233.103:8080/events", data, callback)` with a small JSON/form payload.
3. Raspberry Pi bridge (`/home/khaled/cloudguard-bridge/bridge.js`) normalizes, dedupes and publishes to AWS IoT Core over MQTT TLS.
4. EC2 M4 consumer subscribes, runs `DetectionPipeline`, and stores to PostgreSQL RDS.

The 35 IoT device scripts were not modified.

## Proven result (2026-12-05)
- PT SBC response: `STATUS: 200`, eventUid `fbf3f01a35f5ec7d0b7b724e617f20380a23b7dabaf2851b99aba160efb965a7`.
- Pi bridge: `publish ok` to `CloudGuard/test/events`.
- EC2 consumer: stored eventId `45f17d2a-c43c-4f64-8403-24a5dd381721`, score 0, level low.
- RDS read-back confirmed the row in `security_event`, `risk_assessment`, and `device`.

## Manual PT GUI steps (not automatable here)
1. Open `CloudGuard-SmartHome.pkt` (backup exists).
2. Confirm IOT-REG-SRV shows 35 registered devices.
3. Run the `cloudguard-poc` SBC program (already configured on `PT-SBC-POC-DOOR`).
4. Trigger the event (PT Run).
5. Capture evidence (PT STATUS/RESULT, Pi bridge log line, EC2 consumer line, RDS rows).

## Limitations
- Not all device states/events are expressible as PT Conditions; coverage of 35 devices is unproven.
- This yields **Security/State events** as available, not full continuous telemetry for all 35.

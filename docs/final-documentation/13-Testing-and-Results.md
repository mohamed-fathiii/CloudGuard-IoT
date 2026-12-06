# 13 Testing and Results

## Environment
- Windows local repo: `C:\Users\UseR\CloudGuard-IoT`
- Node: v24.18.0
- Python: 3.11.9
- npx tsx: v4.23.15

## Tests executed (real)

### 1) M4 unit tests (PASS)
Command:
```powershell
npx -y tsx --test src/tests/unit/*.test.ts
```
Result: **112 tests, 112 passed, 0 failed, 0 skipped** (includes pipeline, rules R1-R8, normalizer, correlation, simulator, e2e scenarios, ML features, risk scoring).

### 2) Local end-to-end proof (PASS - local chain)
Command:
```powershell
npx -y tsx src/scripts/e2e-local-proof.ts
```
Observed result (real):
- first ingest: `status=stored`, eventUid `4500e38a...2f3f`, rawId 1, score 0, level low, findings []
- duplicate ingest: `status=duplicate` (same eventUid)
- DB read-back: confirmed device `Door-Lock-Front`, event `FAILED_AUTHENTICATION`, source `packet_tracer_sbc`, normalized_severity `high`, score/level stored, finding_count 0, alert_count 0
- processing logs: bridge_receive ok -> m4 ok -> db_commit ok
- DB file written: `data/cloudguard-local-proof.db`

This proves: normalize/dedupe -> M4 processing -> real DB write -> real DB read-back.

### 3) Dashboard smoke (code present)
- `node src/dashboard/server.mjs` serves `/` and `/api/summary` from real DB (no external deps). Not left running as background service.

## Connectivity tests (real)
- Pi `10.13.233.103:22`: reachable from the Pi console; Pi `:8080` reachable from Windows (`GET /health` -> `{"ok":true,...,"mqtt":"connected"}`).
- EC2 `13.49.223.91:22`: filtered from Windows; EC2 operated by the user through AWS console/SSM.
- AWS IoT 8883: TLS reachable from Pi and EC2.
Evidence: PowerShell `Test-NetConnection`/`curl` from Windows, `openssl s_client`, and Pi/EC2 shell output run by the user.

### 4) Full chain proof: PT -> Pi -> AWS IoT -> EC2 M4 -> RDS (PASS - real PT event)
Date: 2026-12-05 (UTC)
- PT SBC `cloudguard-poc` POSTed a real event to Pi bridge `http://10.13.233.103:8080/events`.
- PT response: `STATUS: 200`, eventUid `fbf3f01a35f5ec7d0b7b724e617f20380a23b7dabaf2851b99aba160efb965a7`.
- Pi bridge log: `publish ok` (MQTT QoS1) to `CloudGuard/test/events`, clientId `CloudGuard-PT-Bridge-01`.
- EC2 consumer (clientId `CloudGuard-M4-Consumer-01`, `aws-iot-device-sdk-v2`) received the message and ran M4 `DetectionPipeline`, output:
  `{"status":"stored","eventId":"45f17d2a-c43c-4f64-8403-24a5dd381721","incidentId":null,"score":0,"level":"low"}`
- RDS read-back (real psql queries):
  - `device`: `PT-SBC-POC-DOOR`, type `IOT_DEVICE`, status `ONLINE`, environment `SIMULATION`, `is_simulated=true`.
  - `security_event`: `event_id=45f17d2a-c43c-4f64-8403-24a5dd381721`, `event_type=OTHER`, `severity=MEDIUM`, `raw_payload->>'eventUid'` equals the PT eventUid.
  - `risk_assessment`: `risk_score=0`, `risk_level=LOW`, `scoring_model_version=m4-v1`, explanation `No security findings detected.`

This proves the requested chain end to end with a real PT-originated event (no program-generated publish).

### 5) Operational persistence: systemd + auto-reconnect (PASS)
Date: 2026-12-05 (UTC)
- Pi: `cloudguard-bridge.service` installed, `enabled` + `active`; `bridge.js` v2 reconnects MQTT. `systemctl restart` returned to `mqtt connected` + `http listening`.
- EC2: `cloudguard-m4.service` installed, `enabled` + `active`; consumer v2 reconnects MQTT (5 s backoff, re-subscribe) and PostgreSQL; writes are transactional.
- Real PT event after the EC2 service started: PT `STATUS 200`, eventUid `3875b84e...ae14`; EC2 log `status:"stored"`, eventId `cc1370bc-b0d0-4ea6-9aa0-11948664f861`, score 0 LOW.
- RDS read-back: `security_event` `cc1370bc-b0d0-4ea6-9aa0-11948664f861` (`OTHER`, `MEDIUM`, `detected_at 2026-12-05 18:50:55.991+00`).
- Earlier events stored through the v2 bridge: `f3a3b957-73e3-44c6-a2da-372124a44a8a` (eventUid `21b6c774...bf8d`) and the original `45f17d2a-...`.
- Failure fixed during this step: the EC2 unit initially ran `/usr/bin/node` v18 and crashed on TypeScript; `ExecStart` now uses the nvm Node v24 path.
- Not tested: full host reboot, induced network-drop reconnect, log rotation.

### 6) HIGH-risk payload -> incident + incident_event (PASS, fault injection)
Date: 2026-12-05 (UTC)
- **This is fault injection, not observed-attack detection.** The SBC was told to send `authorizationResult=denied`, `command=unlock`, `payloadSizeBytes=5000`; the rules then evaluated those declared facts. It proves R3/R4 evaluation and `incident`/`incident_event` persistence, not that a real unauthorized or oversized action was observed.
- Real PT SBC event (the only change was the SBC PoC payload): `eventType=DOOR_OPEN` (maps to `OTHER`), `severity=high`, `metadata={"authorizationResult":"denied","command":"unlock","payloadSizeBytes":5000}`.
- M4 fired R3 (unauthorized command) + R4 (abnormal payload) = 70 points -> `HIGH`.
- EC2 log: `{"status":"stored","eventId":"bd91fd69-c41b-4e80-b20a-104928f33f62","incidentId":"2d572e21-a3e2-4d50-8f3b-ebc80299b692","score":70,"level":"high"}`.
- RDS read-back:
  - `security_event`: `bd91fd69-c41b-4e80-b20a-104928f33f62` (`OTHER`, `HIGH`, eventUid `fe6583e0...4fec4`).
  - `incident`: `2d572e21-a3e2-4d50-8f3b-ebc80299b692`, title `Risk HIGH: DOOR_OPEN on PT-SBC-POC-DOOR`, severity `HIGH`, status `OPEN`, `risk_score=70`.
  - `incident_event`: `(2d572e21-..., bd91fd69-...)`.

### 7) Bridge-enforced malicious command (PASS, real request facts)
Date: 2026-12-06 (UTC)
- Bridge v3 (`cloudguard-bridge`) measures the real HTTP body size and enforces a command allowlist (`lock/unlock/open/close/status`). It sets `payloadSizeBytes`, `clientId`, and `authorizationResult` itself (denied for unknown commands), then publishes the event and returns 403 to the sender.
- PT SBC sent a real `DOOR_OPEN` request carrying `command:"format_flash"` plus ~5KB padding in the body (no declared `authorizationResult`/`payloadSizeBytes`).
- PT SBC saw `STATUS: 504` because it timed out while the Pi was reconnecting MQTT; the Pi still published the event after reconnect.
- Pi log: `publish ok ... bytes:5115 command:"format_flash" denied:true eventUid:1b24025d...aad7f`.
- RDS read-back:
  - `security_event` `b146a43f-a42e-4205-a756-82460e4816ac`: `metadata.payloadSizeBytes=5115`, `metadata.authorizationResult=denied`, `metadata.command=format_flash`.
  - `incident` `76cfe257-1a5a-4d83-8840-a3e62e784e8b` (`Risk HIGH: DOOR_OPEN on PT-SBC-POC-DOOR`, `HIGH`, `OPEN`, `risk_score=70`) linked by `incident_event`.
- This proves R3/R4 fired on facts measured by the bridge from the actual request (not SBC-declared rule fields). The "attack" is a simulated compromised-device command/payload sent through PT.

## Tests NOT executed (blocked)
- A full host reboot (only `systemctl restart` was tested).

## Summary
| Area | Result |
|---|---|
| M4 unit tests | PASS (112/112) |
| Local E2E (event->M4->SQLite write/read) | PASS |
| PT real event source | PASS |
| Pi bridge | PASS |
| AWS IoT Core | PASS |
| EC2 consumer | PASS |
| Pi bridge auto-reconnect + systemd | PASS |
| EC2 consumer auto-reconnect + systemd | PASS |
| Persistence after `systemctl restart` | PASS |
| HIGH-risk injected payload -> `incident` + `incident_event` | PASS (fault injection; incident `2d572e21-...`) |
| Bridge-enforced malicious command (`bytes=5115`, `denied`) -> `incident` | PASS (real request facts; incident `76cfe257-...`) |
| Full host reboot | NOT TESTED |
| RDS write/read | PASS |
| Full PT->Pi->AWS->EC2->RDS | PASS (eventId `45f17d2a-c43c-4f64-8403-24a5dd381721`) |

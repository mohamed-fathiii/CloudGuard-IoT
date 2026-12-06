# 16 Complete Implementation Log

## 2026-12-05 (this session)

### Inspection (no changes)
- Checked repo: `C:\Users\UseR\CloudGuard-IoT`, branch `feature/m4-completion`, dirty only `?? packet-tracer/`.
- Confirmed backup exists: `packet-tracer/CloudGuard-SmartHome-BACKUP.pkt`.
- Confirmed no `.env`, no root package.json, certs dir empty.
- Inspected structure: M4 code in `src/lib/risk/*` (12 files), tests in `src/tests/unit/*` (9 files), ai/, docs/, packet-tracer/.
- Static review (earlier in conversation): Mats2208 MCP `pt_send_raw` path and PT IoE internal strings; MCP typeof check result: `ioeProcess=undefined`, `ioeManager=undefined` (single test, no function calls).

### Connectivity checks (real)
- `ssh khaled@10.13.233.103` -> **timeout**.
- `ssh ec2-user@13.49.223.91` -> **timeout**.
- `psql`/`docker`/`aws` not installed locally.

### Tests executed (real)
1. `npx -y tsx --test src/tests/unit/*.test.ts`
   - Result: 112 passed, 0 failed.
2. Local E2E proof (after fixing top-level-await wrapper):
   - `npx -y tsx src/scripts/e2e-local-proof.ts`
   - Result: stored + duplicate blocked + DB read-back confirmed.
   - Output showed eventUid `4500e38ab1d202bc13c83591178369a37ba5e5165fbd16e3c936d380796f2f3f`, rawId 1, logs bridge_receive/m4/db_commit ok.

### Files created
- `db/migrations/001_init_cloudguard.sql` (PostgreSQL safe schema)
- `src/bridge/bridge-core.mjs` (bridge normalize/validate/dedupe reference)
- `src/scripts/e2e-local-proof.ts` (real local write/read E2E proof)
- `src/dashboard/server.mjs` (local dashboard, reads real DB)
- `data/cloudguard-local-proof.db` (generated proof DB)
- `docs/final-documentation/00-Executive-Summary.md` ... `17-Known-Limitations.md`

### Files modified
- `src/scripts/e2e-local-proof.ts` (wrapped top-level await in `main()` after tsx CJS transform error) - fixed.

#### Connectivity tests from Windows (real)
- `ssh khaled@10.13.233.103` (BatchMode, ConnectTimeout=10): **Connection timed out**.
- `ssh ec2-user@13.49.223.91` (BatchMode, ConnectTimeout=10): **Connection timed out**.
- `Test-NetConnection` port 22: Pi `TcpTestSucceeded=False PingSucceeded=False`; EC2 `TcpTestSucceeded=False PingSucceeded=False`.
- Result: no SSH access from this Windows machine at test time; no remote inspection/deploy possible.

### Additional reference scripts created (deployed later in adapted form)
- `src/bridge/pi-bridge.mjs` (HTTP receive -> MQTT TLS publish; uses env/certs).
- `src/consumer/ec2-consumer.mjs` (MQTT subscribe -> M4 -> PostgreSQL; uses env/certs).

## Not performed (by constraint/blocker)
- No PT network/config/device/script changes.
- No `pt_send_raw` IoT probing.
- No Pi/EC2 deployment or remote file changes.
- No RDS/AWS IoT live changes.
- No secrets created/printed/committed.

## 2026-12-05 - Packet Tracer real event proven to Pi -> AWS IoT Core

- PT bridge via MCP opened `CloudGuard-SmartHome.pkt` and confirmed live workspace.
- Added/deleted a temporary SBC test device via MCP (removed; topology returned to original).
- Pi: existing project `/home/khaled/cloudguard-bridge` had no main bridge script; created `bridge.js` using existing `aws-iot-device-sdk-v2` + existing certs in `certs/`.
- Verified bridge: MQTT TLS connected to `a12el6od96irvl-ats.iot.eu-north-1.amazonaws.com:8883`, HTTP listening on `0.0.0.0:8080` (clientId `CloudGuard-PT-Bridge-01`, topic `CloudGuard/test/events`).
- PT SBC JavaScript uses built-in `RealHTTPClient.post()` (no Node `require`; old-style JS only). `RealHTTPClient.post` sends URL-encoded form data, so bridge was updated to accept JSON or URL-encoded.
- REAL PT event: SBC `cloudguard-poc` ran `RealHTTPClient.post("http://10.13.233.103:8080/events", {...deviceId PT-SBC-POC-DOOR, eventType DOOR_OPEN...})`.
- Result: PT `STATUS: 200`, `RESULT: {"ok":true,"eventUid":"42169590a52c37f184c9cf1e193b3fe8b04b272089fa84cef09b6190199dc535","topic":"CloudGuard/test/events"}`.
- Proven: real PT SBC event -> Pi bridge -> AWS IoT Core publish.
- NOT yet proven: delivery from AWS IoT Core to EC2 M4 consumer and write to RDS (needs AWS/EC2/RDS access).

### Files created/modified this step
- Created on Pi: `/home/khaled/cloudguard-bridge/bridge.js` (deployed from `src/bridge/pi-bridge-aws-sdk.js`).
- Local repo: `src/bridge/pi-bridge-aws-sdk.js` updated to accept URL-encoded SBC payloads.

## 2026-12-05 - Full chain proven: PT -> Pi -> AWS IoT Core -> EC2 M4 -> RDS

- RDS schema inspected (read-only): `device`, `security_event`, `risk_assessment`, `incident`, `incident_event` already exist; no migration applied.
- Created EC2 consumer `/home/ec2-user/cloudguard/consumer/consumer.mts` using the existing `aws-iot-device-sdk-v2`, `pg`, EC2 IoT certs in `/home/ec2-user/cloudguard/certs`, and `DATABASE_URL` sourced from the M2 env without printing it.
- Consumer stores into M2 tables as-is: upserts `device`, inserts `security_event`, runs M4 `DetectionPipeline`, inserts `risk_assessment`, and opens `incident` only for HIGH/CRITICAL.

### Issues found and fixed (real)
- `UNEXPECTED_HANGUP` at MQTT connect: cert `917c6824...` had no attached policy. Created/attached IoT policy `CloudGuard-M4-Consumer-Policy` allowing `iot:Connect` for clientId `CloudGuard-M4-Consumer-01`, `iot:Subscribe`/`iot:Receive` on `CloudGuard/test/events`.
- RDS TLS `SELF_SIGNED_CERT_IN_CHAIN` / `ERR_TLS_CERT_ALTNAME_INVALID`: connection string used IP `10.0.1.202` while the RDS cert has DNS only. Fixed by connecting with the RDS hostname + AWS RDS global CA bundle (`rds-ca.pem`), verification kept on.
- `ck_device_type` check `^[A-Z][A-Z0-9_]{1,29}$`: consumer default `IoT` rejected; changed to `IOT_DEVICE`.
- Pi bridge `EADDRINUSE`/stale half-dead MQTT connection caused PT `504`/`502`; resolved by killing the stale PID 2077 and restarting `bridge.js` (log shows `mqtt connected` + `http listening`).

### Proof (real PT event, no simulated publish)
- PT `cloudguard-poc` -> `RealHTTPClient.post`: `STATUS: 200`, eventUid `fbf3f01a35f5ec7d0b7b724e617f20380a23b7dabaf2851b99aba160efb965a7`.
- Pi bridge: `publish ok` to `CloudGuard/test/events`.
- EC2 consumer: `{"status":"stored","eventId":"45f17d2a-c43c-4f64-8403-24a5dd381721","incidentId":null,"score":0,"level":"low"}`.
- RDS read-back: `security_event` row `45f17d2a-c43c-4f64-8403-24a5dd381721` (`OTHER`, `MEDIUM`, raw eventUid matches); `risk_assessment` 0/LOW, model `m4-v1`; `device` `PT-SBC-POC-DOOR` (`IOT_DEVICE`, `ONLINE`, `SIMULATION`).

### Files created/modified this step
- Created on EC2: `/home/ec2-user/cloudguard/consumer/consumer.mts`, `rds-ca.pem`, `consumer/.env` (local secret env, chmod 600).
- Local repo reference: `src/consumer/ec2-m4-consumer.mts`.

## 2026-12-05 - Persistent operation: systemd + MQTT auto-reconnect

- Pi `bridge.js` updated to v2: connection manager with connect loop, `disconnect`/`error` handlers that drop the cached connection, and 3 publish attempts with backoff; `/health` reports MQTT state.
- EC2 `consumer.mts` updated to v2: MQTT reconnect loop (5 s, re-subscribe), PostgreSQL reconnect, and transactional `device`/`security_event`/`risk_assessment`/`incident` writes.
- Installed and enabled systemd units: `/etc/systemd/system/cloudguard-bridge.service` (Pi, `User=khaled`) and `/etc/systemd/system/cloudguard-m4.service` (EC2, `User=ec2-user`, sources `.env`).
- Backups kept before overwrite: `bridge.js.bak.<timestamp>`, `consumer.mts.bak.<timestamp>`.
- Bug found: `cloudguard-m4` initially failed with Node v18 (`/usr/bin/node`) because TS strip types needs v22+; fixed by pinning `/home/ec2-user/.nvm/versions/node/v24.23.0/bin/node`.
- Bug found: Pi systemd unit had not been installed at first (only the v2 script was running manually); unit installed later and verified.
- Proof: real PT events stored after the switch: `f3a3b957-73e3-44c6-a2da-372124a44a8a` (eventUid `21b6c774...bf8d`) and `cc1370bc-b0d0-4ea6-9aa0-11948664f861` (eventUid `3875b84e...ae14`, service log `status:"stored"`, RDS row `OTHER`/`MEDIUM`).
- Verified: both units `enabled` + `active`; `systemctl restart` returns to `mqtt connected`/`subscribed`.
- Not tested: full host reboot, induced network-drop reconnect, log rotation.

## 2026-12-05 - HIGH-risk path proven (incident + incident_event)

- Real PT SBC event with `DOOR_OPEN` + `severity=high` + `metadata={"authorizationResult":"denied","command":"unlock","payloadSizeBytes":5000}` (only the SBC PoC payload changed; no IoT device script touched).
- M4 fired R3 + R4 -> `score=70`, `level=high`.
- EC2 log: `eventId=bd91fd69-c41b-4e80-b20a-104928f33f62`, `incidentId=2d572e21-a3e2-4d50-8f3b-ebc80299b692`, `score=70`, `level=high`.
- RDS read-back: `incident` `2d572e21-a3e2-4d50-8f3b-ebc80299b692` (`Risk HIGH: DOOR_OPEN on PT-SBC-POC-DOOR`, `HIGH`, `OPEN`, `70`); `incident_event` links it to `bd91fd69-...`.
- Caveat: this is fault injection. The SBC declared `authorizationResult=denied` and `payloadSizeBytes=5000`; the test proves the rule engine and incident persistence, not detection of a real unauthorized/oversized action.

## 2026-12-06 - Bridge-enforced malicious command (real request facts)

- Deployed `bridge.js` v3 on Pi (backup kept): measures real HTTP body bytes (`payloadSizeBytes`), enforces command allowlist (`lock/unlock/open/close/status`), sets `authorizationResult`/`clientId` itself, publishes the event, then returns 403 for denied commands.
- PT SBC sent `DOOR_OPEN` with `command:"format_flash"` and ~5KB body padding. PT reported `STATUS 504` (SBC timeout while bridge was reconnecting MQTT), but the bridge published after reconnect.
- Pi log: `bytes:5115 command:"format_flash" denied:true` (eventUid `1b24025d...aad7f`).
- RDS: `security_event` `b146a43f-a42e-4205-a756-82460e4816ac` stored with `bytes=5115, auth=denied, cmd=format_flash`; `incident` `76cfe257-1a5a-4d83-8840-a3e62e784e8b` (HIGH, OPEN, 70) linked by `incident_event`.
- This is stronger than fault injection (facts measured by bridge), but still a simulated compromised-device request from PT SBC.

# 05 Raspberry Pi Bridge

## Target (per project)
- Host: `10.130.5.103` (current; earlier `10.13.233.103`), path `/home/khaled/cloudguard-bridge`.
- Role: receive PT/SBC events, validate/normalize/enrich, dedupe, publish MQTT TLS to AWS IoT Core.

## Status (proven)
- SSH from Windows was not used; all Pi steps were run on the Pi console.
- Deployed and running: `/home/khaled/cloudguard-bridge/bridge.js` (clientId `CloudGuard-PT-Bridge-01`, topic `CloudGuard/test/events`), HTTP `0.0.0.0:8080`.
- Real PT SBC event published successfully (`publish ok`, eventUid `fbf3f01a...fb965a7`).
- v3 reconnects MQTT automatically and enforces edge facts: measures real body bytes and denies non-allowlisted commands (`lock/unlock/open/close/status`), setting `payloadSizeBytes`/`authorizationResult`/`clientId` before publish (returns 403 to sender, still publishes for M4). Runs under systemd (`cloudguard-bridge`, `enabled` + `active`).

## Reference implementation delivered (repo)
- `src/bridge/bridge-core.mjs`: validates payload, normalizes to M4 schema, adds source/bridgeReceivedAt, computes `eventUid` (SHA-256), dedupe cache.
- Expected inbound JSON (minimal):
```json
{"deviceId":"Door-Lock-Front","eventType":"FAILED_AUTHENTICATION","severity":"high","occurredAt":"2026-12-05T10:00:00Z","metadata":{"failedAttempts":6}}
```
- Output topic: `CloudGuard/test/events` (deployed default).
- Deployed variant: `src/bridge/pi-bridge-aws-sdk.js` accepts JSON or URL-encoded form data (PT `RealHTTPClient.post` sends URL-encoded).

## Required runtime behavior
- MQTT TLS to `a12el6od96irvl-ats.iot.eu-north-1.amazonaws.com:8883`, clientId `CloudGuard-PT-Bridge-01`.
- Use existing certs on Pi (do not create random replacements). Do not print secrets.
- Publish QoS1; dedupe by eventUid; log failures.
- Auto-reconnect and systemd auto-start are implemented and verified (service enabled+active, `systemctl restart` returns to `mqtt connected`).
- Logging: timestamp, deviceId, eventUid, topic, result/error.

## Installed systemd unit
`/etc/systemd/system/cloudguard-bridge.service`:
```ini
[Unit]
Description=CloudGuard PT Bridge
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=khaled
WorkingDirectory=/home/khaled/cloudguard-bridge
ExecStart=/usr/bin/env node bridge.js
Restart=always
RestartSec=5
StandardOutput=append:/home/khaled/cloudguard-bridge/bridge.log
StandardError=append:/home/khaled/cloudguard-bridge/bridge.log

[Install]
WantedBy=multi-user.target
```

## Verification commands (actual, on Pi)
```bash
tail -n 50 /home/khaled/cloudguard-bridge/bridge.log   # mqtt connected, http listening, publish ok
curl -sS http://127.0.0.1:8080/health; echo
ss -ltnp 2>/dev/null | grep 8080                        # find the running pid
```
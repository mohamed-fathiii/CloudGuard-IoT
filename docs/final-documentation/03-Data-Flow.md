# 03 Data Flow

## Target flow
```mermaid
sequenceDiagram
  participant PT as Packet Tracer (IoT/SBC)
  participant PI as Raspberry Pi Bridge
  participant AWS as AWS IoT Core
  participant EC2 as EC2 M4 Consumer
  participant M4 as M4 Detection Engine
  participant DB as PostgreSQL RDS
  participant UI as Dashboard

  PT->>PI: Event JSON (deviceId,eventType,occurredAt,metadata)
  PI->>PI: validate + normalize + dedupe + enrich (timestamp/source)
  PI->>AWS: MQTT TLS publish (CloudGuard/test/events)
  AWS->>EC2: MQTT deliver/subscription
  EC2->>M4: normalize + rules R1-R8 + risk + optional ML
  M4->>DB: upsert device; insert security_event + risk_assessment (+ incident when high/critical)
  UI->>DB: query summaries/timeline
```

## Proven flow (2026-12-05, real PT event)
PT SBC `cloudguard-poc` -> `RealHTTPClient.post` -> Pi bridge (normalize/dedupe) -> MQTT TLS `CloudGuard/test/events` -> EC2 consumer -> M4 `DetectionPipeline` -> PostgreSQL RDS (`device`, `security_event`, `risk_assessment`).
Evidence: PT `STATUS: 200`, Pi log `publish ok`, EC2 log `status: stored`, RDS row `45f17d2a-c43c-4f64-8403-24a5dd381721`.

## Proven local flow (earlier, local only)
PT-style JSON sample -> `normalizeBridgeEvent`/inline normalize -> `DetectionPipeline.assess()` -> SQLite insert -> SQL read-back. Evidence: `data/cloudguard-local-proof.db` and command output captured in implementation log.

## Event classification (required separation)
- **Device Telemetry**: normal state/value reports (temperature, light level). Not an attack by itself.
- **Device State**: current observed state (on/off/open/locked). Registration Server shows this in UI; not centrally extractable via proven API.
- **Security Event**: auth failure, unauthorized command/topic, identity mismatch, abnormal payload/flood (maps to M4 rules).
- **Network Event**: connectivity/latency/port state/DHCP/DNS issues (PT/network layer). 
M4 currently models security-focused events; telemetry/state/network should be tagged via `eventType` + `metadata.class`.

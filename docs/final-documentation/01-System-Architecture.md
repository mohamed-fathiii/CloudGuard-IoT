# 01 System Architecture

## Intended (target) architecture
```mermaid
flowchart LR
  PT[Packet Tracer 9.0.1
CloudGuard-SmartHome.pkt
35 IoT + SBC] -->|event JSON HTTP/MQTT bridge payload| PI[Raspberry Pi
/home/khaled/cloudguard-bridge
validate/normalize/dedupe]
  PI -->|MQTT TLS 8883
clientId CloudGuard-PT-Bridge-01| IOT[AWS IoT Core
eu-north-1
a12el6od96irvl-ats.iot.eu-north-1.amazonaws.com]
  IOT -->|topic rule/subscription| EC2[EC2 M4 Detection Engine
13.49.223.91
/home/ec2-user/cloudguard]
  EC2 --> M4[M4 Pipeline
normalize + R1-R8 + risk score + optional ML]
  M4 --> RDS[(PostgreSQL RDS
cloudguard-db1...eu-north-1.rds.amazonaws.com
DB: postgres)]
  RDS --> DASH[Dashboard / UI]
```

## Actual (proven end-to-end)
```mermaid
flowchart LR
  PT[PT SBC cloudguard-poc] -->|HTTP POST| PI[Pi bridge 10.13.233.103:8080]
  PI -->|MQTT TLS 8883 clientId CloudGuard-PT-Bridge-01| IOT[AWS IoT Core eu-north-1]
  IOT -->|subscribe CloudGuard/test/events clientId CloudGuard-M4-Consumer-01| EC2[EC2 M4 consumer]
  EC2 --> M4[M4 DetectionPipeline]
  M4 --> RDS[(PostgreSQL RDS M2 schema)]
  RDS --> DASH[Existing M2 API/UI]
```
Proven with a real PT event: `security_event` `45f17d2a-c43c-4f64-8403-24a5dd381721`.

## Components present in repo
- M4 engine: `src/lib/risk/*` (normalizer, rules R1-R8, scoring, baseline, correlation, ML features, pipeline).
- AI/ML: `ai/` (artifacts, predict.py, tests).
- Packet tracer lab: `packet-tracer/CloudGuard-SmartHome.pkt` (+ configs/docs/validator).
- DB migration: `db/migrations/001_init_cloudguard.sql`.
- Bridge reference core: `src/bridge/bridge-core.mjs`.
- Local proof: `src/scripts/e2e-local-proof.ts`.
- Dashboard: `src/dashboard/server.mjs`.

## Deployed outside the repo
- Pi bridge: `/home/khaled/cloudguard-bridge/bridge.js` (+ `certs/`), systemd service `cloudguard-bridge`.
- EC2 M4 consumer: `/home/ec2-user/cloudguard/consumer/consumer.mts` (+ `certs/`, `rds-ca.pem`, `.env`), systemd service `cloudguard-m4`.
- Live RDS schema/data and the AWS IoT policy `CloudGuard-M4-Consumer-Policy` are configured in the cloud, not stored in git.

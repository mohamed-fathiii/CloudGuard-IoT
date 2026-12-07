# CloudGuard IoT — Project Facts Pack (for slide generation)

Track (DEPI): **AWS Security Cloud Computing** (user also used "Cloud Computing"; confirm final label).
Project: **CloudGuard IoT — Unified Autonomous Cloud & IoT Security Platform**.
One-line summary (from docs): Unified security prototype for cloud & IoT that ingests MQTT/IoT telemetry (and scoped cloud findings), detects suspicious behavior with explainable rules, scores/correlates risk, and manages incidents/response evidence in a dashboard.

## Sources used (no invented data)
- `01-System-Analysis/` PDFs: Problem Statement, Project Objectives, Scope and Limitations, Functional Requirements, Non-Functional Requirements, Stakeholder Analysis, Use Case Diagram.
- `docs/final-documentation/` 00–17 (Executive Summary, Architecture, Network Topology, Data Flow, PT Integration, Pi Bridge, AWS IoT Core, EC2 M4, PostgreSQL DB, Dashboard, Security, Installation/Config, Testing and Results, Troubleshooting, Operations, Implementation Log, Known Limitations).
- `API-and-Testing/` (CloudGuard_IoT_API_Documentation.pdf, CloudGuard IoT Testing Plan.pdf).
- `Database-Design/` (ERD.png/ERD_Dgram.pdf, Data-Dictionary.docx, Logical-Schema.docx, Physical-Schema.docx).
- `packet-tracer/` (CloudGuard-SmartHome.pkt, configs, README, validator).
- Repo code: `src/` (M4 risk engine/pipeline/tests/dashboard/bridge-core), `ai/` (artifacts, predict.py, tests), `db/migrations/001_init_cloudguard.sql`.
- Read-only SSH to EC2 `13.49.223.91` (ec2-user) + AWS CLI read-only listings (limited by IAM role).

## Business problem (from Problem Statement)
- Fragmented visibility across cloud and IoT monitoring.
- Difficult event correlation (IoT anomalies vs cloud events).
- Inconsistent prioritization (no automated rule-based risk scoring).
- Manual containment is slow.
- Investigation gaps (disjointed logs, missing timeline synchronization).

## Proposed solution (from Problem Statement/Objectives)
Monitor → Detect → Assess Risk → Correlate → Respond → Preserve Evidence → Recover.
Rule-based security engine bridging AWS IoT Core telemetry with cloud/security findings into a unified operational dashboard.

## Target users / actors (from analysis docs)
- Security Operator (primary): investigate incidents, view alerts/timeline/risk explanation.
- Cloud Admin: manage AWS test resources/permissions.
- IoT Admin: manage IoT devices/policies.
- Automated Response Engine: executes containment rules.
- Project evaluators/demonstrator; read-only demo view.

## Core features / requirements (from FR/NFR/Scope)
- Centralized dashboard for findings, devices, incidents (FR-01).
- Device registry with unique ID/state (FR-02).
- Ingest cloud events & MQTT telemetry (FR-03). Scope includes CloudTrail/security findings ingestion.
- Rule-based suspicious behavior detection (FR-04), R1–R8 in M4 code.
- Event metadata retention (time/source/entity/details) (FR-05).
- Explainable risk scoring + severity labels (Low/Med/High/Critical) (FR-06/FR-07).
- Correlation of multi-source events into incidents (FR-08/FR-09).
- Incident timeline/evidence view (FR-10/FR-17).
- Automated response workflow on threshold, allowlisted targets only (FR-11/FR-12).
- Audit logging of response/config actions (FR-13/FR-18).
- Recovery procedure, preserved incident records, filters, demo mode, export (FR-14..FR-20, some Should/Could).
- NFRs: least-privilege IAM, no secrets in git, TLS/encryption, input validation, auth for dashboard, <3s dashboard load target, <5s processing target, auditability, UTC ISO timestamps, cost/cleanup controls.

## Actual/proven architecture (implemented + tested)
Packet Tracer (smart-home lab, 35 IoT endpoints, 6 VLANs) → SBC `cloudguard-poc` sends RealHTTPClient POST event JSON → Raspberry Pi bridge `bridge.js` (:8080, systemd `cloudguard-bridge`, validates/normalizes/dedupes/enriches/measures payload/allowlists command) → MQTT over TLS 8883 to AWS IoT Core (eu-north-1, endpoint `a12el6od96irvl-ats.iot.eu-north-1.amazonaws.com`, topic `CloudGuard/test/events`, clientIds `CloudGuard-PT-Bridge-01` / `CloudGuard-M4-Consumer-01`, X.509 certs, IoT policy) → EC2 M4 consumer (`consumer.mts`, systemd `cloudguard-m4`, reconnect+tx) runs M4 DetectionPipeline (normalize → rules R1–R8 → risk scoring/correlation/baseline, optional ML) → PostgreSQL RDS (TLS + RDS CA verified) stores device/security_event/risk_assessment/incident/incident_event → Dashboard/API.

## Deployed web platform (found on EC2 by read-only SSH)
- Nginx + Certbot SSL + domain `cloudguard.coreitgroup.org` (80/443).
- `cloudguard-frontend.service` (ec2-user): Next.js frontend, `/home/ec2-user/app/Frontend`, port 3100.
- `cloudguard-api.service` (ssm-user): M2 Next.js API, `/home/ssm-user/cg-api`, port 3001, Drizzle ORM.
- `cloudguard-m4.service` (ec2-user): M4 consumer, `/home/ec2-user/cloudguard/consumer`.
- Pi bridge service: `cloudguard-bridge` (systemd, Restart=always).

## Web app/API surface (from deployed routes/pages)
Auth: login/logout/session/forgot-password/reset-password. 
Dashboard: summary/recent events/recent incidents.
Entities: devices (list/detail/discover/scan/import), cloud resources (list/rescan), security events, risk assessments, incidents (detail/notes), response actions (list/detail/approve/reject), audit logs, settings, users (+ invitation).
Frontend pages: login/forgot/reset, dashboard, devices, events, incidents, response-actions, cloud-resources, audit-logs, settings, access-denied.

## Database (RDS PostgreSQL, confirmed table names)
`app_user`, `app_session`, `app_password_reset`, `app_setting`, `audit_log`, `cloud_resource`, `device`, `device_command`, `incident`, `incident_event`, `response_action`, `risk_assessment`, `security_event` (13 tables).

## AWS resources confirmed (read-only CLI/SSH evidence)
- EC2 (host 13.49.223.91, role `CloudGuard-EC2-SSM-Role`).
- RDS PostgreSQL (`cloudguard-db...eu-north-1.rds.amazonaws.com`, DB postgres, TLS CA).
- AWS IoT Core (eu-north-1, MQTT TLS 8883, topic `CloudGuard/test/events`, cert-based policy).
- AWS Lambda: `CloudGuard-Detection-Processor` (name confirmed; config not readable by EC2 role).
- AWS SES identities: `coreitgroup.org`, `info@coreitgroup.org` (SMTP env keys also present in API; no secrets shown).
- AWS S3 bucket: `cloudguard-m4-transfer-298490729167` (contained IoT cert/CA transfer files).
- AWS IAM (least-privilege intent in docs; IoT policy/cert attachment confirmed in docs).
- CloudWatch mentioned in NFRs/docs for audit/logging; alarms not listable by current role.

## Tech stack (explicitly evidenced)
Node.js, TypeScript, Next.js, React, Tailwind CSS, Python 3.11, Drizzle ORM, Zod, PostgreSQL (RDS), SQLite (local proof), MQTT over TLS 8883, X.509 certs, AWS IoT Core, AWS EC2, AWS RDS, AWS Lambda, AWS SES, AWS S3, AWS IAM, CloudWatch (scope/docs), Nginx, Certbot/SSL, systemd, aws-iot-device-sdk-v2, mosquitto, psql, SMTP email, Git/GitHub, Packet Tracer, Raspberry Pi.

## M4 detection (code)
Rules R1–R8: invalid MQTT message structure, repeated failed auth, unauthorized command attempt, abnormal payload size, abnormal connection/message frequency, unauthorized topic access, device identity mismatch, invalid/missing schema fields. Deterministic risk scoring + explainable findings; correlation/baseline; optional ML module (`ai/`).

## Testing / evidence (real)
- M4 unit tests: 112 passed, 0 failed (Node test/tsx).
- Local E2E proof: PT-style event -> normalize/dedupe -> M4 -> SQLite write/read; duplicate blocked.
- Full chain real PT event: `45f17d2a-c43c-4f64-8403-24a5dd381721` stored in RDS (LOW/score 0).
- HIGH-risk fault injection: incident `2d572e21-a3e2-4d50-8f3b-ebc80299b692` (R3+R4, score 70).
- Bridge-enforced malicious command (`format_flash`, 5115-byte body, denied): incident `76cfe257-1a5a-4d83-8840-a3e62e784e8b`.
- systemd services enabled/active; restart persistence proven.

## Deliverables (repo/docs)
- System architecture, DB schema/ERD/data dictionary/logical+physical schema.
- M4 risk scoring/correlation engine prototype + source code.
- Dashboard/API/web app.
- API documentation + testing plan + test evidence.
- Installation/config/operations/troubleshooting docs.
- Packet Tracer lab + configs/validator.

## Known limitations / not fully proven (from docs)
- Full PT 35-device Conditions forwarding coverage unproven (PoC uses one SBC).
- Full host reboot not tested (service restart tested).
- Induced network-drop reconnect / log rotation not fully tested.
- Local dashboard not wired to RDS (M2 app/API serves production data).
- Some AWS resource details not listable by current EC2 IAM role (IoT rules/things/SNS/alarms/DynamoDB/Lambda config).
- CloudTrail/security-findings ingestion is in project scope/requirements; live proven chain documented is PT->MQTT->M4->RDS.

## Branding assets in workspace
- Team logo: `UI_UX/logo.jpeg` (also copied to `docs/team-logo.jpeg`).
- DEPI logo downloaded for slide: `docs/depi-logo.png` (verify visual fit/cropping). 
- Existing slide: `docs/CloudGuard-CloudComputing-Roadmap.html`.

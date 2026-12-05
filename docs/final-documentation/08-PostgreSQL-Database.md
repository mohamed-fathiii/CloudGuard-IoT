# 08 PostgreSQL Database

## Target
- RDS: `cloudguard-db1.c7uy2kk4edth.eu-north-1.rds.amazonaws.com` (eu-north-1)
- DB: `postgres` (per provided info)
- No destructive changes. No credentials in repo.

## Status (proven)
- Inspected live RDS read-only via `psql` on EC2; the existing M2 schema was reused as-is.
- No migration applied; no destructive changes; no credentials in the repo.

## Live schema (M2, inspected)
Tables: `app_setting`, `app_user`, `audit_log`, `cloud_resource`, `device`, `incident`, `incident_event`, `response_action`, `risk_assessment`, `security_event`.

The EC2 consumer writes:
- `device` (upsert on `device_name`; `device_type` must match `^[A-Z][A-Z0-9_]{1,29}$`, e.g. `IOT_DEVICE`; `environment=SIMULATION`).
- `security_event` (`source_type=IOT_DEVICE`, `device_id`, mapped `event_type`, `severity`, `title`, `description`, `raw_payload` JSONB containing `eventUid`, `detected_at`).
- `risk_assessment` (`event_id`, `risk_score` 0-100 with matching level bands, `scoring_model_version`, `explanation`, `factors`).
- `incident` + `incident_event` only when risk is HIGH/CRITICAL.

## Proposed migration (NOT applied)
`db/migrations/001_init_cloudguard.sql` defines a parallel normalized schema (`devices`, `raw_events`, `normalized_events`, ...). It was **not applied** because M2 already has the production schema above.

## Local real write/read proof (executed)
- DB: SQLite `data/cloudguard-local-proof.db` (real file, real write/read).
- Inserted: 1 device, 1 raw event, 1 normalized event, 1 risk score, 3 processing logs. Duplicate insert blocked.
- Read-back confirmed same `event_uid`, device, event type, score/level.

## RDS verification (executed on EC2)
```bash
cd /home/ec2-user/cloudguard/consumer
set -a; . ./.env; set +a
psql "$DATABASE_URL" -c "SELECT event_id,event_type,severity,title,detected_at FROM security_event ORDER BY detected_at DESC LIMIT 5;"
psql "$DATABASE_URL" -c "SELECT risk_score,risk_level,scoring_model_version,assessed_at FROM risk_assessment ORDER BY assessed_at DESC LIMIT 5;"
```
Proven row: `security_event` `45f17d2a-c43c-4f64-8403-24a5dd381721` (type `OTHER`, severity `MEDIUM`) with `risk_assessment` 0/LOW (`m4-v1`).

Note: the consumer rewrites the RDS hostname and uses the AWS RDS global CA bundle (`consumer/rds-ca.pem`) with verification on; do not connect by IP.

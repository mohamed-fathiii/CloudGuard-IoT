# 07 EC2 M4 Detection Engine

## Target
- Host: 13.49.223.91, path `/home/ec2-user/cloudguard`.
- Role: consume MQTT events, normalize, run M4 rules R1-R8, risk scoring, optional ML, store to RDS.

## Status (proven)
- EC2 operated through the user's console/SSM (SSH from Windows is filtered).
- M4 source in `/home/ec2-user/cloudguard` passes **112/112** tests on EC2 (Node v24.23.0, native TS strip types).
- Deployed consumer: `/home/ec2-user/cloudguard/consumer/consumer.mts`, systemd service `cloudguard-m4`; see `13-Testing-and-Results.md` for the proof.

## M4 (local, proven)
- Pipeline: `src/lib/risk/pipeline.ts` (validate/normalize -> rules -> scoring -> optional AI).
- Rules: `src/lib/risk/rules.ts` / `rule-implementations.ts` (R1-R8).
- Correlation/baseline/ML features: present.
- Tests: **112/112 passed** (node:test via tsx).

## R1-R8 (as implemented in code; preserve)
- R1 invalid MQTT message structure
- R2 repeated failed authentication (threshold/window in rule)
- R3 unauthorized command attempt
- R4 abnormal payload size
- R5 abnormal connection/message frequency
- R6 unauthorized topic access
- R7 device identity mismatch
- R8 invalid/missing schema fields
(See `src/lib/risk/rules.ts` and tests for exact behavior.)

## Consumer reference contract
Input (normalized envelope): 
```json
{"sourceType":"simulated_iot","sourceId":"Door-Lock-Front","eventType":"FAILED_AUTHENTICATION","severity":"high","description":"...","occurredAt":"2026-12-05T10:00:00Z","metadata":{}}
```
Processing: `DetectionPipeline.assess()` -> M2 tables: upsert `device`, insert `security_event`, `risk_assessment`, and `incident`/`incident_event` only for HIGH/CRITICAL. (M2 has no `raw_events`/`normalized_events` tables.)

## Running/checking on EC2 (systemd)
```bash
sudo systemctl status cloudguard-m4 --no-pager
sudo journalctl -u cloudguard-m4 -n 30 --no-pager
sudo systemctl restart cloudguard-m4
```
Expect `db connected` -> `mqtt subscribed` -> `recv` -> `consume ... status:stored`.
Unit: `/etc/systemd/system/cloudguard-m4.service`, `User=ec2-user`, `Restart=always`, sources `.env`. `ExecStart` uses the nvm Node v24 absolute path (Node 18 cannot strip TS types).
The consumer v2 reconnects MQTT (5 s backoff, re-subscribe), reconnects PostgreSQL, and writes in a transaction.

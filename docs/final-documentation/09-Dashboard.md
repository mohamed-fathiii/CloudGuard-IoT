# 09 Dashboard

## Delivered (local, real data)
- `src/dashboard/server.mjs` - small Node server (no external deps) using built-in `node:sqlite`.
- Reads real DB: `data/cloudguard-local-proof.db` by default (or `CLOUDGUARD_DB` env).
- Endpoints/UI:
  - `/` dashboard HTML (devices/events/detections/alerts + recent events/alerts table)
  - `/api/summary` JSON summary

## Run
```bash
cd C:\Users\UseR\CloudGuard-IoT
node src/dashboard/server.mjs
# open http://localhost:8088
```

## Status
- Still local-only: reads the local SQLite proof DB.
- The live chain stores to RDS and the existing M2 API/UI (`cloudguard-api`/`cloudguard-frontend` on EC2) serves the production data; this local dashboard was not wired to RDS.

## UI shows
- device count, event count, detection count, alert count
- risk level distribution
- recent events timeline (time/device/type/source/level/score)
- recent alerts
Data is real from DB; empty DB shows empty state (no fake data).

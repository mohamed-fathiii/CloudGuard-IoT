# 15 Operations and Maintenance

## Start/Stop/Check (local proof components)

### Run M4 unit tests
```powershell
cd C:\Users\UseR\CloudGuard-IoT
npx -y tsx --test src/tests/unit/*.test.ts
```

### Run local E2E proof (writes real local DB)
```powershell
cd C:\Users\UseR\CloudGuard-IoT
npx -y tsx src/scripts/e2e-local-proof.ts
```

### Start dashboard
```powershell
cd C:\Users\UseR\CloudGuard-IoT
node src/dashboard/server.mjs
# http://localhost:8088
```
Stop: Ctrl+C.

## Raspberry Pi bridge (systemd, installed)
```bash
sudo systemctl status cloudguard-bridge --no-pager
sudo systemctl restart cloudguard-bridge
tail -n 20 /home/khaled/cloudguard-bridge/bridge.log
curl -sS http://127.0.0.1:8080/health; echo
```
- Unit: `/etc/systemd/system/cloudguard-bridge.service` (`User=khaled`, `Restart=always`, log append to `bridge.log`).
- `bridge.js` v2 reconnects MQTT (connect loop + 3 publish attempts); log shows `mqtt connected` after each reconnect.
- Manual fallback: stop the service first, then `node bridge.js` (same port/clientId would otherwise conflict).

## EC2 consumer (systemd, installed)
```bash
sudo systemctl status cloudguard-m4 --no-pager
sudo journalctl -u cloudguard-m4 -n 30 --no-pager
sudo systemctl restart cloudguard-m4
```
- Unit: `/etc/systemd/system/cloudguard-m4.service` (`User=ec2-user`, sources `.env`, `Restart=always`).
- `ExecStart` pins the nvm Node v24 absolute path (Node 18 cannot strip TypeScript types).
- Consumer v2 reconnects MQTT (5 s backoff, re-subscribe), reconnects PostgreSQL, and writes in a transaction.

## RDS checks
```bash
cd /home/ec2-user/cloudguard/consumer
set -a; . ./.env; set +a
psql "$DATABASE_URL" -c "SELECT event_id,event_type,severity,detected_at FROM security_event ORDER BY detected_at DESC LIMIT 10;"
psql "$DATABASE_URL" -c "SELECT risk_score,risk_level,assessed_at FROM risk_assessment ORDER BY assessed_at DESC LIMIT 10;"
psql "$DATABASE_URL" -c "SELECT title,severity,status,risk_score FROM incident ORDER BY opened_at DESC LIMIT 10;"
```

## Health checklist
- PT: IOT-REG-SRV registered devices visible; SBC run returns `STATUS: 200`.
- Pi: `systemctl is-active cloudguard-bridge` = `active`; `bridge.log` shows `mqtt connected`, `http listening`, and `publish ok` per event.
- AWS IoT: policy matches the clientId/topic actually used (`CloudGuard-M4-Consumer-01`, `CloudGuard/test/events`).
- EC2: `systemctl is-active cloudguard-m4` = `active`; journal shows `db connected`, `mqtt subscribed`, then `recv` / `status:stored`; no SQL constraint errors.
- RDS: `security_event`/`risk_assessment` rows increasing; `incident` created only for HIGH/CRITICAL.

## Backup
- PT: keep `CloudGuard-SmartHome-BACKUP.pkt` before GUI changes.
- DB: RDS snapshots/backups per AWS policy (do not run destructive ops).
- Repo: commit code/docs; never commit secrets.

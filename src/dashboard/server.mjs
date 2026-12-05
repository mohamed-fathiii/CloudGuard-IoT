import http from "node:http";
import { DatabaseSync } from "node:sqlite";
import { readFileSync, existsSync } from "node:fs";
import path from "node:path";

const PORT = Number(process.env.PORT || 8088);
const DB = process.env.CLOUDGUARD_DB || path.resolve("data/cloudguard-local-proof.db");

function q(sql) {
  if (!existsSync(DB)) return [];
  const db = new DatabaseSync(DB);
  try { return db.prepare(sql).all(); } finally { db.close(); }
}
function one(sql) { return q(sql)[0] || null; }

const server = http.createServer((req, res) => {
  const url = new URL(req.url, "http://localhost");
  if (url.pathname === "/api/summary") {
    const body = JSON.stringify({
      devices: one("SELECT COUNT(*) as c FROM devices")?.c ?? 0,
      events: one("SELECT COUNT(*) as c FROM raw_events")?.c ?? 0,
      detections: one("SELECT COUNT(*) as c FROM detection_results")?.c ?? 0,
      alerts: one("SELECT COUNT(*) as c FROM alerts")?.c ?? 0,
      byLevel: q("SELECT level, COUNT(*) as c FROM risk_scores GROUP BY level"),
      recent: q(`SELECT r.occurred_at,r.device_id,r.event_type,r.source,s.level,s.score
                 FROM raw_events r LEFT JOIN risk_scores s ON s.raw_event_id=r.id
                 ORDER BY r.id DESC LIMIT 20`),
      alertsRecent: q(`SELECT created_at,device_id,severity,message,status FROM alerts ORDER BY id DESC LIMIT 20`),
      db: DB,
    });
    res.writeHead(200, { "content-type": "application/json" }); res.end(body); return;
  }
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>CloudGuard Dashboard</title>
  <style>body{font-family:system-ui,Arial;margin:24px;background:#0b1220;color:#e6edf3} .card{background:#121b2e;padding:16px;border-radius:10px;margin:10px 0} .grid{display:grid;grid-template-columns:repeat(4,1fr);gap:12px} .n{font-size:28px;font-weight:700} table{width:100%;border-collapse:collapse} td,th{padding:8px;border-bottom:1px solid #26324a;text-align:left;font-size:14px} .muted{color:#9fb0c9}</style></head>
  <body><h2>CloudGuard IoT - Dashboard (local proof)</h2>
  <div class="muted" id="db"></div>
  <div class="grid">
    <div class="card"><div>Devices</div><div class="n" id="d">-</div></div>
    <div class="card"><div>Events</div><div class="n" id="e">-</div></div>
    <div class="card"><div>Detections</div><div class="n" id="det">-</div></div>
    <div class="card"><div>Alerts</div><div class="n" id="a">-</div></div>
  </div>
  <div class="card"><h3>Recent events</h3><table id="t"><thead><tr><th>Time</th><th>Device</th><th>Event</th><th>Source</th><th>Level</th><th>Score</th></tr></thead><tbody></tbody></table></div>
  <div class="card"><h3>Alerts</h3><table id="al"><thead><tr><th>Time</th><th>Device</th><th>Severity</th><th>Message</th><th>Status</th></tr></thead><tbody></tbody></table></div>
  <script>
  async function load(){ const r=await fetch('/api/summary'); const s=await r.json();
    d.textContent=s.devices; e.textContent=s.events; det.textContent=s.detections; a.textContent=s.alerts; db.textContent='DB: '+s.db+' (real data from local proof DB)';
    const tb=document.querySelector('#t tbody'); tb.innerHTML=s.recent.map(x=>\`<tr><td>\${x.occurred_at||''}</td><td>\${x.device_id||''}</td><td>\${x.event_type||''}</td><td>\${x.source||''}</td><td>\${x.level||''}</td><td>\${x.score??''}</td></tr>\`).join('')||'<tr><td colspan=6 class=muted>No events</td></tr>';
    const ab=document.querySelector('#al tbody'); ab.innerHTML=s.alertsRecent.map(x=>\`<tr><td>\${x.created_at||''}</td><td>\${x.device_id||''}</td><td>\${x.severity||''}</td><td>\${x.message||''}</td><td>\${x.status||''}</td></tr>\`).join('')||'<tr><td colspan=5 class=muted>No alerts</td></tr>';
  } load(); setInterval(load,5000);
  </script></body></html>`;
  res.writeHead(200, { "content-type": "text/html; charset=utf-8" }); res.end(html);
});
server.listen(PORT, () => console.log(`CloudGuard dashboard http://localhost:${PORT} (DB=${DB})`));

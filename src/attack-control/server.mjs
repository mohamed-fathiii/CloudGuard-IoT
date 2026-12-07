import http from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const execFileAsync = promisify(execFile);
const PORT = Number(process.env.PORT || 8090);
const BRIDGE = process.env.BRIDGE_URL || "http://10.130.5.103:8080/events";
const BRIDGE_HEALTH = process.env.BRIDGE_HEALTH_URL || BRIDGE.replace(/\/events\/?$/, "/health");

const DEVICES = [
  { name: "TV-Living", model: "Appliance(0)", ip: "192.168.20.122", type: "Appliance" },
  { name: "Light-Living", model: "Light", ip: "192.168.20.117", type: "Light" },
  { name: "Fan-Living", model: "Fan", ip: "192.168.20.102", type: "Fan" },
  { name: "AC-Living", model: "Air Conditioner", ip: "192.168.20.107", type: "HVAC" },
  { name: "Speaker-Living", model: "Home Speaker", ip: "192.168.20.120", type: "Speaker" },
  { name: "Motion-Living", model: "Motion Detector", ip: "192.168.30.106", type: "Sensor" },
  { name: "Temp-Living", model: "Temperature Monitor", ip: "192.168.20.116", type: "Sensor" },
  { name: "Fridge-Kitchen", model: "Appliance(0)", ip: "192.168.20.105", type: "Appliance" },
  { name: "Washer-Kitchen", model: "Appliance(0)", ip: "192.168.20.112", type: "Appliance" },
  { name: "Coffee-Kitchen", model: "Appliance(0)", ip: "192.168.20.118", type: "Appliance" },
  { name: "Smoke-Kitchen", model: "Smoke Detector", ip: "192.168.30.107", type: "Safety" },
  { name: "Gas-Kitchen", model: "CO Detector", ip: "192.168.30.101", type: "Safety" },
  { name: "Temp-Kitchen", model: "Temperature Monitor", ip: "192.168.20.103", type: "Sensor" },
  { name: "Humidity-Kitchen", model: "Humidity Monitor", ip: "192.168.20.111", type: "Sensor" },
  { name: "Leak-Kitchen", model: "Water Level Monitor", ip: "192.168.30.108", type: "Sensor" },
  { name: "Light-Master", model: "Light", ip: "192.168.20.106", type: "Light" },
  { name: "AC-Master", model: "Air Conditioner", ip: "192.168.20.108", type: "HVAC" },
  { name: "Motion-Master", model: "Motion Detector", ip: "192.168.30.100", type: "Sensor" },
  { name: "Window-Master", model: "Window", ip: "192.168.20.110", type: "Actuator" },
  { name: "Temp-Master", model: "Temperature Monitor", ip: "192.168.20.114", type: "Sensor" },
  { name: "Light-Secondary", model: "Smart LED", ip: "192.168.20.115", type: "Light" },
  { name: "AC-Secondary", model: "Air Conditioner", ip: "192.168.20.101", type: "HVAC" },
  { name: "Window-Secondary", model: "Window", ip: "192.168.20.109", type: "Actuator" },
  { name: "Leak-Bath", model: "Water Level Monitor", ip: "192.168.30.102", type: "Sensor" },
  { name: "Humidity-Bath", model: "Humidity Monitor", ip: "192.168.20.104", type: "Sensor" },
  { name: "Light-Bath", model: "Light", ip: "192.168.20.100", type: "Light" },
  { name: "GarageDoor-Garage", model: "Garage Door", ip: "192.168.30.109", type: "Actuator" },
  { name: "Motion-Garage", model: "Motion Detector", ip: "192.168.30.105", type: "Sensor" },
  { name: "Siren-Garage", model: "Siren", ip: "192.168.30.104", type: "Safety" },
  { name: "Camera-Entrance", model: "Webcam", ip: "192.168.30.111", type: "Camera" },
  { name: "DoorLock-Entrance", model: "Door", ip: "192.168.30.110", type: "Actuator" },
  { name: "Doorbell-Entrance", model: "RFID Reader", ip: "192.168.30.103", type: "Access" },
  { name: "Irrigation-Garden", model: "Lawn Sprinkler", ip: "192.168.20.113", type: "Actuator" },
  { name: "Soil-Garden", model: "Water Level Monitor", ip: "192.168.20.119", type: "Sensor" },
  { name: "Temp-Garden", model: "Temperature Monitor", ip: "192.168.20.121", type: "Sensor" },
];
const ALLOWED = new Set(DEVICES.map((d) => d.name));

const SCENARIOS = {
  unauthorized_access: {
    label: "Unauthorized Access Simulation",
    mode: "Simulation Event",
    severity: "high",
    expectedScore: "35 (MEDIUM) by itself",
    rule: "R3 Unauthorized command (bridge marks denied)",
    opensIncident: "No (score < 70 unless combined with other findings)",
    build: (d) => ({
      deviceId: d.name, eventType: "DOOR_OPEN", severity: "high",
      description: `Unauthorized access simulation on ${d.name}`,
      metadata: JSON.stringify({ command: "unlock_override", targetIp: d.ip, source_ip: "203.0.113.66", simulation_mode: true, attack_type: "unauthorized_access" }),
    }),
  },
  malicious_command: {
    label: "Malicious IoT Command Simulation",
    mode: "Simulation Event",
    severity: "high",
    expectedScore: "70 (HIGH) = R3 35 + R4 35",
    rule: "R3 Unauthorized command + R4 Abnormal payload size (real bytes measured by bridge)",
    opensIncident: "Yes (score >= 70, HIGH)",
    build: (d) => ({
      deviceId: d.name, eventType: "DOOR_OPEN", severity: "high",
      description: `Malicious command simulation on ${d.name}`,
      metadata: JSON.stringify({ command: "format_flash", targetIp: d.ip, source_ip: "203.0.113.66", simulation_mode: true, attack_type: "malicious_command" }),
      padding: "A".repeat(5000),
    }),
  },
  abnormal_payload: {
    label: "Abnormal Payload Size Simulation",
    mode: "Simulation Event",
    severity: "medium",
    expectedScore: "35 (MEDIUM)",
    rule: "R4 Abnormal payload size (real bytes measured by bridge)",
    opensIncident: "No (score < 70 unless combined)",
    build: (d) => ({
      deviceId: d.name, eventType: "DEVICE_STATUS", severity: "medium",
      description: `Abnormal payload simulation on ${d.name}`,
      metadata: JSON.stringify({ targetIp: d.ip, source_ip: "203.0.113.66", simulation_mode: true, attack_type: "abnormal_payload" }),
      padding: "B".repeat(5000),
    }),
  },
  suspicious_connections: {
    label: "Suspicious Connection Attempts",
    mode: "Simulation Event",
    severity: "medium",
    expectedScore: "35 (HIGH finding from R5) — total depends on context",
    rule: "R5 Abnormal connection frequency (12 CONNECTION_ATTEMPT events)",
    opensIncident: "Depends on final score (R5 alone gives 35; incident when total >= 70)",
    burst: 12,
    build: (d, i) => ({
      deviceId: d.name, eventType: "CONNECTION_ATTEMPT", severity: "medium",
      description: `Suspicious connection attempt ${i + 1} on ${d.name}`,
      metadata: JSON.stringify({ clientId: d.name, targetIp: d.ip, source_ip: "203.0.113.66", simulation_mode: true, attack_type: "suspicious_connection", seq: i + 1 }),
    }),
  },
  port_scan: {
    label: "Port Scan Detection (simulation event)",
    mode: "Simulation Event",
    severity: "medium",
    expectedScore: "0-35 (no dedicated PORT_SCAN rule; mapped/logged only)",
    rule: "Event mapped as PORT_SCAN in M4 normalization; no dedicated PORT_SCAN scoring rule in current code",
    opensIncident: "No by itself (no dedicated score rule). Stored for evidence only.",
    build: (d) => ({
      deviceId: d.name, eventType: "PORT_SCAN", severity: "medium",
      description: `Port scan simulation targeting ${d.name}`,
      metadata: JSON.stringify({ targetIp: d.ip, source_ip: "203.0.113.66", simulation_mode: true, attack_type: "port_scan" }),
    }),
  },
};

const RUN_LOG = [];
function logRun(entry) { RUN_LOG.unshift({ ts: new Date().toISOString(), ...entry }); if (RUN_LOG.length > 100) RUN_LOG.length = 100; }

function json(res, status, body) {
  res.writeHead(status, { "content-type": "application/json", "cache-control": "no-store" });
  res.end(JSON.stringify(body));
}

async function postBridge(payload) {
  const r = await fetch(BRIDGE, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  const text = await r.text();
  let body; try { body = JSON.parse(text); } catch { body = { raw: text }; }
  return { status: r.status, body };
}

async function handleSend(req, res) {
  let raw = ""; for await (const c of req) raw += c;
  const { deviceName, scenarioId, confirm } = JSON.parse(raw || "{}");
  const device = DEVICES.find((d) => d.name === deviceName);
  const scenario = SCENARIOS[scenarioId];
  if (!device || !ALLOWED.has(deviceName) || !scenario) return json(res, 400, { ok: false, error: "unknown or disallowed device/scenario" });
  if (confirm !== true) return json(res, 400, { ok: false, error: "confirmation required" });
  const results = [];
  const count = scenario.burst || 1;
  for (let i = 0; i < count; i++) {
    const payload = scenario.build(device, i);
    try {
      const r = await postBridge(payload);
      const accepted = r.status === 200 || r.status === 403;
      results.push({ i: i + 1, httpStatus: r.status, delivery: accepted ? (r.status === 403 ? "Rejected/Recorded" : "Accepted") : "Failed", eventUid: r.body?.eventUid || null, bridge: r.body });
    } catch (e) {
      results.push({ i: i + 1, httpStatus: 0, delivery: "Failed", error: e.message });
    }
  }
  const entry = { device: device.name, ip: device.ip, scenario: scenarioId, mode: scenario.mode, results: results.map(({ i, httpStatus, delivery, eventUid }) => ({ i, httpStatus, delivery, eventUid })) };
  logRun(entry);
  return json(res, 200, { ok: true, device, scenario: { id: scenarioId, label: scenario.label, mode: scenario.mode, rule: scenario.rule, expectedScore: scenario.expectedScore, opensIncident: scenario.opensIncident, severity: scenario.severity }, results });
}

async function queryDb(sql) {
  const dbUrl = process.env.DATABASE_URL;
  if (!dbUrl) return { available: false, reason: "DATABASE_URL not set on server" };
  try {
    const { stdout } = await execFileAsync("psql", [dbUrl, "-t", "-A", "-F", "|", "-c", sql], { timeout: 10000, windowsHide: true });
    return { available: true, rows: stdout.trim() ? stdout.trim().split("\n").map((l) => l.split("|")) : [] };
  } catch (e) {
    return { available: false, reason: "db check failed (see server logs/env)" };
  }
}

async function handleVerify(req, res) {
  let raw = ""; for await (const c of req) raw += c;
  const { eventUid } = JSON.parse(raw || "{}");
  if (!eventUid || !/^[a-f0-9]{32,128}$/i.test(eventUid)) return json(res, 400, { ok: false, error: "invalid eventUid" });
  const eventQ = `SELECT event_id, event_type, severity, detected_at FROM security_event WHERE raw_payload->>'eventUid'='${eventUid}' ORDER BY detected_at DESC LIMIT 1;`;
  const ev = await queryDb(eventQ);
  if (!ev.available) return json(res, 200, { ok: true, verification: "Verification Unavailable", reason: ev.reason, checkedAt: new Date().toISOString() });
  if (!ev.rows.length) return json(res, 200, { ok: true, verification: "Not Found (yet)", event: null, incident: null, checkedAt: new Date().toISOString() });
  const [event_id, event_type, severity, detected_at] = ev.rows[0];
  const incQ = `SELECT i.incident_id, i.title, i.severity, i.risk_score, i.opened_at FROM incident_event ie JOIN incident i ON i.incident_id=ie.incident_id WHERE ie.event_id='${event_id}' ORDER BY i.opened_at DESC LIMIT 1;`;
  const inc = await queryDb(incQ);
  const incident = inc.available && inc.rows.length ? { incident_id: inc.rows[0][0], title: inc.rows[0][1], severity: inc.rows[0][2], risk_score: inc.rows[0][3], opened_at: inc.rows[0][4] } : null;
  return json(res, 200, { ok: true, verification: "Verified in RDS", checkedAt: new Date().toISOString(), event: { event_id, event_type, severity, detected_at, eventUid }, incident, incidentNote: incident ? "Incident confirmed in DB." : "No linked incident found (may be expected for lower-score scenarios)." });
}

async function handlePreflight(_req, res) {
  const checks = [];
  checks.push({ name: "Attack Control Server", ok: true, detail: `listening on port ${PORT}` });
  try {
    const r = await fetch(BRIDGE_HEALTH, { signal: AbortSignal.timeout(4000) });
    const text = await r.text();
    checks.push({ name: "Pi Bridge reachable", ok: r.status === 200, detail: `HTTP ${r.status} ${text.slice(0, 120)}` });
  } catch (e) {
    checks.push({ name: "Pi Bridge reachable", ok: false, detail: e.message });
  }
  checks.push({ name: "AWS IoT publish path", ok: null, detail: "Indirect: confirmed when bridge accepts event (bridge publishes to AWS IoT)." });
  const dbUrl = !!process.env.DATABASE_URL;
  checks.push({ name: "RDS verification (server-side)", ok: dbUrl ? null : false, detail: dbUrl ? "DATABASE_URL set; verification endpoint can query." : "DATABASE_URL not set; DB verification will show Unavailable (use EC2 psql manually)." });
  return json(res, 200, { ok: true, checkedAt: new Date().toISOString(), checks });
}

function serveIndex(res) {
  const html = `<!doctype html>
<html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>CloudGuard Attack Control</title>
<style>
body{font-family:system-ui,Segoe UI,Arial;margin:20px;background:#0b1020;color:#e8ecf3}
h1{margin:0 0 6px;font-size:22px}.muted{color:#9aa7bd;font-size:13px}
.row{display:flex;gap:16px;flex-wrap:wrap;margin-top:16px}.card{background:#141b2d;border:1px solid #26324a;border-radius:10px;padding:16px;flex:1;min-width:320px}
label{display:block;margin:10px 0 4px;color:#9aa7bd;font-size:13px}
select,button,input{width:100%;padding:10px;border-radius:8px;border:1px solid #34445f;background:#0f1626;color:#e8ecf3}
button{background:#2f6fed;border:none;font-weight:600;cursor:pointer;margin-top:10px}button.secondary{background:#26324a}button:disabled{opacity:.6;cursor:wait}
pre{white-space:pre-wrap;word-break:break-word;background:#0a0f1a;padding:12px;border-radius:8px;font-size:12px;max-height:340px;overflow:auto}
.pill{display:inline-block;padding:2px 8px;border-radius:999px;background:#1e2a42;font-size:12px;margin-left:8px}
.sim{background:#3a2a12;color:#ffcc66}.real{background:#123a2a;color:#7ee2a8}
.ok{color:#7ee2a8}.bad{color:#ff8a8a}.warn{color:#ffcc66}
.grid{display:grid;grid-template-columns:160px 1fr;gap:6px 10px;font-size:13px}.k{color:#9aa7bd}
table{width:100%;border-collapse:collapse;font-size:12px}td,th{padding:6px 8px;border-bottom:1px solid #22304a;text-align:left;vertical-align:top}
</style></head>
<body>
<h1>CloudGuard Attack Control <span class="pill sim">Simulation / Lab only</span></h1>
<div class="muted">Authorized lab demo. Sends simulation events through real path: Pi bridge &rarr; AWS IoT &rarr; M4 &rarr; RDS. No IoT scripts modified. No real network packet capture.</div>
<div class="row">
  <div class="card">
    <h3 style="margin-top:0">1) Target (35 devices)</h3>
    <label>Device</label><select id="device"></select>
    <div class="grid" style="margin-top:10px">
      <div class="k">Name</div><div id="dName"></div>
      <div class="k">IP</div><div id="dIp"></div>
      <div class="k">Type / Model</div><div id="dType"></div>
      <div class="k">Mode</div><div><span id="dMode" class="pill sim">Simulation Event</span></div>
    </div>
    <label>Scenario</label><select id="scenario"></select>
    <div class="grid" style="margin-top:10px">
      <div class="k">Expected rule</div><div id="sRule"></div>
      <div class="k">Expected score</div><div id="sScore"></div>
      <div class="k">Opens incident?</div><div id="sIncident"></div>
      <div class="k">Expected severity</div><div id="sSev"></div>
    </div>
    <label><input type="checkbox" id="confirm" style="width:auto;margin-right:8px">I confirm this is an authorized lab simulation on the selected device only.</label>
    <button id="run">Start Simulation</button>
    <button id="preflightBtn" class="secondary">Run Preflight Check</button>
    <div class="muted" style="margin-top:10px">Bridge: <span id="bridge"></span></div>
  </div>
  <div class="card">
    <h3 style="margin-top:0">2) Send Result (real)</h3>
    <div id="status" class="muted">No run yet.</div>
    <pre id="out">{}</pre>
    <button id="verifyBtn" class="secondary">Verify eventUid in RDS</button>
    <div id="vStatus" class="muted" style="margin-top:8px"></div>
    <pre id="verifyOut">{}</pre>
  </div>
</div>
<div class="row">
  <div class="card">
    <h3 style="margin-top:0">3) Preflight</h3>
    <pre id="preflight">{}</pre>
  </div>
  <div class="card">
    <h3 style="margin-top:0">4) Run Log (local)</h3>
    <pre id="log">[]</pre>
  </div>
</div>
<script>
const DEVICES = ${JSON.stringify(DEVICES)};
const SCENARIOS = ${JSON.stringify(Object.fromEntries(Object.entries(SCENARIOS).map(([k,v])=>[k,{label:v.label,mode:v.mode,rule:v.rule,expectedScore:v.expectedScore,opensIncident:v.opensIncident,severity:v.severity,burst:v.burst||1}])))};
const deviceSel=document.getElementById('device');
const scenarioSel=document.getElementById('scenario');
DEVICES.forEach(d=>{const o=document.createElement('option');o.value=d.name;o.textContent=d.name+' ('+d.ip+')';deviceSel.appendChild(o);});
Object.entries(SCENARIOS).forEach(([k,v])=>{const o=document.createElement('option');o.value=k;o.textContent=v.label;scenarioSel.appendChild(o);});
function refresh(){
  const d=DEVICES.find(x=>x.name===deviceSel.value); const s=SCENARIOS[scenarioSel.value];
  document.getElementById('dName').textContent=d?d.name:'';
  document.getElementById('dIp').textContent=d?d.ip:'';
  document.getElementById('dType').textContent=d?(d.type+' / '+d.model):'';
  document.getElementById('dMode').textContent=s?s.mode:'Simulation Event';
  document.getElementById('sRule').textContent=s?s.rule:'';
  document.getElementById('sScore').textContent=s?s.expectedScore:'';
  document.getElementById('sIncident').textContent=s?s.opensIncident:'';
  document.getElementById('sSev').textContent=s?s.severity:'';
}
deviceSel.onchange=refresh; scenarioSel.onchange=refresh; refresh();
document.getElementById('bridge').textContent=${JSON.stringify(BRIDGE)};
let lastUid=null;
async function loadLog(){ try{ const r=await fetch('/api/log'); document.getElementById('log').textContent=JSON.stringify(await r.json(),null,2);}catch(e){} }
document.getElementById('preflightBtn').onclick=async()=>{ document.getElementById('preflight').textContent='Running...'; try{ const r=await fetch('/api/preflight'); document.getElementById('preflight').textContent=JSON.stringify(await r.json(),null,2);}catch(e){ document.getElementById('preflight').textContent=String(e);} };
document.getElementById('run').onclick=async()=>{
  if(!document.getElementById('confirm').checked){ alert('Confirm authorized lab simulation first.'); return; }
  const d=DEVICES.find(x=>x.name===deviceSel.value); const s=SCENARIOS[scenarioSel.value];
  if(!confirm('Run '+s.label+' against '+d.name+' ('+d.ip+')?\\nMode: '+s.mode+'\\nThis sends a lab simulation event to the real bridge.')) return;
  const btn=document.getElementById('run'); btn.disabled=true; document.getElementById('status').innerHTML='<span class="warn">Pending...</span>';
  try{
    const r=await fetch('/api/send',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({deviceName:deviceSel.value,scenarioId:scenarioSel.value,confirm:true})});
    const j=await r.json(); document.getElementById('out').textContent=JSON.stringify(j,null,2);
    const ok=j.results&&j.results.length&&j.results.every(x=>x.delivery==='Accepted'||x.delivery==='Rejected/Recorded');
    document.getElementById('status').innerHTML= ok?'<span class="ok">Sent to bridge (see delivery per event). Not an incident confirmation.</span>':'<span class="bad">Send failed or partial. See output.</span>';
    lastUid=(j.results||[]).map(x=>x.eventUid).find(Boolean)||lastUid;
    document.getElementById('vStatus').textContent= lastUid ? 'Last eventUid: '+lastUid+' (verify in RDS to confirm incident)' : 'No eventUid returned.';
    loadLog();
  }catch(e){ document.getElementById('status').innerHTML='<span class="bad">Error: '+e.message+'</span>'; }
  btn.disabled=false;
};
document.getElementById('verifyBtn').onclick=async()=>{
  if(!lastUid){ document.getElementById('vStatus').textContent='No eventUid yet.'; return; }
  document.getElementById('vStatus').textContent='Verifying '+lastUid+' ...';
  try{ const r=await fetch('/api/verify?eventUid='+encodeURIComponent(lastUid)); const j=await r.json(); document.getElementById('verifyOut').textContent=JSON.stringify(j,null,2);
    document.getElementById('vStatus').textContent = j.verification || 'done';
  }catch(e){ document.getElementById('vStatus').textContent='Verification error: '+e.message; }
};
loadLog(); refresh();
</script></body></html>`;
  res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" });
  res.end(html);
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://${req.headers.host || "localhost"}`);
  if (req.method === "GET" && url.pathname === "/") return serveIndex(res);
  if (req.method === "GET" && url.pathname === "/api/devices") return json(res, 200, { devices: DEVICES, scenarios: SCENARIOS });
  if (req.method === "GET" && url.pathname === "/api/log") return json(res, 200, { runs: RUN_LOG });
  if (req.method === "GET" && url.pathname === "/api/preflight") return handlePreflight(req, res).catch((e) => json(res, 500, { ok: false, error: e.message }));
  if (req.method === "GET" && url.pathname === "/api/verify") {
    const eventUid = url.searchParams.get("eventUid") || "";
    return handleVerify({ async *[Symbol.asyncIterator]() { yield Buffer.from(JSON.stringify({ eventUid })); } }, res).catch((e) => json(res, 500, { ok: false, error: e.message }));
  }
  if (req.method === "POST" && url.pathname === "/api/send") return handleSend(req, res).catch((e) => json(res, 500, { ok: false, error: e.message }));
  res.writeHead(404); res.end("not found");
});
server.listen(PORT, "0.0.0.0", () => console.log(`CloudGuard Attack Control on http://localhost:${PORT}  bridge=${BRIDGE}`));

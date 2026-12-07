/**
 * CloudGuard Pi Bridge v3 (PT SBC -> HTTP -> AWS IoT Core MQTT)
 * Deployed at /home/khaled/cloudguard-bridge/bridge.js
 * v2: reconnects MQTT automatically; intended to run under systemd.
 * v3: measures the real request body and enforces a command allowlist at the edge.
 */
const fs = require("fs");
const path = require("path");
const http = require("http");
const crypto = require("crypto");
const sdk = require("aws-iot-device-sdk-v2");

const certDir = path.join(__dirname, "certs");
const certificate = fs.readdirSync(certDir).find((f) => f.endsWith("-certificate.pem (1).crt"));
const privateKey = fs.readdirSync(certDir).find((f) => f.endsWith("-private.pem.key"));
const rootCA = path.join(certDir, "AmazonRootCA1.pem");
if (!certificate || !privateKey || !fs.existsSync(rootCA)) { console.error("Missing cert files in ./certs"); process.exit(1); }

const endpoint = process.env.MQTT_ENDPOINT || "a12el6od96irvl-ats.iot.eu-north-1.amazonaws.com";
const clientId = process.env.MQTT_CLIENT_ID || "CloudGuard-PT-Bridge-01";
const topic = process.env.MQTT_TOPIC || "CloudGuard/test/events";
const port = Number(process.env.BRIDGE_PORT || 8080);
const ALLOWED_COMMANDS = new Set(["lock", "unlock", "open", "close", "status"]);
const CG_URL = (process.env.CLOUDGUARD_URL || "https://cloudguard.coreitgroup.org").replace(/\/+$/, "");
const CG_EVENT_TYPES = new Set(["UNAUTHORIZED_ACCESS","FAILED_LOGIN","MALWARE_DETECTED","ANOMALOUS_TRAFFIC","PORT_SCAN","PRIVILEGE_ESCALATION","CONFIGURATION_CHANGE","DATA_EXFILTRATION","FIRMWARE_TAMPERING","OTHER"]);
const CG_SEVERITIES = new Set(["LOW","MEDIUM","HIGH","CRITICAL"]);
const deviceIdCache = new Map();

const log = (o) => console.log(JSON.stringify({ ts: new Date().toISOString(), ...o }));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function resolveCloudGuardDeviceId(name) {
  const key = String(name || "").trim();
  if (!key) return null;
  if (deviceIdCache.has(key)) return deviceIdCache.get(key);
  try {
    const r = await fetch(`${CG_URL}/api/v1/devices?search=${encodeURIComponent(key)}&pageSize=20`);
    const j = await r.json();
    const items = (j && j.data && j.data.items) || [];
    const hit = items.find((d) => String(d.deviceName || "").toLowerCase() === key.toLowerCase()) || items[0];
    const id = hit && hit.id ? hit.id : null;
    deviceIdCache.set(key, id);
    return id;
  } catch (e) {
    log({ stage: "cloudguard", status: "device_lookup_error", device: key, message: e && e.message });
    return null;
  }
}

async function forwardToCloudGuard(event, eventUid) {
  const sev = String(event.severity || "low").toUpperCase();
  const severity = CG_SEVERITIES.has(sev) ? sev : "LOW";
  const et = String(event.eventType || "OTHER").toUpperCase().replace(/[^A-Z0-9]+/g, "_");
  const eventType = CG_EVENT_TYPES.has(et) ? et : "OTHER";
  const deviceId = await resolveCloudGuardDeviceId(event.sourceId);
  const body = {
    sourceType: "IOT_DEVICE",
    eventType,
    severity,
    title: String(event.description || `${event.eventType} from ${event.sourceId}`).slice(0, 200),
    description: `Packet Tracer event (${event.sourceId}): ${event.description || event.eventType}`,
    rawPayload: { source: "packet_tracer_bridge", eventUid, sourceId: event.sourceId, originalEventType: event.eventType, metadata: event.metadata || {} },
  };
  if (deviceId) body.deviceId = deviceId;
  const srcIp = event && event.metadata && event.metadata.sourceIp;
  if (srcIp && /^\d+\.\d+\.\d+\.\d+$/.test(String(srcIp))) body.sourceIp = String(srcIp);
  const r = await fetch(`${CG_URL}/api/v1/security-events`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(body),
  });
  const text = await r.text();
  let data; try { data = JSON.parse(text); } catch { data = { raw: text.slice(0, 300) }; }
  if (!r.ok) throw new Error(`cloudguard ${r.status}: ${text.slice(0, 300)}`);
  return data;
}

function hashEvent(e) {
  return crypto.createHash("sha256")
    .update([e.sourceId, e.eventType, e.occurredAt, JSON.stringify(e.metadata || {})].join("|"))
    .digest("hex");
}

const seen = new Set();
function dedupe(id) {
  if (seen.has(id)) return false;
  seen.add(id);
  if (seen.size > 5000) seen.delete(seen.values().next().value);
  return true;
}

function normalize(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ok: false, error: "payload must be object" };
  const deviceId = String(input.deviceId || input.sourceId || input.device_id || "").trim();
  const eventType = String(input.eventType || input.event_type || input.type || "").trim();
  if (!deviceId || !eventType) return { ok: false, error: "deviceId and eventType are required" };
  const occurred = input.occurredAt || input.timestamp || new Date().toISOString();
  const when = new Date(occurred);
  if (Number.isNaN(when.getTime())) return { ok: false, error: "invalid occurredAt" };
  const metadata = (input.metadata && typeof input.metadata === "object" && !Array.isArray(input.metadata)) ? { ...input.metadata } : {};
  metadata.source = input.source || "packet_tracer_sbc";
  metadata.bridgeReceivedAt = new Date().toISOString();
  if (input.description && !metadata.description) metadata.description = String(input.description);
  const event = {
    sourceType: "simulated_iot",
    sourceId: deviceId,
    eventType,
    severity: String(input.severity || "low"),
    occurredAt: when.toISOString(),
    description: String(input.description || `${eventType} from ${deviceId}`),
    metadata,
  };
  return { ok: true, event, eventUid: hashEvent(event) };
}

let connection = null;
let connecting = null;

async function getConnection() {
  if (connection) return connection;
  if (connecting) return connecting;
  connecting = (async () => {
    const builder = sdk.iot.AwsIotMqttConnectionConfigBuilder
      .new_mtls_builder_from_path(path.join(certDir, certificate), path.join(certDir, privateKey));
    builder.with_certificate_authority_from_path(undefined, rootCA);
    builder.with_endpoint(endpoint);
    builder.with_client_id(clientId);
    builder.with_clean_session(true);
    const conn = new sdk.mqtt.MqttClient().new_connection(builder.build());
    conn.on("disconnect", () => {
      if (connection === conn) connection = null;
      log({ stage: "mqtt", status: "disconnected" });
    });
    conn.on("error", (e) => {
      if (connection === conn) connection = null;
      log({ stage: "mqtt", status: "error", message: e && e.message });
    });
    log({ stage: "mqtt", status: "connecting", endpoint, clientId, topic });
    await conn.connect();
    connection = conn;
    log({ stage: "mqtt", status: "connected" });
    return conn;
  })();
  try { return await connecting; } finally { connecting = null; }
}

async function keepConnected() {
  for (;;) {
    try { await getConnection(); return; }
    catch (e) {
      log({ stage: "mqtt", status: "connect_error", message: e && e.message });
      await sleep(5000);
    }
  }
}

async function publishEvent(payload) {
  let lastErr;
  for (let attempt = 1; attempt <= 3; attempt++) {
    try {
      const conn = await getConnection();
      await conn.publish(topic, payload, sdk.mqtt.QoS.AtLeastOnce);
      return;
    } catch (e) {
      lastErr = e;
      if (connection) { try { await connection.disconnect(); } catch {} connection = null; }
      log({ stage: "mqtt", status: "reconnect", attempt, message: e && e.message });
      await sleep(1000 * attempt);
    }
  }
  throw lastErr || new Error("publish failed");
}

async function main() {
  const server = http.createServer((req, res) => {
    if (req.method === "GET" && req.url === "/health") {
      res.writeHead(200, { "content-type": "application/json" });
      return res.end(JSON.stringify({ ok: true, service: "cloudguard-bridge", mqtt: connection ? "connected" : "disconnected" }));
    }
    if (req.method !== "POST" || req.url !== "/events") {
      res.writeHead(404); return res.end("not found");
    }
    let body = "";
    req.on("data", (c) => { body += c; if (body.length > 64 * 1024) req.destroy(); });
    req.on("end", async () => {
      let input;
      try { input = JSON.parse(body || "{}"); }
      catch {
        try {
          const params = new URLSearchParams(body);
          input = Object.fromEntries(params.entries());
          if (typeof input.metadata === "string") { try { input.metadata = JSON.parse(input.metadata); } catch {} }
        } catch { res.writeHead(400); return res.end(JSON.stringify({ ok: false, error: "invalid payload" })); }
      }
      const out = normalize(input);
      if (!out.ok) { res.writeHead(400); return res.end(JSON.stringify({ ok: false, error: out.error })); }
      const meta = out.event.metadata;
      meta.payloadSizeBytes = Buffer.byteLength(body, "utf8");
      meta.sourceIp = String(req.socket.remoteAddress || "").replace(/^::ffff:/, "");
      meta.clientId = out.event.sourceId;
      const command = typeof meta.command === "string" ? meta.command.trim() : "";
      const denied = command.length > 0 && !ALLOWED_COMMANDS.has(command);
      if (command) meta.authorizationResult = denied ? "denied" : "allowed";
      out.eventUid = hashEvent(out.event);
      if (!dedupe(out.eventUid)) {
        log({ stage: "dedupe", status: "duplicate", eventUid: out.eventUid, deviceId: out.event.sourceId });
        res.writeHead(200, { "content-type": "application/json" });
        return res.end(JSON.stringify({ ok: true, duplicate: true, eventUid: out.eventUid }));
      }
      const payload = JSON.stringify({ eventUid: out.eventUid, ...out.event });
      try {
        await publishEvent(payload);
        log({ stage: "publish", status: "ok", eventUid: out.eventUid, deviceId: out.event.sourceId, eventType: out.event.eventType, bytes: meta.payloadSizeBytes, command: command || null, denied, topic });
        // forward to CloudGuard dashboard (best-effort)
        let cg = { ok: false };
        try {
          const cgRes = await forwardToCloudGuard(out.event, out.eventUid);
          cg = { ok: true, id: cgRes && cgRes.data && cgRes.data.id, riskLevel: cgRes && cgRes.data && cgRes.data.riskLevel };
          log({ stage: "cloudguard", status: "ok", eventUid: out.eventUid, deviceId: out.event.sourceId, eventId: cg.id, riskLevel: cg.riskLevel });
        } catch (cgErr) {
          cg = { ok: false, error: cgErr && cgErr.message };
          log({ stage: "cloudguard", status: "error", eventUid: out.eventUid, message: cgErr && cgErr.message });
        }
        res.writeHead(denied ? 403 : 200, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: !denied, denied, eventUid: out.eventUid, bytes: meta.payloadSizeBytes, topic, cloudguard: cg }));
      } catch (err) {
        log({ stage: "publish", status: "error", eventUid: out.eventUid, message: err.message });
        res.writeHead(502, { "content-type": "application/json" });
        res.end(JSON.stringify({ ok: false, error: "publish_failed" }));
      }
    });
  });
  server.listen(port, "0.0.0.0", () => log({ stage: "http", status: "listening", port }));
  keepConnected();
}

const shutdown = async () => {
  try { if (connection) await connection.disconnect(); } catch {}
  process.exit(0);
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
main().catch((e) => { console.error("BRIDGE ERROR:", e); process.exit(1); });

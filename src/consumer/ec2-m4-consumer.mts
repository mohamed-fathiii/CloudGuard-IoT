/**
 * CloudGuard EC2 M4 Consumer (M2 schema compatible)
 * AWS IoT Core -> M4 DetectionPipeline -> PostgreSQL RDS
 * v2: MQTT auto-reconnect, DB reconnect, transactional writes, systemd-ready.
 * Run on EC2 with node >= 23 (native TS strip types).
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { createRequire } from "node:module";
import { DetectionPipeline } from "../src/lib/risk/pipeline.ts";

const require = createRequire(import.meta.url);
const sdk = require("aws-iot-device-sdk-v2");
const { Client } = require("pg");

const certDir = join(process.cwd(), "..", "certs");
const crt = readdirSync(certDir).find((f: string) => f.endsWith("-certificate.pem.crt"));
const key = readdirSync(certDir).find((f: string) => f.endsWith("-private.pem.key"));
const ca = join(certDir, "AmazonRootCA1.pem");
const endpoint = process.env.MQTT_ENDPOINT || "a12el6od96irvl-ats.iot.eu-north-1.amazonaws.com";
const clientId = process.env.MQTT_CLIENT_ID_CONSUMER || "CloudGuard-M4-Consumer-01";
const topic = process.env.MQTT_TOPIC || "CloudGuard/test/events";

const MAP: Record<string, string> = {
  FAILED_AUTHENTICATION: "FAILED_LOGIN", FAILED_LOGIN: "FAILED_LOGIN",
  UNAUTHORIZED_COMMAND: "UNAUTHORIZED_ACCESS", UNAUTHORIZED_TOPIC_ACCESS: "UNAUTHORIZED_ACCESS", IDENTITY_MISMATCH: "UNAUTHORIZED_ACCESS",
  MQTT_FLOOD: "ANOMALOUS_TRAFFIC", ABNORMAL_CONNECTION_FREQUENCY: "ANOMALOUS_TRAFFIC", ANOMALOUS_TRAFFIC: "ANOMALOUS_TRAFFIC",
  PORT_SCAN: "PORT_SCAN", MALWARE_DETECTED: "MALWARE_DETECTED", DATA_EXFILTRATION: "DATA_EXFILTRATION",
  PRIVILEGE_ESCALATION: "PRIVILEGE_ESCALATION", CONFIGURATION_CHANGE: "CONFIGURATION_CHANGE", FIRMWARE_TAMPERING: "FIRMWARE_TAMPERING",
};
const mapType = (t: string) => MAP[t] || "OTHER";
const sev = (s: string) => String(s || "low").toUpperCase();
const log = (o: any) => console.log(JSON.stringify({ ts: new Date().toISOString(), ...o }));
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// RDS cert covers the DNS hostname only; rewrite IP-based URLs and verify with the AWS RDS CA bundle.
const cs = (() => {
  const u = new URL(process.env.DATABASE_URL as string);
  u.hostname = process.env.PGHOSTNAME || "cloudguard-db1.c7uy2kk4edth.eu-north-1.rds.amazonaws.com";
  u.searchParams.delete("sslmode");
  u.searchParams.delete("uselibpqcompat");
  return u.toString();
})();
const dbOptions = { connectionString: cs, ssl: { ca: readFileSync(join(process.cwd(), "rds-ca.pem")), rejectUnauthorized: true } };
let pg = new Client(dbOptions);
let dbReady = false;

async function db() {
  if (dbReady) return pg;
  await pg.connect();
  pg.on("error", (e: any) => { dbReady = false; log({ stage: "db", status: "error", message: e && e.message }); });
  dbReady = true;
  log({ stage: "db", status: "connected" });
  return pg;
}

async function resetDb() {
  dbReady = false;
  try { await pg.end(); } catch {}
  pg = new Client(dbOptions);
}

const pipeline = new DetectionPipeline();

async function store(input: any, mqttTopic: string) {
  const deviceId = String(input.sourceId || input.deviceId || "").trim();
  const eventType = String(input.eventType || "").trim();
  if (!deviceId || !eventType) return { status: "skip" };
  const occurredAt = input.occurredAt || new Date().toISOString();
  const eventUid = input.eventUid || null;

  const client = await db();
  await client.query("BEGIN");
  try {
    if (eventUid) {
      const dup = await client.query("SELECT event_id FROM security_event WHERE raw_payload->>'eventUid'=$1 LIMIT 1", [eventUid]);
      if (dup.rowCount) { await client.query("COMMIT"); return { status: "duplicate", eventUid }; }
    }

    const dr = await client.query(
      "INSERT INTO device (device_name,device_type,environment,is_simulated,status,last_seen_at) VALUES ($1,$2,'SIMULATION',true,'ONLINE',now()) ON CONFLICT (device_name) DO UPDATE SET last_seen_at=now(),status='ONLINE' RETURNING device_id",
      [deviceId, "IOT_DEVICE"]
    );
    const did = dr.rows[0].device_id;

    const r = await pipeline.assess({
      sourceType: "simulated_iot", sourceId: deviceId, eventType,
      severity: String(input.severity || "low") as any,
      description: String(input.description || eventType + " from " + deviceId),
      occurredAt, metadata: Object.assign({}, input.metadata || {}, { mqttTopic, eventUid }),
    });
    if (!r.success || !r.risk) { await client.query("ROLLBACK"); return { status: "m4_error", errors: r.errors }; }

    const ev = await client.query(
      "INSERT INTO security_event (source_type,device_id,event_type,severity,title,description,raw_payload,detected_at) VALUES ('IOT_DEVICE',$1,$2,$3,$4,$5,$6::jsonb,$7) RETURNING event_id",
      [did, mapType(eventType), sev(r.normalized?.severity || input.severity), eventType + " on " + deviceId,
       r.normalized?.description || "", JSON.stringify(Object.assign({ eventUid }, input)), occurredAt]
    );
    const eid = ev.rows[0].event_id;

    await client.query(
      "INSERT INTO risk_assessment (event_id,risk_score,risk_level,confidence_score,scoring_model_version,explanation,factors,assessed_at) VALUES ($1,$2,$3,NULL,'m4-v1',$4,$5::jsonb,$6)",
      [eid, r.risk.score, sev(r.risk.level), (r.risk.reasons || []).join("; ") || "no findings", JSON.stringify({ findings: r.risk.findings }), r.risk.assessedAt.toISOString()]
    );

    let iid = null;
    if (["HIGH", "CRITICAL"].includes(sev(r.risk.level))) {
      const inc = await client.query(
        "INSERT INTO incident (title,description,severity,status,risk_score) VALUES ($1,$2,$3,'OPEN',$4) RETURNING incident_id",
        ["Risk " + sev(r.risk.level) + ": " + eventType + " on " + deviceId, (r.risk.reasons || []).join("; "), sev(r.risk.level), r.risk.score]
      );
      iid = inc.rows[0].incident_id;
      await client.query("INSERT INTO incident_event (incident_id,event_id) VALUES ($1,$2) ON CONFLICT DO NOTHING", [iid, eid]);
    }

    await client.query("COMMIT");
    return { status: "stored", eventUid, eventId: eid, incidentId: iid, score: r.risk.score, level: r.risk.level };
  } catch (e) {
    await client.query("ROLLBACK");
    throw e;
  }
}

async function handle(t: string, payload: Uint8Array) {
  log({ stage: "recv", topic: t, bytes: payload.length });
  try {
    const out = await store(JSON.parse(Buffer.from(payload).toString("utf8")), t);
    log({ stage: "consume", topic: t, ...out });
  } catch (e: any) {
    log({ stage: "consume", topic: t, status: "error", message: e && e.message });
    await resetDb();
  }
}

function build() {
  const b = sdk.iot.AwsIotMqttConnectionConfigBuilder.new_mtls_builder_from_path(join(certDir, crt), join(certDir, key));
  b.with_certificate_authority_from_path(undefined, ca);
  b.with_endpoint(endpoint);
  b.with_client_id(clientId);
  b.with_clean_session(true);
  return new sdk.mqtt.MqttClient().new_connection(b.build());
}

async function run() {
  await db().catch((e: any) => log({ stage: "db", status: "connect_error", message: e && e.message }));
  for (;;) {
    let conn: any = null;
    try {
      conn = build();
      conn.on("message", handle);
      log({ stage: "mqtt", status: "connecting", endpoint, clientId, topic });
      await conn.connect();
      await conn.subscribe(topic, sdk.mqtt.QoS.AtLeastOnce);
      log({ stage: "mqtt", status: "subscribed", topic });
      await new Promise((resolve) => { conn.on("disconnect", resolve); conn.on("error", resolve); });
      log({ stage: "mqtt", status: "disconnected", action: "reconnect" });
    } catch (e: any) {
      log({ stage: "mqtt", status: "connect_error", message: e && e.message });
    }
    try { if (conn) await conn.disconnect(); } catch {}
    await sleep(5000);
  }
}

process.on("SIGINT", () => process.exit(0));
process.on("SIGTERM", () => process.exit(0));
run().catch((e) => { console.error("CONSUMER ERROR:", e); process.exit(1); });

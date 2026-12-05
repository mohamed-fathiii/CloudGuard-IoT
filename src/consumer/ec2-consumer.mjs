#!/usr/bin/env node
/**
 * EC2 consumer reference (deploy to /home/ec2-user/cloudguard).
 * Subscribes MQTT TLS, runs M4 pipeline, stores to PostgreSQL RDS.
 * Uses existing certs/env vars. No secrets in code.
 */
import { createRequire } from "node:module";
import { createHash } from "node:crypto";
import { DetectionPipeline } from "../lib/risk/pipeline.ts";

const require = createRequire(import.meta.url);
const mqtt = require("mqtt"); // npm i mqtt
const { Client } = require("pg"); // npm i pg

const MQTT = {
  host: process.env.MQTT_HOST, port: Number(process.env.MQTT_PORT || 8883),
  clientId: process.env.MQTT_CLIENT_ID_CONSUMER || "CloudGuard-EC2-M4-01",
  topic: process.env.MQTT_TOPIC || "CloudGuard/#",
};
const pg = new Client({
  host: process.env.PGHOST, port: Number(process.env.PGPORT || 5432),
  database: process.env.PGDATABASE || "postgres", user: process.env.PGUSER,
  password: process.env.PGPASSWORD, ssl: { rejectUnauthorized: true },
});

function uid(e) {
  return createHash("sha256").update([e.sourceId,e.eventType,e.occurredAt,JSON.stringify(e.metadata||{})].join("|")).digest("hex");
}

async function storeAndProcess(msg, topic) {
  const input = JSON.parse(msg.toString());
  const eventUid = input.eventUid || uid(input);
  const now = new Date().toISOString();
  await pg.query("BEGIN");
  try {
    const dev = input.sourceId || input.deviceId;
    await pg.query(`INSERT INTO devices(device_id,source,last_seen_at) VALUES($1,'packet_tracer',$2) ON CONFLICT (device_id) DO UPDATE SET last_seen_at=EXCLUDED.last_seen_at`, [dev, now]);
    const raw = await pg.query(
      `INSERT INTO raw_events(event_uid,device_id,source,topic,event_type,severity,payload,occurred_at)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8) ON CONFLICT (event_uid) DO NOTHING RETURNING id`,
      [eventUid, dev, "packet_tracer_sbc", topic, input.eventType, input.severity||"low", JSON.stringify(input), input.occurredAt||now]
    );
    if (raw.rowCount === 0) { await pg.query("COMMIT"); return {status:"duplicate",eventUid}; }
    const rawId = raw.rows[0].id;
    await pg.query(`INSERT INTO processing_logs(raw_event_id,stage,status,message) VALUES($1,'receive','ok','received')`, [rawId]);
    const pipeline = new DetectionPipeline();
    const result = await pipeline.assess(input);
    if (!result.success || !result.risk) {
      await pg.query(`INSERT INTO processing_logs(raw_event_id,stage,status,message) VALUES($1,'m4','error',$2)`, [rawId,(result.errors||[]).join(";")]);
      await pg.query("COMMIT"); return {status:"error",eventUid,rawId};
    }
    await pg.query(`INSERT INTO normalized_events(raw_event_id,device_id,source_type,event_type,severity,description,occurred_at,metadata) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
      [rawId,dev,result.normalized?.sourceType||'simulated_iot',result.normalized?.eventType||input.eventType,result.normalized?.severity||input.severity||'low',result.normalized?.description||'',(result.normalized?.occurredAt||new Date(now)).toISOString(),JSON.stringify(result.normalized?.metadata||{})]);
    for (const f of result.risk.findings) {
      await pg.query(`INSERT INTO detection_results(raw_event_id,device_id,rule_id,title,severity,description,detected_at,details) VALUES($1,$2,$3,$4,$5,$6,$7,$8)`,
        [rawId,dev,f.ruleId,f.title,f.severity,f.description,f.detectedAt.toISOString(),JSON.stringify(f.details||{})]);
    }
    await pg.query(`INSERT INTO risk_scores(raw_event_id,device_id,score,level,reasons,assessed_at) VALUES($1,$2,$3,$4,$5,$6)`,
      [rawId,dev,result.risk.score,result.risk.level,JSON.stringify(result.risk.reasons),result.risk.assessedAt.toISOString()]);
    if (["high","critical"].includes(result.risk.level)) {
      await pg.query(`INSERT INTO alerts(raw_event_id,device_id,alert_type,severity,message) VALUES($1,$2,'risk_threshold',$3,$4)`,
        [rawId,dev,result.risk.level,`Risk ${result.risk.level} (${result.risk.score}) for ${dev}`]);
    }
    await pg.query(`INSERT INTO processing_logs(raw_event_id,stage,status,message) VALUES($1,'db_commit','ok','stored')`, [rawId]);
    await pg.query("COMMIT");
    return {status:"stored",eventUid,rawId,score:result.risk.score,level:result.risk.level};
  } catch (e) {
    await pg.query("ROLLBACK"); throw e;
  }
}

async function main() {
  await pg.connect();
  const client = mqtt.connect({ host:MQTT.host, port:MQTT.port, clientId:MQTT.clientId, protocol:"mqtts",
    ca: process.env.MQTT_CA && require("fs").readFileSync(process.env.MQTT_CA),
    cert: process.env.MQTT_CERT && require("fs").readFileSync(process.env.MQTT_CERT),
    key: process.env.MQTT_KEY && require("fs").readFileSync(process.env.MQTT_KEY),
    rejectUnauthorized:true, reconnectPeriod:5000 });
  client.on("connect", () => { console.log("mqtt connected"); client.subscribe(MQTT.topic); });
  client.on("message", async (topic, msg) => {
    try { console.log(JSON.stringify(await storeAndProcess(msg, topic))); }
    catch (e) { console.error(JSON.stringify({stage:"error",message:e.message})); }
  });
}
main().catch(e=>{ console.error(e); process.exit(1); });

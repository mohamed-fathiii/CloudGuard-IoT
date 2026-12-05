/**
 * Local end-to-end proof (no RDS/Pi/EC2 required).
 * Flow: PT-style event -> bridge normalize/dedupe -> M4 pipeline -> SQLite write/read.
 * Uses Node built-in sqlite for a real write/read test in this environment.
 */
import { DatabaseSync } from "node:sqlite";
import { createHash } from "node:crypto";
import { mkdirSync } from "node:fs";
import path from "node:path";
import { DetectionPipeline } from "../lib/risk/pipeline.ts";

type PtEvent = { deviceId: string; eventType: string; severity?: string; occurredAt: string; description?: string; metadata?: Record<string, unknown>; source?: string };

function normalize(input: PtEvent) {
  const deviceId = String(input.deviceId || "").trim();
  const eventType = String(input.eventType || "").trim();
  if (!deviceId || !eventType) throw new Error("deviceId/eventType required");
  const occurredAt = new Date(input.occurredAt).toISOString();
  const normalized = {
    sourceType: "simulated_iot" as const,
    sourceId: deviceId,
    eventType,
    severity: (input.severity || "low") as "low" | "medium" | "high" | "critical",
    description: input.description || `${eventType} from ${deviceId}`,
    occurredAt,
    metadata: { ...(input.metadata || {}), source: input.source || "packet_tracer" },
  };
  const eventUid = createHash("sha256").update([normalized.sourceId, normalized.eventType, normalized.occurredAt, JSON.stringify(normalized.metadata)].join("|")).digest("hex");
  return { eventUid, normalized, topic: `cloudguard/pt/${deviceId}/events` };
}

const dbDir = path.resolve("data");
mkdirSync(dbDir, { recursive: true });
const dbPath = path.join(dbDir, "cloudguard-local-proof.db");
const db = new DatabaseSync(dbPath);
db.exec(`
CREATE TABLE IF NOT EXISTS devices (device_id TEXT PRIMARY KEY, source TEXT, last_seen_at TEXT);
CREATE TABLE IF NOT EXISTS raw_events (id INTEGER PRIMARY KEY AUTOINCREMENT, event_uid TEXT UNIQUE, device_id TEXT, source TEXT, topic TEXT, event_type TEXT, severity TEXT, payload TEXT, occurred_at TEXT);
CREATE TABLE IF NOT EXISTS normalized_events (id INTEGER PRIMARY KEY AUTOINCREMENT, raw_event_id INTEGER UNIQUE, device_id TEXT, source_type TEXT, event_type TEXT, severity TEXT, description TEXT, occurred_at TEXT, metadata TEXT);
CREATE TABLE IF NOT EXISTS detection_results (id INTEGER PRIMARY KEY AUTOINCREMENT, raw_event_id INTEGER, device_id TEXT, rule_id TEXT, title TEXT, severity TEXT, description TEXT, detected_at TEXT);
CREATE TABLE IF NOT EXISTS risk_scores (id INTEGER PRIMARY KEY AUTOINCREMENT, raw_event_id INTEGER UNIQUE, device_id TEXT, score INTEGER, level TEXT, reasons TEXT, assessed_at TEXT);
CREATE TABLE IF NOT EXISTS alerts (id INTEGER PRIMARY KEY AUTOINCREMENT, raw_event_id INTEGER, device_id TEXT, alert_type TEXT, severity TEXT, message TEXT, status TEXT);
CREATE TABLE IF NOT EXISTS processing_logs (id INTEGER PRIMARY KEY AUTOINCREMENT, raw_event_id INTEGER, stage TEXT, status TEXT, message TEXT, logged_at TEXT);
`);

const insertLog = db.prepare(`INSERT INTO processing_logs (raw_event_id, stage, status, message, logged_at) VALUES (?,?,?,?,?)`);
const log = (rawId: number | null, stage: string, status: string, message: string) => insertLog.run(rawId, stage, status, message, new Date().toISOString());

const pipeline = new DetectionPipeline();

async function ingest(input: PtEvent) {
  const { eventUid, normalized, topic } = normalize(input);
  const now = new Date().toISOString();
  db.prepare(`INSERT OR IGNORE INTO devices (device_id, source, last_seen_at) VALUES (?,?,?)`).run(normalized.sourceId, "packet_tracer", now);
  const rawRes = db.prepare(`INSERT OR IGNORE INTO raw_events (event_uid, device_id, source, topic, event_type, severity, payload, occurred_at) VALUES (?,?,?,?,?,?,?,?)`)
    .run(eventUid, normalized.sourceId, "packet_tracer_sbc", topic, normalized.eventType, normalized.severity, JSON.stringify(input), normalized.occurredAt);
  if (Number(rawRes.changes) === 0) {
    log(null, "ingest", "duplicate", `duplicate event_uid ${eventUid}`);
    return { status: "duplicate", eventUid };
  }
  const rawId = Number(rawRes.lastInsertRowid);
  log(rawId, "bridge_receive", "ok", "received and normalized");
  db.prepare(`INSERT INTO normalized_events (raw_event_id, device_id, source_type, event_type, severity, description, occurred_at, metadata) VALUES (?,?,?,?,?,?,?,?)`)
    .run(rawId, normalized.sourceId, normalized.sourceType, normalized.eventType, normalized.severity, normalized.description, normalized.occurredAt, JSON.stringify(normalized.metadata));

  const result = await pipeline.assess({
    sourceType: normalized.sourceType, sourceId: normalized.sourceId, eventType: normalized.eventType,
    severity: normalized.severity, description: normalized.description, occurredAt: normalized.occurredAt, metadata: normalized.metadata,
  });
  if (!result.success || !result.risk) {
    log(rawId, "m4", "error", (result.errors || []).join("; ") || "unknown");
    return { status: "error", eventUid, rawId, errors: result.errors };
  }
  log(rawId, "m4", "ok", `score=${result.risk.score} level=${result.risk.level}`);

  for (const f of result.risk.findings) {
    db.prepare(`INSERT INTO detection_results (raw_event_id, device_id, rule_id, title, severity, description, detected_at) VALUES (?,?,?,?,?,?,?)`)
      .run(rawId, normalized.sourceId, f.ruleId, f.title, f.severity, f.description, f.detectedAt.toISOString());
  }
  db.prepare(`INSERT INTO risk_scores (raw_event_id, device_id, score, level, reasons, assessed_at) VALUES (?,?,?,?,?,?)`)
    .run(rawId, normalized.sourceId, result.risk.score, result.risk.level, JSON.stringify(result.risk.reasons), result.risk.assessedAt.toISOString());

  if (result.risk.level === "high" || result.risk.level === "critical") {
    db.prepare(`INSERT INTO alerts (raw_event_id, device_id, alert_type, severity, message, status) VALUES (?,?,?,?,?,?)`)
      .run(rawId, normalized.sourceId, "risk_threshold", result.risk.level, `Risk ${result.risk.level} (${result.risk.score}) for ${normalized.sourceId}`, "open");
  }
  log(rawId, "db_commit", "ok", "stored");
  return { status: "stored", eventUid, rawId, score: result.risk.score, level: result.risk.level, findings: result.risk.findings.map(f => f.ruleId) };
}

async function main() {
  const sample: PtEvent = {
    deviceId: "Door-Lock-Front",
    eventType: "FAILED_AUTHENTICATION",
    severity: "high",
    occurredAt: "2026-12-05T10:00:00Z",
    description: "Repeated failed unlock attempts (PT event forwarded by SBC)",
    metadata: { source: "packet_tracer_sbc", failedAttempts: 6, windowMinutes: 5, transport: "simulated" },
  };

  const r1 = await ingest(sample);
  const r2 = await ingest(sample); // duplicate
  const readback = db.prepare(`SELECT r.id,r.event_uid,r.device_id,r.event_type,r.source, n.severity as normalized_severity, s.score,s.level, (SELECT COUNT(*) FROM detection_results d WHERE d.raw_event_id=r.id) as finding_count, (SELECT COUNT(*) FROM alerts a WHERE a.raw_event_id=r.id) as alert_count FROM raw_events r LEFT JOIN normalized_events n ON n.raw_event_id=r.id LEFT JOIN risk_scores s ON s.raw_event_id=r.id WHERE r.event_uid=?`).get(r1.eventUid) as any;
  const logs = db.prepare(`SELECT stage,status,message FROM processing_logs WHERE raw_event_id=? ORDER BY id`).all((r1 as any).rawId) as any[];

  console.log(JSON.stringify({ dbPath, firstIngest: r1, duplicateIngest: r2, readback, logs }, null, 2));
  db.close();
}

main().catch((e) => { console.error(e); process.exit(1); });

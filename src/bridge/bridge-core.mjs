import { createHash } from "node:crypto";

// Validates + normalizes a Packet Tracer/SBC event into the CloudGuard envelope.
// No device scripts are modified; this is the receiver contract.
export function normalizeBridgeEvent(input, now = new Date()) {
  const errors = [];
  if (!input || typeof input !== "object" || Array.isArray(input)) {
    return { ok: false, errors: ["payload must be an object"] };
  }
  const deviceId = pickStr(input.deviceId ?? input.device_id ?? input.sourceId);
  const eventType = pickStr(input.eventType ?? input.event_type ?? input.type);
  const source = pickStr(input.source) || "packet_tracer";
  const occurredAt = pickStr(input.occurredAt ?? input.occurred_at ?? input.timestamp);
  const severity = pickStr(input.severity) || "low";

  if (!deviceId) errors.push("deviceId is required");
  if (!eventType) errors.push("eventType is required");
  const when = occurredAt ? new Date(occurredAt) : now;
  if (Number.isNaN(when.getTime())) errors.push("occurredAt is invalid");
  if (errors.length) return { ok: false, errors };

  const metadata = isObj(input.metadata) ? { ...input.metadata } : {};
  const normalized = {
    sourceType: "simulated_iot",
    sourceId: deviceId,
    eventType,
    severity,
    description: pickStr(input.description) || `${eventType} from ${deviceId}`,
    occurredAt: when.toISOString(),
    metadata: { ...metadata, source, bridgeReceivedAt: now.toISOString() },
  };
  const eventUid = hashEvent(normalized);
  return { ok: true, eventUid, normalized, topic: `cloudguard/pt/${deviceId}/events` };
}

export function hashEvent(e) {
  const key = [e.sourceId, e.eventType, e.occurredAt, JSON.stringify(e.metadata ?? {})].join("|");
  return createHash("sha256").update(key).digest("hex");
}

export class DedupeCache {
  constructor(max = 5000) { this.max = max; this.seen = new Set(); }
  has(id) { return this.seen.has(id); }
  add(id) {
    if (this.seen.has(id)) return false;
    this.seen.add(id);
    if (this.seen.size > this.max) {
      const first = this.seen.values().next().value;
      this.seen.delete(first);
    }
    return true;
  }
}

function pickStr(v) { return typeof v === "string" && v.trim() ? v.trim() : ""; }
function isObj(v) { return v && typeof v === "object" && !Array.isArray(v); }

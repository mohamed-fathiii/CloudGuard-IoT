-- CloudGuard IoT - PostgreSQL schema (safe migration)
-- Stores device registry, raw/normalized events, detections, risk, alerts, logs.

CREATE TABLE IF NOT EXISTS devices (
  device_id TEXT PRIMARY KEY,
  display_name TEXT,
  device_type TEXT,
  location TEXT,
  source TEXT NOT NULL DEFAULT 'packet_tracer',
  registered_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  last_seen_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS raw_events (
  id BIGSERIAL PRIMARY KEY,
  event_uid TEXT UNIQUE NOT NULL,
  device_id TEXT REFERENCES devices(device_id),
  source TEXT NOT NULL,
  topic TEXT,
  event_type TEXT NOT NULL,
  severity TEXT,
  payload JSONB NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  occurred_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS normalized_events (
  id BIGSERIAL PRIMARY KEY,
  raw_event_id BIGINT UNIQUE REFERENCES raw_events(id) ON DELETE CASCADE,
  device_id TEXT REFERENCES devices(device_id),
  source_type TEXT NOT NULL,
  event_type TEXT NOT NULL,
  severity TEXT NOT NULL,
  description TEXT,
  occurred_at TIMESTAMPTZ NOT NULL,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS detection_results (
  id BIGSERIAL PRIMARY KEY,
  raw_event_id BIGINT REFERENCES raw_events(id) ON DELETE CASCADE,
  device_id TEXT REFERENCES devices(device_id),
  rule_id TEXT NOT NULL,
  title TEXT NOT NULL,
  severity TEXT NOT NULL,
  description TEXT,
  detected_at TIMESTAMPTZ NOT NULL,
  details JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE IF NOT EXISTS risk_scores (
  id BIGSERIAL PRIMARY KEY,
  raw_event_id BIGINT UNIQUE REFERENCES raw_events(id) ON DELETE CASCADE,
  device_id TEXT REFERENCES devices(device_id),
  score INTEGER NOT NULL,
  level TEXT NOT NULL,
  reasons JSONB NOT NULL DEFAULT '[]'::jsonb,
  assessed_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS alerts (
  id BIGSERIAL PRIMARY KEY,
  raw_event_id BIGINT REFERENCES raw_events(id) ON DELETE CASCADE,
  device_id TEXT REFERENCES devices(device_id),
  alert_type TEXT NOT NULL,
  severity TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS processing_logs (
  id BIGSERIAL PRIMARY KEY,
  raw_event_id BIGINT REFERENCES raw_events(id) ON DELETE SET NULL,
  stage TEXT NOT NULL,
  status TEXT NOT NULL,
  message TEXT,
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  logged_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_raw_events_device_time ON raw_events(device_id, received_at DESC);
CREATE INDEX IF NOT EXISTS idx_detection_results_device_time ON detection_results(device_id, detected_at DESC);
CREATE INDEX IF NOT EXISTS idx_alerts_status_time ON alerts(status, created_at DESC);

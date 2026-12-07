/**
 * ================================================================
 *  CloudGuard IoT ΓÇö Physical Schema (Drizzle ORM + PostgreSQL 16)
 * ================================================================
 *
 *  ΓÜá∩╕Å ╪º┘ä┘à╪▒╪¼╪╣ ╪º┘ä╪¡╪º┘â┘à: `Database-Design/Physical-Schema.docx` + `ERD_Dgram.pdf`
 *     ╪º┘ä┘ä┘è ╪º┘ä┘ü╪▒┘è┘é ╪╣┘à┘ä┘ç┘à ┘ê┘à┘ê╪¼┘ê╪»┘è┘å ╪╣┘ä┘ë GitHub.
 *     ╪º┘ä┘à┘ä┘ü ╪»┘ç **┘à╪▒╪ó╪⌐ ╪ú┘à┘è┘å╪⌐** ┘ä┘ä╪¬╪╡┘à┘è┘à ╪»┘ç ΓÇö ┘à╪┤ ╪º╪¼╪¬┘ç╪º╪» ╪┤╪«╪╡┘è.
 *
 *  8 ╪¼╪»╪º┘ê┘ä ┬╖ 86 ╪╣┘à┘ê╪» ┬╖ ┘à┘ü╪▒╪»╪º╪¬ ┘à╪│┘è╪╖╪▒ ╪╣┘ä┘è┘ç╪º (UPPER_SNAKE_CASE)
 *
 *  ╪º┘ä╪º╪«╪¬┘ä╪º┘ü╪º╪¬ ╪º┘ä╪¼┘ê┘ç╪▒┘è╪⌐ ╪╣┘å ╪ú┘è schema ╪│╪º╪¿┘é:
 *   - ╪º┘ä╪ú╪│┘à╪º╪í **┘à┘ü╪▒╪»╪⌐**: device / security_event / audit_log (┘à╪┤ devices...)
 *   - PKs ┘â┘ä┘ç╪º `uuid` ╪¿┘Ç `gen_random_uuid()` (┘à╪┤ text prefixed)
 *   - `security_event` ┘à╪º┘ä┘ç╪º╪┤ device_id ╪Ñ╪¼╪¿╪º╪▒┘è: source_type ╪¿┘è╪¡╪»╪»
 *     (IOT_DEVICE ΓåÆ device_id╪î CLOUD_RESOURCE ΓåÆ resource_id╪î SYSTEM ΓåÆ ╪º┘ä╪º╪¬┘å┘è┘å NULL)
 *     ┘ê╪»┘ç ┘à╪¡┘à┘è ╪¿┘Ç CHECK constraint ╪º╪│┘à┘ç ck_security_event_source_link
 *   - `incident_event` ╪¼╪»┘ê┘ä ╪▒╪¿╪╖ M:N ╪¿┘è┘å incident ┘ê security_event
 *   - `risk_assessment` ┘à╪┤ unique ╪╣┘ä┘ë event_id (╪º┘ä┘Ç ERD ┘à┘ü┘è┘ç┘ê╪┤ UK)
 *     ┘ä╪ú┘å ╪º┘ä┘å╪╕╪º┘à ┘é╪» ┘è╪╣┘è╪» ╪º┘ä╪¬┘é┘è┘è┘à ╪¿┘à┘ê╪»┘è┘ä ╪ú╪¡╪»╪½
 *   - ┘à┘ü┘è╪┤ ╪¼╪»┘ê┘ä users ┘ü┘è ╪º┘ä┘å╪╖╪º┘é (assigned_to / performed_by / actor_id ┘å╪╡┘ê╪╡)
 *     ΓåÆ ╪»┘ç ┘é╪▒╪º╪▒ ┘à┘ê╪½┘æ┘é ┘ü┘è Data-Dictionary ╪¿╪╣┘å┘ê╪º┘å "no User FK in this scope"
 *
 *  ╪¬╪▒╪¬┘è╪¿ ╪º┘ä┘Ç insert ╪º┘ä╪Ñ╪¼╪¿╪º╪▒┘è:
 *  device ΓåÆ cloud_resource ΓåÆ security_event ΓåÆ risk_assessment
 *         ΓåÆ incident ΓåÆ incident_event ΓåÆ response_action ΓåÆ audit_log
 */

import { relations, sql } from "drizzle-orm";
import {
  pgTable,
  uuid,
  varchar,
  text,
  boolean,
  smallint,
  decimal,
  jsonb,
  timestamp,
  inet,
  macaddr,
  index,
  uniqueIndex,
  primaryKey,
  check,
  type AnyPgColumn,
} from "drizzle-orm/pg-core";

/* ================================================================
   1) ╪º┘ä┘à┘ü╪▒╪»╪º╪¬ ╪º┘ä┘à╪│┘è╪╖╪▒ ╪╣┘ä┘è┘ç╪º (Controlled Vocabularies)
   ┘å╪│╪«╪⌐ TypeScript ┘à╪╖╪º╪¿┘é╪⌐ ╪¡╪▒┘ü┘è╪º┘ï ┘ä┘ä┘Ç Data-Dictionary ΓÇö ╪¬┘Å╪│╪¬╪«╪»┘à
   ┘ü┘è ╪º┘ä┘Ç validators ┘ê╪¬┘Å╪╣┘è╪» ┘å┘ü╪│ ╪º┘ä┘é┘è┘à ┘ä┘ä┘Ç API.
   ================================================================ */

export const SEVERITY_VALUES = ["LOW", "MEDIUM", "HIGH", "CRITICAL"] as const;
export type Severity = (typeof SEVERITY_VALUES)[number];

/** ╪¡╪»┘ê╪» ╪º┘ä┘Ç risk_level ╪º┘ä╪▒╪│┘à┘è╪⌐ ┘à┘å ╪º┘ä┘Ç Physical Schema (┘ä┘è╪│╪¬ 0-29/30-59) */
export const RISK_BANDS: ReadonlyArray<{ level: Severity; min: number; max: number }> = [
  { level: "LOW", min: 0, max: 24 },
  { level: "MEDIUM", min: 25, max: 49 },
  { level: "HIGH", min: 50, max: 74 },
  { level: "CRITICAL", min: 75, max: 100 },
];

export const DEVICE_TYPE_VALUES = ["SENSOR", "CAMERA", "GATEWAY", "ACTUATOR", "SMART_LOCK", "OTHER"] as const;
export const DEVICE_STATUS_VALUES = ["ONLINE", "OFFLINE", "COMPROMISED", "MAINTENANCE", "DECOMMISSIONED"] as const;
export const ENVIRONMENT_VALUES = ["DEVELOPMENT", "TESTING", "STAGING", "PRODUCTION", "SIMULATION"] as const;
export const CLOUD_RESOURCE_TYPE_VALUES = ["EC2", "S3", "IAM", "LAMBDA", "RDS", "VPC", "CLOUDFRONT", "OTHER"] as const;
export const CLOUD_STATUS_VALUES = ["ACTIVE", "INACTIVE", "TERMINATED", "ERROR"] as const;
export const SOURCE_TYPE_VALUES = ["IOT_DEVICE", "CLOUD_RESOURCE", "SYSTEM"] as const;
export const EVENT_TYPE_VALUES = [
  "UNAUTHORIZED_ACCESS", "FAILED_LOGIN", "MALWARE_DETECTED", "ANOMALOUS_TRAFFIC", "PORT_SCAN",
  "PRIVILEGE_ESCALATION", "CONFIGURATION_CHANGE", "DATA_EXFILTRATION", "FIRMWARE_TAMPERING", "OTHER",
] as const;
export const INCIDENT_STATUS_VALUES = ["OPEN", "INVESTIGATING", "CONTAINED", "RESOLVED", "CLOSED", "FALSE_POSITIVE"] as const;
export const RESPONSE_STATUS_VALUES = ["PENDING", "IN_PROGRESS", "COMPLETED", "FAILED", "CANCELLED"] as const;
export const ACTION_TYPE_VALUES = [
  "ISOLATE_DEVICE", "BLOCK_IP", "TERMINATE_RESOURCE", "REVOKE_CREDENTIALS", "QUARANTINE_FILE",
  "NOTIFY_ADMIN", "RESTART_DEVICE", "PATCH_FIRMWARE", "OTHER",
] as const;
export const ACTOR_TYPE_VALUES = ["USER", "SYSTEM", "DEVICE", "SERVICE"] as const;
export const AUDIT_ENTITY_VALUES = [
  "DEVICE", "CLOUD_RESOURCE", "SECURITY_EVENT", "RISK_ASSESSMENT", "INCIDENT",
  "INCIDENT_EVENT", "RESPONSE_ACTION", "AUDIT_LOG", "OTHER",
] as const;

export type DeviceTypeValue = (typeof DEVICE_TYPE_VALUES)[number];
export type IncidentStatus = (typeof INCIDENT_STATUS_VALUES)[number];
export type ResponseStatus = (typeof RESPONSE_STATUS_VALUES)[number];
export type ActionTypeValue = (typeof ACTION_TYPE_VALUES)[number];

/* ================================================================
   Helper: SQL array ┘ä┘ä┘Ç CHECK constraints
   ================================================================ */
const inList = (values: readonly string[]) =>
  sql.raw(`(${values.map((v) => `'${v}'`).join(", ")})`);

/* ================================================================
   1) device
   ================================================================ */
export const device = pgTable(
  "device",
  {
    deviceId: uuid("device_id").primaryKey().defaultRandom(),
    deviceName: varchar("device_name", { length: 100 }).notNull(),
    deviceType: varchar("device_type", { length: 30 }).notNull(),
    manufacturer: varchar("manufacturer", { length: 100 }),
    model: varchar("model", { length: 100 }),
    ipAddress: inet("ip_address"),
    macAddress: macaddr("mac_address"),
    firmwareVersion: varchar("firmware_version", { length: 50 }),
    location: varchar("location", { length: 150 }),
    status: varchar("status", { length: 20 }).notNull().default("OFFLINE"),
    environment: varchar("environment", { length: 20 }).notNull().default("SIMULATION"),
    isSimulated: boolean("is_simulated").notNull().default(true),
    lastSeenAt: timestamp("last_seen_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_device_device_name").on(t.deviceName),
    uniqueIndex("uq_device_mac_address").on(t.macAddress),
    /* custom device types: the UI lets users register a new type, so the
       CHECK accepts any UPPER_SNAKE_CASE while the six official values
       keep working. drizzle/0002_custom_device_types.sql applies the
       same change to the live database. */
    check("ck_device_type", sql`${t.deviceType} ~ '^[A-Z][A-Z0-9_]{1,29}$'`),
    check("ck_device_status", sql`${t.status} IN ${inList(DEVICE_STATUS_VALUES)}`),
    check("ck_device_environment", sql`${t.environment} IN ${inList(ENVIRONMENT_VALUES)}`),
    index("idx_device_status").on(t.status),
    index("idx_device_environment").on(t.environment),
    index("idx_device_type").on(t.deviceType),
    index("idx_device_last_seen_at").on(t.lastSeenAt),
  ],
);

/* ================================================================
   2) cloud_resource
   ================================================================ */
export const cloudResource = pgTable(
  "cloud_resource",
  {
    resourceId: uuid("resource_id").primaryKey().defaultRandom(),
    resourceName: varchar("resource_name", { length: 150 }).notNull(),
    resourceType: varchar("resource_type", { length: 50 }).notNull(),
    provider: varchar("provider", { length: 20 }).notNull().default("AWS"),
    providerResourceId: varchar("provider_resource_id", { length: 255 }).notNull(),
    region: varchar("region", { length: 50 }).notNull(),
    environment: varchar("environment", { length: 20 }).notNull().default("SIMULATION"),
    status: varchar("status", { length: 20 }).notNull().default("ACTIVE"),
    tags: jsonb("tags").$type<Record<string, unknown>>().notNull().default({}),
    lastScannedAt: timestamp("last_scanned_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_cloud_resource_provider_id").on(t.providerResourceId),
    check("ck_cloud_resource_type", sql`${t.resourceType} IN ${inList(CLOUD_RESOURCE_TYPE_VALUES)}`),
    check("ck_cloud_resource_provider", sql`${t.provider} IN ('AWS')`),
    check("ck_cloud_resource_environment", sql`${t.environment} IN ${inList(ENVIRONMENT_VALUES)}`),
    check("ck_cloud_resource_status", sql`${t.status} IN ${inList(CLOUD_STATUS_VALUES)}`),
    check("ck_cloud_resource_tags_object", sql`jsonb_typeof(${t.tags}) = 'object'`),
    index("idx_cloud_resource_type").on(t.resourceType),
    index("idx_cloud_resource_region").on(t.region),
    index("idx_cloud_resource_status").on(t.status),
    index("idx_cloud_resource_environment").on(t.environment),
  ],
);

/* ================================================================
   3) security_event
   ================================================================ */
export const securityEvent = pgTable(
  "security_event",
  {
    eventId: uuid("event_id").primaryKey().defaultRandom(),
    sourceType: varchar("source_type", { length: 20 }).notNull(),
    deviceId: uuid("device_id").references(() => device.deviceId, {
      onDelete: "restrict",
      onUpdate: "cascade",
    }),
    resourceId: uuid("resource_id").references(() => cloudResource.resourceId, {
      onDelete: "restrict",
      onUpdate: "cascade",
    }),
    eventType: varchar("event_type", { length: 60 }).notNull(),
    severity: varchar("severity", { length: 10 }).notNull(),
    title: varchar("title", { length: 200 }).notNull(),
    description: text("description"),
    sourceIp: inet("source_ip"),
    destinationIp: inet("destination_ip"),
    rawPayload: jsonb("raw_payload").$type<Record<string, unknown>>(),
    detectedAt: timestamp("detected_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("ck_security_event_source_type", sql`${t.sourceType} IN ${inList(SOURCE_TYPE_VALUES)}`),
    check("ck_security_event_type", sql`${t.eventType} IN ${inList(EVENT_TYPE_VALUES)}`),
    check("ck_security_event_severity", sql`${t.severity} IN ${inList(SEVERITY_VALUES)}`),
    /* ╪º┘ä┘é╪º╪╣╪»╪⌐ ╪º┘ä┘à╪▒┘â╪▓┘è╪⌐: ╪º┘ä┘Ç source_type ╪¿┘è╪¡╪»╪» ╪ú┘å┘ç┘è FK ┘è┘à╪¬┘ä╪ª */
    check(
      "ck_security_event_source_link",
      sql`(
        (${t.sourceType} = 'IOT_DEVICE'     AND ${t.deviceId} IS NOT NULL AND ${t.resourceId} IS NULL) OR
        (${t.sourceType} = 'CLOUD_RESOURCE' AND ${t.resourceId} IS NOT NULL AND ${t.deviceId} IS NULL) OR
        (${t.sourceType} = 'SYSTEM'         AND ${t.deviceId} IS NULL AND ${t.resourceId} IS NULL)
      )`,
    ),
    index("idx_security_event_device_id").on(t.deviceId),
    index("idx_security_event_resource_id").on(t.resourceId),
    index("idx_security_event_severity").on(t.severity),
    index("idx_security_event_type").on(t.eventType),
    index("idx_security_event_source_type").on(t.sourceType),
    index("idx_security_event_detected_at").on(t.detectedAt),
  ],
);

/* ================================================================
   4) risk_assessment
   ================================================================ */
export const riskAssessment = pgTable(
  "risk_assessment",
  {
    assessmentId: uuid("assessment_id").primaryKey().defaultRandom(),
    eventId: uuid("event_id")
      .notNull()
      .references(() => securityEvent.eventId, { onDelete: "cascade", onUpdate: "cascade" }),
    riskScore: smallint("risk_score").notNull(),
    riskLevel: varchar("risk_level", { length: 10 }).notNull(),
    confidenceScore: decimal("confidence_score", { precision: 5, scale: 2 }),
    scoringModelVersion: varchar("scoring_model_version", { length: 20 }).notNull().default("v1.0"),
    explanation: text("explanation").notNull(),
    factors: jsonb("factors").$type<Record<string, unknown>>().notNull().default({}),
    assessedAt: timestamp("assessed_at", { withTimezone: true }).notNull().defaultNow(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("ck_risk_assessment_score", sql`${t.riskScore} BETWEEN 0 AND 100`),
    check(
      "ck_risk_assessment_confidence",
      sql`${t.confidenceScore} IS NULL OR ${t.confidenceScore} BETWEEN 0 AND 100`,
    ),
    check("ck_risk_assessment_level", sql`${t.riskLevel} IN ${inList(SEVERITY_VALUES)}`),
    /* ╪º┘ä┘Ç risk_level ┘ä╪º╪▓┘à ┘è╪╖╪º╪¿┘é ╪º┘ä┘Ç risk_score ΓÇö ┘å┘ü╪│ ╪º┘ä╪¡╪»┘ê╪» ╪º┘ä┘ä┘è ┘ü┘è ╪º┘ä┘Ç Physical Schema */
    check(
      "ck_risk_assessment_level_matches_score",
      sql`(
        (${t.riskScore} BETWEEN 0  AND 24  AND ${t.riskLevel} = 'LOW') OR
        (${t.riskScore} BETWEEN 25 AND 49  AND ${t.riskLevel} = 'MEDIUM') OR
        (${t.riskScore} BETWEEN 50 AND 74  AND ${t.riskLevel} = 'HIGH') OR
        (${t.riskScore} BETWEEN 75 AND 100 AND ${t.riskLevel} = 'CRITICAL')
      )`,
    ),
    check("ck_risk_assessment_factors_object", sql`jsonb_typeof(${t.factors}) = 'object'`),
    index("idx_risk_assessment_event_id").on(t.eventId),
    index("idx_risk_assessment_level").on(t.riskLevel),
    index("idx_risk_assessment_assessed_at").on(t.assessedAt),
  ],
);

/* ================================================================
   5) incident
   ================================================================ */
export const incident = pgTable(
  "incident",
  {
    incidentId: uuid("incident_id").primaryKey().defaultRandom(),
    title: varchar("title", { length: 200 }).notNull(),
    description: text("description"),
    severity: varchar("severity", { length: 10 }).notNull(),
    status: varchar("status", { length: 20 }).notNull().default("OPEN"),
    riskScore: smallint("risk_score").notNull().default(0),
    assignedTo: varchar("assigned_to", { length: 100 }),
    openedAt: timestamp("opened_at", { withTimezone: true }).notNull().defaultNow(),
    closedAt: timestamp("closed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("ck_incident_severity", sql`${t.severity} IN ${inList(SEVERITY_VALUES)}`),
    check("ck_incident_status", sql`${t.status} IN ${inList(INCIDENT_STATUS_VALUES)}`),
    check("ck_incident_risk_score", sql`${t.riskScore} BETWEEN 0 AND 100`),
    check("ck_incident_closed_at_valid", sql`${t.closedAt} IS NULL OR ${t.closedAt} >= ${t.openedAt}`),
    /* ╪¡╪º┘ä╪⌐ ┘à╪║┘ä┘é╪⌐ Γƒ║ closed_at ┘à┘ê╪¼┘ê╪» */
    check(
      "ck_incident_closure_consistency",
      sql`(
        (${t.status} IN ('RESOLVED','CLOSED','FALSE_POSITIVE') AND ${t.closedAt} IS NOT NULL) OR
        (${t.status} NOT IN ('RESOLVED','CLOSED','FALSE_POSITIVE') AND ${t.closedAt} IS NULL)
      )`,
    ),
    index("idx_incident_status").on(t.status),
    index("idx_incident_severity").on(t.severity),
    index("idx_incident_opened_at").on(t.openedAt),
    index("idx_incident_assigned_to").on(t.assignedTo),
  ],
);

/* ================================================================
   6) incident_event  (M:N ╪¿┘è┘å incident ┘ê security_event)
   ================================================================ */
export const incidentEvent = pgTable(
  "incident_event",
  {
    incidentId: uuid("incident_id")
      .notNull()
      .references(() => incident.incidentId, { onDelete: "cascade", onUpdate: "cascade" }),
    eventId: uuid("event_id")
      .notNull()
      .references(() => securityEvent.eventId, { onDelete: "cascade", onUpdate: "cascade" }),
    correlationReason: text("correlation_reason"),
    linkedBy: varchar("linked_by", { length: 100 }),
    linkedAt: timestamp("linked_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    primaryKey({ name: "pk_incident_event", columns: [t.incidentId, t.eventId] }),
    index("idx_incident_event_event_id").on(t.eventId),
  ],
);

/* ================================================================
   7) response_action
   ================================================================ */
export const responseAction = pgTable(
  "response_action",
  {
    actionId: uuid("action_id").primaryKey().defaultRandom(),
    incidentId: uuid("incident_id")
      .notNull()
      .references(() => incident.incidentId, { onDelete: "restrict", onUpdate: "cascade" }),
    actionType: varchar("action_type", { length: 50 }).notNull(),
    description: text("description").notNull(),
    status: varchar("status", { length: 20 }).notNull().default("PENDING"),
    isAutomated: boolean("is_automated").notNull().default(false),
    performedBy: varchar("performed_by", { length: 100 }),
    startedAt: timestamp("started_at", { withTimezone: true }),
    completedAt: timestamp("completed_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("ck_response_action_type", sql`${t.actionType} IN ${inList(ACTION_TYPE_VALUES)}`),
    check("ck_response_action_status", sql`${t.status} IN ${inList(RESPONSE_STATUS_VALUES)}`),
    check(
      "ck_response_action_times",
      sql`${t.completedAt} IS NULL OR ${t.startedAt} IS NULL OR ${t.completedAt} >= ${t.startedAt}`,
    ),
    index("idx_response_action_incident_id").on(t.incidentId),
    index("idx_response_action_status").on(t.status),
    index("idx_response_action_type").on(t.actionType),
  ],
);

/* ================================================================
   8) audit_log  (append-only)
   ================================================================ */
export const auditLog = pgTable(
  "audit_log",
  {
    auditId: uuid("audit_id").primaryKey().defaultRandom(),
    actorType: varchar("actor_type", { length: 20 }).notNull(),
    actorId: varchar("actor_id", { length: 100 }).notNull(),
    action: varchar("action", { length: 100 }).notNull(),
    /* polymorphic ΓÇö ┘à┘é╪╡┘ê╪» ╪¿╪»┘ê┘å FK ┘ä┘ä╪¡┘ü╪º╪╕ ╪╣┘ä┘ë ╪º┘ä╪¬╪º╪▒┘è╪« */
    entityType: varchar("entity_type", { length: 50 }),
    entityId: uuid("entity_id"),
    details: jsonb("details").$type<Record<string, unknown>>().notNull().default({}),
    ipAddress: inet("ip_address"),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    check("ck_audit_log_actor_type", sql`${t.actorType} IN ${inList(ACTOR_TYPE_VALUES)}`),
    check(
      "ck_audit_log_entity_type",
      sql`${t.entityType} IS NULL OR ${t.entityType} IN ${inList(AUDIT_ENTITY_VALUES)}`,
    ),
    check("ck_audit_log_details_object", sql`jsonb_typeof(${t.details}) = 'object'`),
    index("idx_audit_log_actor").on(t.actorType, t.actorId),
    index("idx_audit_log_entity").on(t.entityType, t.entityId),
    index("idx_audit_log_created_at").on(t.createdAt),
  ],
);

/* ================================================================
   Relations ΓÇö ┘ä┘ä╪º╪│╪¬╪╣┘ä╪º┘à╪º╪¬ ╪º┘ä┘à╪¬╪»╪º╪«┘ä╪⌐ db.query.*
   ================================================================ */
/* ================================================================
   9) app_user  --  application user accounts (M2 addition)
   ================================================================
   NOTE: the official ERD says "no User FK in this scope" -- the
   assigned_to / performed_by / actor_id columns are free text.

   Tables 9 and 10 live OUTSIDE the ERD scope because the frontend
   needs /users and /settings pages. No FK from the eight core
   tables points at them, so adding them breaks nothing.

   Migration: drizzle/0001_app_user_app_setting.sql
   ================================================================ */

export const ROLE_VALUES = ["ADMINISTRATOR", "SECURITY_ANALYST", "VIEWER"] as const;

export const appUser = pgTable(
  "app_user",
  {
    userId: uuid("user_id").primaryKey().defaultRandom(),
    name: varchar("name", { length: 100 }).notNull(),
    email: varchar("email", { length: 150 }).notNull(),
    passwordHash: varchar("password_hash", { length: 255 }),
    role: varchar("role", { length: 20 }).notNull().default("VIEWER"),
    active: boolean("active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_app_user_email").on(t.email),
    check("ck_app_user_role", sql`${t.role} IN ${inList(ROLE_VALUES)}`),
    index("idx_app_user_role").on(t.role),
    index("idx_app_user_active").on(t.active),
  ],
);

/* ================================================================
   10) app_session -- server-side authentication sessions
   ================================================================ */

export const appSession = pgTable(
  "app_session",
  {
    sessionId: uuid("session_id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => appUser.userId, { onDelete: "cascade" }),
    tokenHash: varchar("token_hash", { length: 64 }).notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_app_session_token_hash").on(t.tokenHash),
    index("idx_app_session_user_id").on(t.userId),
    index("idx_app_session_expires_at").on(t.expiresAt),
  ],
);

/* ================================================================
   Password reset tokens
   ================================================================ */

export const appPasswordReset = pgTable(
  "app_password_reset",
  {
    resetId: uuid("reset_id").primaryKey().defaultRandom(),
    userId: uuid("user_id").notNull().references(() => appUser.userId, { onDelete: "cascade" }),
    tokenHash: varchar("token_hash", { length: 64 }).notNull(),
    purpose: varchar("purpose", { length: 20 }).notNull().default("PASSWORD_RESET"),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
    usedAt: timestamp("used_at", { withTimezone: true }),
    createdAt: timestamp("created_at", { withTimezone: true }).notNull().defaultNow(),
  },
  (t) => [
    uniqueIndex("uq_app_password_reset_token_hash").on(t.tokenHash),
    check(
      "ck_app_password_reset_purpose",
      sql`${t.purpose} IN ('PASSWORD_RESET', 'INVITATION')`,
    ),
    index("idx_app_password_reset_user_id").on(t.userId),
    index("idx_app_password_reset_expires_at").on(t.expiresAt),
    index("idx_app_password_reset_created_at").on(t.createdAt),
  ],
);

/* ================================================================
   11) app_setting  --  system settings (single row, singleton)
   ================================================================ */

export const appSetting = pgTable(
  "app_setting",
  {
    settingKey: varchar("setting_key", { length: 40 }).primaryKey().default("default"),
    config: jsonb("config").notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).notNull().defaultNow(),
    updatedBy: varchar("updated_by", { length: 150 }),
  },
  (t) => [
    check("ck_app_setting_singleton", sql`${t.settingKey} = 'default'`),
  ],
);
export const deviceRelations = relations(device, ({ many }) => ({
  securityEvents: many(securityEvent),
}));

export const cloudResourceRelations = relations(cloudResource, ({ many }) => ({
  securityEvents: many(securityEvent),
}));

export const securityEventRelations = relations(securityEvent, ({ one, many }) => ({
  device: one(device, { fields: [securityEvent.deviceId], references: [device.deviceId] }),
  resource: one(cloudResource, {
    fields: [securityEvent.resourceId],
    references: [cloudResource.resourceId],
  }),
  riskAssessments: many(riskAssessment),
  incidentLinks: many(incidentEvent),
}));

export const riskAssessmentRelations = relations(riskAssessment, ({ one }) => ({
  event: one(securityEvent, {
    fields: [riskAssessment.eventId],
    references: [securityEvent.eventId],
  }),
}));

export const incidentRelations = relations(incident, ({ many }) => ({
  eventLinks: many(incidentEvent),
  responseActions: many(responseAction),
}));

export const incidentEventRelations = relations(incidentEvent, ({ one }) => ({
  incident: one(incident, {
    fields: [incidentEvent.incidentId],
    references: [incident.incidentId],
  }),
  event: one(securityEvent, {
    fields: [incidentEvent.eventId],
    references: [securityEvent.eventId],
  }),
}));

export const responseActionRelations = relations(responseAction, ({ one }) => ({
  incident: one(incident, {
    fields: [responseAction.incidentId],
    references: [incident.incidentId],
  }),
}));

/* ================================================================
   Inferred Types
   ================================================================ */
export type Device = typeof device.$inferSelect;
export type NewDevice = typeof device.$inferInsert;
export type CloudResource = typeof cloudResource.$inferSelect;
export type NewCloudResource = typeof cloudResource.$inferInsert;
export type SecurityEvent = typeof securityEvent.$inferSelect;
export type NewSecurityEvent = typeof securityEvent.$inferInsert;
export type RiskAssessment = typeof riskAssessment.$inferSelect;
export type NewRiskAssessment = typeof riskAssessment.$inferInsert;
export type Incident = typeof incident.$inferSelect;
export type NewIncident = typeof incident.$inferInsert;
export type IncidentEvent = typeof incidentEvent.$inferSelect;
export type NewIncidentEvent = typeof incidentEvent.$inferInsert;
export type ResponseAction = typeof responseAction.$inferSelect;
export type NewResponseAction = typeof responseAction.$inferInsert;
export type AuditLog = typeof auditLog.$inferSelect;
export type NewAuditLog = typeof auditLog.$inferInsert;

/* ┘ä┘ä┘Ç API layer */
export { type AnyPgColumn };

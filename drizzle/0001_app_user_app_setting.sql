-- ================================================================
--  0001 — app_user + app_setting
--  إضافة M2 للربط الكامل مع Frontend
-- ================================================================
--  ⚠️ مفيش أي FK من جداول الـ ERD الثمانية على الجدولين دول.
--     تشغيله لا يكسر أي قيد موجود ولا يغيّر عمود واحد.
--
--  التشغيل:
--     psql "$DATABASE_URL" -f drizzle/0001_app_user_app_setting.sql
--  أو:
--     npm run db:push      (drizzle-kit بيطبّق الفرق)
-- ================================================================

BEGIN;

/* ------------------------------------------------ 9) app_user */
CREATE TABLE IF NOT EXISTS "app_user" (
  "user_id"    uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  "name"       varchar(100) NOT NULL,
  "email"      varchar(150) NOT NULL,
  "role"       varchar(20)  NOT NULL DEFAULT 'VIEWER',
  "active"     boolean      NOT NULL DEFAULT true,
  "created_at" timestamptz  NOT NULL DEFAULT now(),
  "updated_at" timestamptz  NOT NULL DEFAULT now(),
  CONSTRAINT "ck_app_user_role"
    CHECK ("role" IN ('ADMINISTRATOR','SECURITY_ANALYST','VIEWER'))
);

CREATE UNIQUE INDEX IF NOT EXISTS "uq_app_user_email" ON "app_user" ("email");
CREATE INDEX IF NOT EXISTS        "idx_app_user_role"   ON "app_user" ("role");
CREATE INDEX IF NOT EXISTS        "idx_app_user_active" ON "app_user" ("active");

/* --------------------------------------------- 10) app_setting */
CREATE TABLE IF NOT EXISTS "app_setting" (
  "setting_key" varchar(40) PRIMARY KEY DEFAULT 'default',
  "config"      jsonb       NOT NULL,
  "updated_at"  timestamptz NOT NULL DEFAULT now(),
  "updated_by"  varchar(150),
  CONSTRAINT "ck_app_setting_singleton" CHECK ("setting_key" = 'default')
);

/* --------------------------------------- بذور الحسابات التجريبية */
INSERT INTO "app_user" ("name", "email", "role", "active") VALUES
  ('Administrator',    'admin@example.com',   'ADMINISTRATOR',   true),
  ('Security Analyst', 'analyst@example.com', 'SECURITY_ANALYST', true),
  ('Viewer',           'viewer@example.com',  'VIEWER',          true)
ON CONFLICT ("email") DO NOTHING;

/* ----------------------------------- بذور الإعدادات الافتراضية */
INSERT INTO "app_setting" ("setting_key", "config", "updated_by") VALUES (
  'default',
  '{
    "riskThresholds": {
      "LOW":      { "min": 0,  "max": 24  },
      "MEDIUM":   { "min": 25, "max": 49  },
      "HIGH":     { "min": 50, "max": 74  },
      "CRITICAL": { "min": 75, "max": 100 }
    },
    "correlationWindowMinutes": 30,
    "allowedTargets": ["ISOLATE_DEVICE", "BLOCK_IP", "DISABLE_ACCOUNT"],
    "responseMode": "APPROVAL_REQUIRED",
    "cooldownMinutes": 15,
    "retentionDays": 90,
    "awsIntegration": "SIMULATED"
  }'::jsonb,
  'system'
)
ON CONFLICT ("setting_key") DO NOTHING;

COMMIT;

-- ================================================================
--  التحقق:
--    SELECT count(*) FROM app_user;      -- المتوقع 3
--    SELECT * FROM app_setting;          -- المتوقع صف واحد
-- ================================================================

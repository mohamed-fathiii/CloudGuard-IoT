/* ================================================================
   constraint-check.sql - فحص سريع بعد الترحيل

   التشغيل:
     node -r dotenv/config scripts/run-sql.mjs scripts/constraint-check.sql
   ================================================================ */

/* 1) شكل القيد الحالي
      المتوقع: device_type ~ '^[A-Z][A-Z0-9_]{1,29}$'
      لو لسه = ANY (ARRAY[...]) يبقى 0002 ماشتغلش */
SELECT conname AS constraint_name, pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conname = 'ck_device_type';

/* 2) الجدولين الجديدين - المتوقع 3 مستخدمين */
SELECT 'app_user' AS table_name, count(*) AS rows FROM app_user
UNION ALL
SELECT 'app_setting', count(*) FROM app_setting;

/* 3) تأكيد الاتصال */
SELECT current_database() AS database_name, version() AS pg_version;
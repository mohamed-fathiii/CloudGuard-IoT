BEGIN;

ALTER TABLE app_password_reset
  ADD COLUMN purpose varchar(20) NOT NULL DEFAULT 'PASSWORD_RESET';

ALTER TABLE app_password_reset
  ADD CONSTRAINT ck_app_password_reset_purpose
  CHECK (purpose IN ('PASSWORD_RESET', 'INVITATION'));

COMMIT;

BEGIN;

CREATE TABLE app_password_reset (
  reset_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL
    REFERENCES app_user(user_id) ON DELETE CASCADE,
  token_hash varchar(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  used_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_app_password_reset_user_id
  ON app_password_reset(user_id);

CREATE INDEX idx_app_password_reset_expires_at
  ON app_password_reset(expires_at);

CREATE INDEX idx_app_password_reset_created_at
  ON app_password_reset(created_at);

COMMIT;

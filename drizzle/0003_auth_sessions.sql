BEGIN;

-- Password hashes are nullable for existing accounts.
ALTER TABLE app_user
ADD COLUMN password_hash varchar(255);

-- Server-side sessions; only token hashes are stored.
CREATE TABLE app_session (
  session_id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES app_user(user_id) ON DELETE CASCADE,
  token_hash varchar(64) NOT NULL UNIQUE,
  expires_at timestamptz NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX idx_app_session_user_id
ON app_session(user_id);

CREATE INDEX idx_app_session_expires_at
ON app_session(expires_at);

COMMIT;

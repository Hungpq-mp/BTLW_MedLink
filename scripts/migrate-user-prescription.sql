BEGIN;

CREATE TABLE IF NOT EXISTS core.user_prescription (
  auth_user_id text PRIMARY KEY
    REFERENCES core.app_user(auth_user_id) ON DELETE CASCADE,
  medicines jsonb NOT NULL DEFAULT '[]'::jsonb
    CHECK (jsonb_typeof(medicines) = 'array'),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

COMMIT;

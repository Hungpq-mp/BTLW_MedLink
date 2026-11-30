BEGIN;

ALTER TABLE core.app_user
  ALTER COLUMN phone_e164 DROP NOT NULL;

ALTER TABLE core.app_user
  ADD COLUMN IF NOT EXISTS auth_user_id text;

DROP INDEX IF EXISTS core.uq_app_user_auth_user;

CREATE UNIQUE INDEX uq_app_user_auth_user
  ON core.app_user (auth_user_id);

DO $$
BEGIN
  IF to_regclass('public."user"') IS NOT NULL
     AND NOT EXISTS (
       SELECT 1
       FROM pg_constraint
       WHERE conname = 'fk_app_user_auth_user'
         AND conrelid = 'core.app_user'::regclass
     ) THEN
    ALTER TABLE core.app_user
      ADD CONSTRAINT fk_app_user_auth_user
      FOREIGN KEY (auth_user_id) REFERENCES public."user"(id) ON DELETE CASCADE;
  END IF;
END
$$;

COMMIT;

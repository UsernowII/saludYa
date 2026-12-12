BEGIN;

ALTER TABLE users ADD COLUMN session_version INTEGER NOT NULL DEFAULT 0;
-- Previous links stored the raw token. Require a new link after this upgrade.
DELETE FROM password_reset_tokens;
CREATE INDEX password_reset_recent_idx ON password_reset_tokens (user_id, expires_at)
WHERE NOT used;

COMMIT;

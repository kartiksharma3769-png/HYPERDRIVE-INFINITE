-- Authenticated preference backup only. Never persist client-submitted wallet or scores.
CREATE TABLE IF NOT EXISTS cloud_saves (
  user_id TEXT PRIMARY KEY,
  revision BIGINT NOT NULL CHECK (revision > 0),
  preferences JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS cloud_save_idempotency (
  user_id TEXT NOT NULL,
  request_key TEXT NOT NULL,
  payload_hash TEXT NOT NULL,
  revision BIGINT NOT NULL,
  response JSONB NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (user_id, request_key)
);
CREATE INDEX IF NOT EXISTS cloud_save_idempotency_created
  ON cloud_save_idempotency (updated_at);

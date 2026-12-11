-- Only API-owned fixed grants; never accept balance changes from client save JSON.
CREATE TABLE IF NOT EXISTS wallet_balances (
  user_id TEXT PRIMARY KEY,
  balance BIGINT NOT NULL DEFAULT 0 CHECK (balance >= 0),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE TABLE IF NOT EXISTS wallet_ledger (
  id BIGSERIAL PRIMARY KEY,
  user_id TEXT NOT NULL,
  operation_key TEXT NOT NULL,
  delta BIGINT NOT NULL CHECK (delta > 0),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, operation_key)
);
CREATE INDEX IF NOT EXISTS wallet_ledger_user_created
  ON wallet_ledger(user_id, created_at DESC);

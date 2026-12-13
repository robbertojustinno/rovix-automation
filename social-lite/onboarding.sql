CREATE TABLE IF NOT EXISTS lite_pending_connections (
  token_hash TEXT PRIMARY KEY,
  encrypted_payload TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS lite_pending_connections_expiry ON lite_pending_connections(expires_at);

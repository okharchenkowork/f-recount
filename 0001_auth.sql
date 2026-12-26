CREATE TABLE IF NOT EXISTS grants (owner TEXT PRIMARY KEY, account_id TEXT NOT NULL, label TEXT NOT NULL, sealed TEXT NOT NULL, updated INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS flows (state_hash TEXT PRIMARY KEY, owner TEXT NOT NULL, mode TEXT NOT NULL, label TEXT NOT NULL, verifier TEXT NOT NULL, cookie_hash TEXT, status TEXT NOT NULL, account_id TEXT, account_label TEXT, sealed TEXT, expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS flows_owner ON flows(owner,status,expires);
CREATE TABLE IF NOT EXISTS sessions (sid_hash TEXT PRIMARY KEY, owner TEXT NOT NULL, expires INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS sessions_owner ON sessions(owner);
CREATE INDEX IF NOT EXISTS flows_expiry ON flows(expires);
CREATE INDEX IF NOT EXISTS session_expiry ON sessions(expires);

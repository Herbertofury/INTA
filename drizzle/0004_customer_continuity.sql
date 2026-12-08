CREATE TABLE inta_provider_subjects (
  issuer TEXT NOT NULL, subject TEXT NOT NULL, owner_id TEXT NOT NULL,
  PRIMARY KEY (issuer, subject)
);
--> statement-breakpoint
CREATE TABLE inta_login_sessions (
  token_hash TEXT PRIMARY KEY, owner_id TEXT NOT NULL, expires_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX inta_session_expiry ON inta_login_sessions(expires_at);
--> statement-breakpoint
CREATE INDEX inta_session_owner ON inta_login_sessions(owner_id);
--> statement-breakpoint
CREATE TABLE inta_save_versions (
  owner_id TEXT NOT NULL, feature TEXT NOT NULL, revision INTEGER NOT NULL,
  operation TEXT NOT NULL, saved_at TEXT NOT NULL, payload TEXT NOT NULL,
  PRIMARY KEY (owner_id, feature, revision),
  UNIQUE (owner_id, feature, operation)
);
--> statement-breakpoint
CREATE TABLE inta_private_chunks (
  owner_id TEXT NOT NULL, digest TEXT NOT NULL, bytes INTEGER NOT NULL,
  PRIMARY KEY(owner_id,digest)
);

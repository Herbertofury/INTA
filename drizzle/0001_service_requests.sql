-- Schema-only migration. Sites applies this before the Worker is published.
CREATE TABLE inta_service_requests (
  id TEXT PRIMARY KEY NOT NULL,
  owner_id TEXT NOT NULL,
  reference TEXT NOT NULL UNIQUE,
  status TEXT NOT NULL CHECK (status IN ('received', 'deleted')),
  payload_json TEXT NOT NULL CHECK (json_valid(payload_json)),
  request_hash TEXT NOT NULL,
  idempotency_key TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  UNIQUE (owner_id, idempotency_key)
);
--> statement-breakpoint
CREATE INDEX inta_requests_owner_status_created ON inta_service_requests (owner_id, status, created_at DESC);
--> statement-breakpoint
CREATE INDEX inta_requests_owner_created ON inta_service_requests (owner_id, created_at DESC);

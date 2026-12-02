-- Only a private, owner-scoped My space setup marker; no profile PII or public activity.
CREATE TABLE inta_customer_profiles (
  owner_id TEXT PRIMARY KEY NOT NULL,
  created_at TEXT NOT NULL
);

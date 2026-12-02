-- Only coarse, anonymous public signals. No reference to a request or profile.
CREATE TABLE inta_public_activity (
  bucket INTEGER NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('account','request','feedback','fixed','helped')),
  topic TEXT NOT NULL CHECK (topic IN ('general','printer','wifi','email','computer')),
  PRIMARY KEY (bucket, kind, topic)
) WITHOUT ROWID;
--> statement-breakpoint
CREATE TABLE inta_guide_activity_quota (
  bucket INTEGER NOT NULL,
  actor_key TEXT NOT NULL,
  PRIMARY KEY (bucket, actor_key)
) WITHOUT ROWID;

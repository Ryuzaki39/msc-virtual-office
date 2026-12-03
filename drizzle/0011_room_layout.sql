CREATE TABLE IF NOT EXISTS layout_admin_accounts (
  username TEXT PRIMARY KEY,
  salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK(role IN ('editor', 'publisher')),
  enabled INTEGER NOT NULL DEFAULT 1,
  revoked_at INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS room_layout_draft (
  room TEXT PRIMARY KEY,
  items TEXT NOT NULL,
  revision INTEGER NOT NULL,
  updated_by TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS room_layout_versions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  room TEXT NOT NULL,
  items TEXT NOT NULL,
  action TEXT NOT NULL CHECK(action IN ('publish', 'restore')),
  source_version INTEGER,
  actor TEXT NOT NULL,
  draft_actor TEXT,
  created_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS room_layout_versions_room ON room_layout_versions(room, id DESC);

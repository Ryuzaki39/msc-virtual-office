CREATE TABLE IF NOT EXISTS office_friend (
  requester TEXT NOT NULL,
  recipient TEXT NOT NULL,
  requester_name TEXT NOT NULL,
  recipient_name TEXT NOT NULL,
  requested_at INTEGER NOT NULL,
  accepted_at INTEGER,
  closeness INTEGER NOT NULL DEFAULT 0,
  last_day INTEGER NOT NULL DEFAULT -1,
  CHECK (requester <> recipient),
  PRIMARY KEY (requester, recipient)
);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS office_friend_pair_unique ON office_friend (
  min(requester, recipient), max(requester, recipient)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS office_friend_recipient ON office_friend (recipient);

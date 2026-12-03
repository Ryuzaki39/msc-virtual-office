CREATE TABLE basketball_score (
  player TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  baskets INTEGER NOT NULL DEFAULT 0,
  updated_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX basketball_rank ON basketball_score(baskets DESC, updated_at ASC, player);
--> statement-breakpoint
CREATE TABLE basketball_attempt (
  player TEXT PRIMARY KEY,
  shot_id TEXT NOT NULL,
  starts_at INTEGER NOT NULL,
  target REAL NOT NULL,
  made INTEGER
);

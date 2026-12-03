CREATE TABLE IF NOT EXISTS basketball_rhythm_attempt (
  player TEXT PRIMARY KEY,
  shot_id TEXT NOT NULL,
  starts_at INTEGER NOT NULL,
  target REAL NOT NULL,
  made INTEGER,
  prior_streak INTEGER NOT NULL DEFAULT 0
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS basketball_rhythm_score (
  player TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  best_streak INTEGER NOT NULL,
  streak_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS basketball_rhythm_rank ON basketball_rhythm_score(best_streak DESC, streak_at ASC, player);

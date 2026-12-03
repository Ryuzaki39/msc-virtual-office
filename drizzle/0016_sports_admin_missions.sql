ALTER TABLE swimming_result ADD COLUMN name TEXT;
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS pingpong_result (
  match_id TEXT NOT NULL, player TEXT NOT NULL, name TEXT NOT NULL,
  score INTEGER NOT NULL, won INTEGER NOT NULL, finished_at INTEGER NOT NULL,
  PRIMARY KEY(match_id, player)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS sport_board_reset (sport TEXT PRIMARY KEY, cut_at INTEGER NOT NULL);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS sport_board_override (
  sport TEXT NOT NULL, player TEXT NOT NULL, name TEXT NOT NULL,
  wins INTEGER NOT NULL, high INTEGER NOT NULL, PRIMARY KEY(sport, player)
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS monthly_quest_settings (
  month INTEGER PRIMARY KEY, unlocked INTEGER NOT NULL, questions TEXT, revision TEXT NOT NULL
);

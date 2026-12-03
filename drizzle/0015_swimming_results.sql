CREATE TABLE IF NOT EXISTS swimming_result (
  match_id TEXT NOT NULL,
  player TEXT NOT NULL,
  score INTEGER NOT NULL,
  won INTEGER NOT NULL,
  finished_at INTEGER NOT NULL,
  PRIMARY KEY (match_id, player)
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS swimming_result_player ON swimming_result(player);

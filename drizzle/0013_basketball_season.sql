CREATE TABLE IF NOT EXISTS basketball_score_before_rhythm AS SELECT * FROM basketball_score;
--> statement-breakpoint
DELETE FROM basketball_score;
--> statement-breakpoint
ALTER TABLE basketball_attempt ADD COLUMN ruleset INTEGER NOT NULL DEFAULT 1;

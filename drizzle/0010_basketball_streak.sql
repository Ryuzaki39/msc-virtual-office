ALTER TABLE basketball_attempt ADD COLUMN prior_streak INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE basketball_score ADD COLUMN best_streak INTEGER NOT NULL DEFAULT 0;
--> statement-breakpoint
ALTER TABLE basketball_score ADD COLUMN streak_at INTEGER;
--> statement-breakpoint
CREATE INDEX basketball_streak_rank ON basketball_score(best_streak DESC, streak_at ASC, player);

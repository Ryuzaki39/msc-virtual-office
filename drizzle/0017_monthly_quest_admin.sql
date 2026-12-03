ALTER TABLE monthly_quest_settings ADD COLUMN opens_at INTEGER;
--> statement-breakpoint
ALTER TABLE monthly_quest_settings ADD COLUMN closes_at INTEGER;
--> statement-breakpoint
CREATE TABLE monthly_quest_history (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  month INTEGER NOT NULL CHECK(month BETWEEN 0 AND 12),
  action TEXT NOT NULL,
  actor TEXT NOT NULL,
  changed_at INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX monthly_quest_history_resets ON monthly_quest_history(month,id) WHERE action = 'reset';
--> statement-breakpoint
INSERT INTO monthly_quest_history (month, action, actor, changed_at)
VALUES (0, 'reset', 'ระบบ · อัปเดตตามคำขอ', CAST(strftime('%s','now') AS INTEGER) * 1000);

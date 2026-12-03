CREATE TABLE office_presence (
  id TEXT PRIMARY KEY, name TEXT NOT NULL, room TEXT NOT NULL, x REAL NOT NULL, z REAL NOT NULL,
  rotation REAL NOT NULL, emote TEXT NOT NULL, seat INTEGER, seen INTEGER NOT NULL
);
--> statement-breakpoint
CREATE INDEX office_presence_seen ON office_presence(seen);
--> statement-breakpoint
CREATE TABLE office_chat (
  id INTEGER PRIMARY KEY AUTOINCREMENT, sender TEXT NOT NULL, request_id TEXT NOT NULL,
  name TEXT NOT NULL, body TEXT NOT NULL, recipient TEXT, sent_at INTEGER NOT NULL, channel TEXT NOT NULL,
  UNIQUE(sender, request_id)
);
--> statement-breakpoint
CREATE INDEX office_chat_channel ON office_chat(channel, id);
--> statement-breakpoint
CREATE INDEX office_chat_time ON office_chat(sent_at);
--> statement-breakpoint
CREATE INDEX office_chat_recipient ON office_chat(recipient, id);
--> statement-breakpoint
CREATE TABLE assessment_attempt (
  id TEXT PRIMARY KEY, player TEXT NOT NULL, nickname TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
  quest_id TEXT NOT NULL, started_at INTEGER NOT NULL, submitted_at INTEGER, score INTEGER
);
--> statement-breakpoint
CREATE INDEX assessment_recency ON assessment_attempt(started_at DESC, id DESC);
--> statement-breakpoint
CREATE INDEX assessment_player_recent ON assessment_attempt(player, started_at);

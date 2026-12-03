CREATE TABLE shrine_wish (
  sender TEXT NOT NULL,
  request_id TEXT NOT NULL,
  message TEXT NOT NULL,
  created_at INTEGER NOT NULL,
  PRIMARY KEY (sender, request_id)
);

CREATE TABLE IF NOT EXISTS office_monthly_notice (
  month INTEGER PRIMARY KEY CHECK (month BETWEEN 1 AND 12),
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  published_at INTEGER NOT NULL,
  revision TEXT NOT NULL
);

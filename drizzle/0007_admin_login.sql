CREATE TABLE admin_login_limit (
  client TEXT NOT NULL,
  bucket INTEGER NOT NULL,
  attempts INTEGER NOT NULL,
  PRIMARY KEY (client, bucket)
);

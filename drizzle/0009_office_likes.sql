CREATE TABLE office_like (
  owner TEXT NOT NULL,
  visitor TEXT NOT NULL,
  PRIMARY KEY (owner, visitor),
  CHECK (owner <> visitor)
);

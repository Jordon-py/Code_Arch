CREATE TABLE IF NOT EXISTS snippet (
  id SERIAL PRIMARY KEY,
  owner_digest VARCHAR(64) NOT NULL,
  title VARCHAR NOT NULL,
  language VARCHAR NOT NULL,
  code VARCHAR NOT NULL,
  description VARCHAR,
  tags VARCHAR,
  created_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS snippet_owner_id ON snippet (owner_digest, id DESC);

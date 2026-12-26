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

-- History starts only when requested. A snippet and its versions share one lifecycle.
CREATE TABLE IF NOT EXISTS snippet_revision (
  id SERIAL PRIMARY KEY,
  snippet_id INTEGER NOT NULL REFERENCES snippet(id) ON DELETE CASCADE,
  saved_at TIMESTAMPTZ NOT NULL,
  kind VARCHAR(12) NOT NULL,
  lines INTEGER NOT NULL,
  title VARCHAR NOT NULL,
  language VARCHAR NOT NULL,
  code VARCHAR NOT NULL,
  description VARCHAR,
  tags VARCHAR
);
CREATE INDEX IF NOT EXISTS snippet_revision_recent ON snippet_revision (snippet_id, id DESC);

-- Stillpage shares stillnote-db with Stillnote. The account tables below already exist in
-- production (created by Stillnote's 0001 migration), so these statements are no-ops there.
-- They exist so a fresh local database works with Stillpage alone. Keep them identical to Stillnote's.
CREATE TABLE IF NOT EXISTS accounts (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL,
  username_key TEXT NOT NULL UNIQUE,
  password_salt TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;

CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS sessions_expiration ON sessions (expires_at);

CREATE TABLE IF NOT EXISTS auth_limits (
  key TEXT PRIMARY KEY,
  resets_at INTEGER NOT NULL,
  attempts INTEGER NOT NULL
) STRICT;
CREATE INDEX IF NOT EXISTS auth_limits_expiration ON auth_limits (resets_at);

-- Every page, database and database row is one record. A database row is a page whose
-- parent is a database; its property values live in props.
CREATE TABLE stillpage_pages (
  id TEXT NOT NULL,
  user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  parent_id TEXT,
  kind TEXT NOT NULL CHECK (kind IN ('page', 'database')),
  title TEXT NOT NULL DEFAULT '',
  icon TEXT NOT NULL DEFAULT '',
  cover TEXT NOT NULL DEFAULT '',
  content TEXT NOT NULL DEFAULT '{"type":"doc","content":[]}' CHECK (json_valid(content)),
  plain TEXT NOT NULL DEFAULT '',
  links TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(links)),
  props TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(props)),
  schema TEXT NOT NULL DEFAULT '{}' CHECK (json_valid(schema)),
  favorite INTEGER NOT NULL DEFAULT 0 CHECK (favorite IN (0, 1)),
  position REAL NOT NULL DEFAULT 0,
  public_id TEXT UNIQUE,
  version INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER,
  PRIMARY KEY (user_id, id)
) STRICT;
CREATE INDEX stillpage_pages_parent ON stillpage_pages (user_id, parent_id);

CREATE TABLE stillpage_images (
  key TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES accounts(id) ON DELETE CASCADE,
  content_type TEXT NOT NULL,
  size INTEGER NOT NULL,
  created_at INTEGER NOT NULL
) STRICT;
CREATE INDEX stillpage_images_user ON stillpage_images (user_id, created_at);

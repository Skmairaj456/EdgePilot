-- Workspaces, profile fields, readable incident numbers, and incidents that outlive their
-- conversation. Only adds to or relaxes 0001. Existing rows are kept.

-- Each workspace has one owner. Sharing would add a members table and leave this one as it is.
CREATE TABLE workspaces (
  id          TEXT PRIMARY KEY,
  owner_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name        TEXT NOT NULL CHECK (length(name) BETWEEN 1 AND 60),
  created_at  INTEGER NOT NULL,
  UNIQUE (owner_id, name)
) STRICT;

ALTER TABLE users ADD COLUMN job_title TEXT;
ALTER TABLE users ADD COLUMN notifications_read_at INTEGER NOT NULL DEFAULT 0;
-- Source of incidents.number. A counter, so that a deleted incident's number is never reused.
ALTER TABLE users ADD COLUMN last_incident_number INTEGER NOT NULL DEFAULT 1000;

ALTER TABLE user_preferences ADD COLUMN use_past_incidents INTEGER NOT NULL DEFAULT 1
  CHECK (use_past_incidents IN (0,1));

-- SQLite cannot add a required column without a default. The application always sets
-- workspace_id and number.
ALTER TABLE conversations ADD COLUMN workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE;
CREATE INDEX idx_conversations_workspace ON conversations(workspace_id, updated_at DESC);

ALTER TABLE incidents ADD COLUMN workspace_id TEXT REFERENCES workspaces(id) ON DELETE CASCADE;
CREATE INDEX idx_incidents_workspace ON incidents(workspace_id, created_at DESC);
ALTER TABLE incidents ADD COLUMN number INTEGER;
CREATE UNIQUE INDEX uq_incidents_number ON incidents(user_id, number);

-- Deleting a conversation used to delete its incident. Now it only clears the link. SQLite cannot
-- edit a foreign key, and dropping the table would delete its investigations and evidence, so the
-- column is replaced.
DROP INDEX idx_incidents_conversation;
ALTER TABLE incidents ADD COLUMN source_conversation_id TEXT REFERENCES conversations(id) ON DELETE SET NULL;
UPDATE incidents SET source_conversation_id = conversation_id;
ALTER TABLE incidents DROP COLUMN conversation_id;
ALTER TABLE incidents RENAME COLUMN source_conversation_id TO conversation_id;
CREATE INDEX idx_incidents_conversation ON incidents(conversation_id);

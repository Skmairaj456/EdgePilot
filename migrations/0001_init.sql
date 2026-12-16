-- IDs are UUID text. Timestamps are Unix milliseconds.

CREATE TABLE users (
  id            TEXT PRIMARY KEY,
  email         TEXT NOT NULL UNIQUE,
  display_name  TEXT,
  created_at    INTEGER NOT NULL,
  last_seen_at  INTEGER NOT NULL
) STRICT;

CREATE TABLE user_preferences (
  user_id             TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  response_detail     TEXT NOT NULL DEFAULT 'standard'
                      CHECK (response_detail IN ('brief','standard','detailed')),
  timezone            TEXT NOT NULL DEFAULT 'UTC',
  tech_stack          TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(tech_stack)),
  custom_context      TEXT NOT NULL DEFAULT '' CHECK (length(custom_context) <= 2000),
  ask_clarifications  INTEGER NOT NULL DEFAULT 1 CHECK (ask_clarifications IN (0,1)),
  updated_at          INTEGER NOT NULL
) STRICT;

CREATE TABLE conversations (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  title       TEXT NOT NULL,
  created_at  INTEGER NOT NULL,
  updated_at  INTEGER NOT NULL
) STRICT;
CREATE INDEX idx_conversations_user ON conversations(user_id, updated_at DESC);

CREATE TABLE incidents (
  id               TEXT PRIMARY KEY,
  user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  conversation_id  TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  title            TEXT NOT NULL,
  description      TEXT NOT NULL,
  status           TEXT NOT NULL DEFAULT 'open'
                   CHECK (status IN ('open','investigating','mitigated','resolved')),
  severity         TEXT CHECK (severity IN ('sev1','sev2','sev3','sev4')),
  category         TEXT,
  affected_services TEXT NOT NULL DEFAULT '[]' CHECK (json_valid(affected_services)),
  resolution_note  TEXT,
  created_at       INTEGER NOT NULL,
  updated_at       INTEGER NOT NULL,
  resolved_at      INTEGER
) STRICT;
CREATE INDEX idx_incidents_user_status ON incidents(user_id, status, created_at DESC);
CREATE INDEX idx_incidents_conversation ON incidents(conversation_id);

CREATE TABLE messages (
  id                 TEXT PRIMARY KEY,
  conversation_id    TEXT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  incident_id        TEXT REFERENCES incidents(id) ON DELETE SET NULL,
  seq                INTEGER NOT NULL,
  client_message_id  TEXT,
  role               TEXT NOT NULL CHECK (role IN ('user','assistant','system')),
  kind               TEXT NOT NULL DEFAULT 'text'
                     CHECK (kind IN ('text','investigation','clarification','error')),
  content            TEXT NOT NULL,
  payload            TEXT CHECK (payload IS NULL OR json_valid(payload)),
  created_at         INTEGER NOT NULL,
  UNIQUE (conversation_id, seq),
  UNIQUE (conversation_id, client_message_id)
) STRICT;

CREATE TABLE evidence_items (
  id           TEXT PRIMARY KEY,
  incident_id  TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  label        TEXT NOT NULL,
  source       TEXT NOT NULL
               CHECK (source IN ('user_report','log_excerpt','clarification','past_incident','preference')),
  source_ref   TEXT,
  content      TEXT NOT NULL,
  created_at   INTEGER NOT NULL,
  UNIQUE (incident_id, label)
) STRICT;

CREATE TABLE investigations (
  id            TEXT PRIMARY KEY,
  incident_id   TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  run_number    INTEGER NOT NULL,
  status        TEXT NOT NULL DEFAULT 'queued'
                CHECK (status IN ('queued','running','waiting_for_input','completed','failed','cancelled')),
  current_step  TEXT,
  pending_question TEXT,
  error_code    TEXT,
  error_message TEXT,
  created_at    INTEGER NOT NULL,
  started_at    INTEGER,
  finished_at   INTEGER,
  UNIQUE (incident_id, run_number)
) STRICT;
-- At most one active investigation per incident, enforced by the database.
CREATE UNIQUE INDEX uq_investigations_active ON investigations(incident_id)
  WHERE status IN ('queued','running','waiting_for_input');

CREATE TABLE investigation_steps (
  investigation_id  TEXT NOT NULL REFERENCES investigations(id) ON DELETE CASCADE,
  step_key          TEXT NOT NULL CHECK (step_key IN
                    ('classification','context','root_cause','resolution','report')),
  status            TEXT NOT NULL CHECK (status IN ('running','completed','failed')),
  attempt           INTEGER NOT NULL DEFAULT 1,
  summary           TEXT,
  output            TEXT CHECK (output IS NULL OR json_valid(output)),
  error_code        TEXT,
  started_at        INTEGER NOT NULL,
  finished_at       INTEGER,
  PRIMARY KEY (investigation_id, step_key)
) STRICT;

CREATE TABLE reports (
  id                TEXT PRIMARY KEY,
  investigation_id  TEXT NOT NULL UNIQUE REFERENCES investigations(id) ON DELETE CASCADE,
  incident_id       TEXT NOT NULL REFERENCES incidents(id) ON DELETE CASCADE,
  summary           TEXT NOT NULL,
  body              TEXT NOT NULL CHECK (json_valid(body)),
  schema_version    INTEGER NOT NULL DEFAULT 1,
  created_at        INTEGER NOT NULL
) STRICT;
CREATE INDEX idx_reports_incident ON reports(incident_id, created_at DESC);

-- Usage and reliability metadata only. Prompts and outputs are never stored here.
CREATE TABLE ai_calls (
  id                 TEXT PRIMARY KEY,
  user_id            TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  investigation_id   TEXT REFERENCES investigations(id) ON DELETE SET NULL,
  task               TEXT NOT NULL,
  model              TEXT NOT NULL,
  prompt_version     TEXT NOT NULL,
  outcome            TEXT NOT NULL CHECK (outcome IN ('ok','repaired','failed')),
  error_code         TEXT,
  prompt_tokens      INTEGER,
  completion_tokens  INTEGER,
  latency_ms         INTEGER NOT NULL,
  created_at         INTEGER NOT NULL
) STRICT;
CREATE INDEX idx_ai_calls_user ON ai_calls(user_id, created_at DESC);

CREATE VIRTUAL TABLE incident_search USING fts5(
  incident_id UNINDEXED,
  user_id     UNINDEXED,
  title, description, root_cause, resolution
);

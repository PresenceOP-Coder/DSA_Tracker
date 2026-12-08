CREATE TABLE IF NOT EXISTS problems (
  id BIGSERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'local',
  platform TEXT,
  title TEXT NOT NULL,
  url TEXT,
  difficulty TEXT,
  created_at TIMESTAMPTZ NOT NULL,
  UNIQUE (user_id, url)
);

CREATE TABLE IF NOT EXISTS attempts (
  id BIGSERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'local',
  problem_id BIGINT NOT NULL REFERENCES problems(id),
  started_at TIMESTAMPTZ NOT NULL,
  duration_sec INTEGER,
  outcome TEXT NOT NULL CHECK (outcome IN ('solo','hint','saw_solution','gave_up')),
  first_instinct TEXT,
  stuck_reason TEXT,
  click TEXT NOT NULL,
  mistake_type TEXT,
  confidence INTEGER CHECK (confidence BETWEEN 1 AND 5),
  failed_code TEXT,
  final_code TEXT,
  notes TEXT,
  hint_level INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS stuck_events (
  id BIGSERIAL PRIMARY KEY,
  attempt_id BIGINT NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  at_sec INTEGER NOT NULL,
  note TEXT
);

CREATE TABLE IF NOT EXISTS patterns (
  id BIGSERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'local',
  name TEXT NOT NULL,
  UNIQUE (user_id, name)
);

CREATE TABLE IF NOT EXISTS attempt_patterns (
  attempt_id BIGINT REFERENCES attempts(id) ON DELETE CASCADE,
  pattern_id BIGINT REFERENCES patterns(id) ON DELETE CASCADE,
  PRIMARY KEY (attempt_id, pattern_id)
);

CREATE TABLE IF NOT EXISTS reviews (
  id BIGSERIAL PRIMARY KEY,
  attempt_id BIGINT NOT NULL REFERENCES attempts(id) ON DELETE CASCADE,
  due_at TIMESTAMPTZ NOT NULL,
  interval_days DOUBLE PRECISION NOT NULL DEFAULT 0,
  ease DOUBLE PRECISION NOT NULL DEFAULT 2.5,
  repetitions INTEGER NOT NULL DEFAULT 0,
  last_result TEXT,
  last_reviewed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS ai_analyses (
  id BIGSERIAL PRIMARY KEY,
  user_id TEXT NOT NULL DEFAULT 'local',
  attempt_id BIGINT REFERENCES attempts(id) ON DELETE CASCADE,
  kind TEXT NOT NULL,
  result_json TEXT NOT NULL,
  model TEXT,
  user_verdict TEXT,
  created_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE IF NOT EXISTS embeddings (
  attempt_id BIGINT PRIMARY KEY REFERENCES attempts(id) ON DELETE CASCADE,
  vector BYTEA NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_usage_daily (
  user_id TEXT NOT NULL,
  day TEXT NOT NULL,
  kind TEXT NOT NULL,
  count INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (user_id, day, kind)
);

CREATE TABLE IF NOT EXISTS user_ai_settings (
  user_id TEXT PRIMARY KEY,
  provider TEXT NOT NULL,
  api_key_enc BYTEA NOT NULL,
  masked_key TEXT NOT NULL,
  model TEXT,
  updated_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_problems_user_id ON problems(user_id);
CREATE INDEX IF NOT EXISTS idx_attempts_problem_id ON attempts(problem_id);
CREATE INDEX IF NOT EXISTS idx_attempts_user_started ON attempts(user_id, started_at DESC);
CREATE INDEX IF NOT EXISTS idx_attempts_outcome ON attempts(outcome);
CREATE INDEX IF NOT EXISTS idx_attempts_mistake_type ON attempts(mistake_type);
CREATE INDEX IF NOT EXISTS idx_patterns_user_id ON patterns(user_id);
CREATE INDEX IF NOT EXISTS idx_stuck_events_attempt_id ON stuck_events(attempt_id);
CREATE INDEX IF NOT EXISTS idx_reviews_due_at ON reviews(due_at);
CREATE INDEX IF NOT EXISTS idx_ai_analyses_user_kind ON ai_analyses(user_id, kind, created_at DESC);

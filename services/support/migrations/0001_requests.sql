CREATE TABLE requests (
  number INTEGER PRIMARY KEY AUTOINCREMENT,
  -- Made by the page, so that sending twice saves once.
  client_id TEXT NOT NULL UNIQUE,
  reference TEXT NOT NULL DEFAULT '',
  app TEXT NOT NULL,
  type TEXT NOT NULL,
  name TEXT NOT NULL,
  email TEXT,
  message TEXT NOT NULL,
  device TEXT,
  created_at INTEGER NOT NULL,
  -- Filing in GitHub: the issue once it exists, and who is trying now.
  issue_number INTEGER,
  attempts INTEGER NOT NULL DEFAULT 0,
  claimed_at INTEGER,
  -- Set after 12 months, when everything the person wrote is removed.
  erased_at INTEGER
);
CREATE INDEX requests_by_app ON requests (app, created_at);
CREATE INDEX requests_unfiled ON requests (created_at) WHERE issue_number IS NULL;
CREATE INDEX requests_by_age ON requests (created_at);
-- Inbox issues raised in an app's own repository, so that each is raised once.
CREATE TABLE published (
  inbox_issue INTEGER PRIMARY KEY,
  repo TEXT NOT NULL,
  issue_number INTEGER,
  claimed_at INTEGER NOT NULL
);
-- References start at 1001.
INSERT INTO sqlite_sequence (name, seq) VALUES ('requests', 1000);

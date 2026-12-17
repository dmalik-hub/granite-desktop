// Migration 001: the core Granite data model.
// Every id is a TEXT UUID (crypto.randomUUID) so records can be merged or
// synced later without id clashes. Times are ISO-8601 UTC strings.

export default {
  version: 1,
  name: 'initial_schema',
  sql: `
-- ------------------------------------------------------------------
-- Access control
-- ------------------------------------------------------------------
CREATE TABLE roles (
  id          TEXT PRIMARY KEY,
  key         TEXT NOT NULL UNIQUE,          -- e.g. 'owner', 'admin'
  name        TEXT NOT NULL,
  description TEXT,
  is_system   INTEGER NOT NULL DEFAULT 0 CHECK (is_system IN (0, 1)),
  rank        INTEGER NOT NULL DEFAULT 0,    -- higher = more senior
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

CREATE TABLE permissions (
  key         TEXT PRIMARY KEY,              -- e.g. 'tasks.create'
  area        TEXT NOT NULL,                 -- grouping for the UI
  description TEXT NOT NULL
);

CREATE TABLE role_permissions (
  role_id        TEXT NOT NULL REFERENCES roles(id) ON DELETE CASCADE,
  permission_key TEXT NOT NULL REFERENCES permissions(key) ON DELETE CASCADE,
  PRIMARY KEY (role_id, permission_key)
);

-- ------------------------------------------------------------------
-- Users and profiles
-- ------------------------------------------------------------------
CREATE TABLE users (
  id                   TEXT PRIMARY KEY,
  username             TEXT NOT NULL UNIQUE COLLATE NOCASE,
  email                TEXT UNIQUE COLLATE NOCASE,
  password_hash        TEXT NOT NULL,        -- scrypt hash, never plain text
  role_id              TEXT NOT NULL REFERENCES roles(id),
  status               TEXT NOT NULL DEFAULT 'active'
                         CHECK (status IN ('active', 'disabled')),
  must_change_password INTEGER NOT NULL DEFAULT 0 CHECK (must_change_password IN (0, 1)),
  failed_login_count   INTEGER NOT NULL DEFAULT 0,
  last_login_at        TEXT,
  created_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at           TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_users_role ON users(role_id);

-- Personal profile: one per user.
CREATE TABLE user_profiles (
  user_id      TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  first_name   TEXT,
  last_name    TEXT,
  display_name TEXT NOT NULL,
  job_title    TEXT,
  phone        TEXT,
  avatar_path  TEXT,                         -- file in the app data folder
  timezone     TEXT,
  locale       TEXT DEFAULT 'en-US',
  theme        TEXT NOT NULL DEFAULT 'white'
                 CHECK (theme IN ('white', 'g10', 'g90', 'g100')),
  bio          TEXT,
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- Account holder profile: the business that owns this Granite install.
-- Exactly one row (id is fixed to 1).
CREATE TABLE account (
  id                     INTEGER PRIMARY KEY CHECK (id = 1),
  business_name          TEXT NOT NULL,
  account_holder_user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  legal_name             TEXT,
  email                  TEXT,
  phone                  TEXT,
  website                TEXT,
  address_line1          TEXT,
  address_line2          TEXT,
  city                   TEXT,
  region                 TEXT,
  postal_code            TEXT,
  country                TEXT,
  tax_id                 TEXT,
  currency               TEXT NOT NULL DEFAULT 'USD',
  logo_path              TEXT,
  created_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at             TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- ------------------------------------------------------------------
-- Clients
-- ------------------------------------------------------------------
CREATE TABLE clients (
  id           TEXT PRIMARY KEY,
  name         TEXT NOT NULL,
  contact_name TEXT,
  email        TEXT,
  phone        TEXT,
  website      TEXT,
  industry     TEXT,
  notes        TEXT,
  status       TEXT NOT NULL DEFAULT 'active'
                 CHECK (status IN ('lead', 'active', 'paused', 'former')),
  created_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
  archived_at  TEXT,
  created_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at   TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);

-- ------------------------------------------------------------------
-- Work hierarchy: Space > Project > Task (> Subtask)
-- ------------------------------------------------------------------
CREATE TABLE spaces (
  id          TEXT PRIMARY KEY,
  name        TEXT NOT NULL,
  description TEXT,
  kind        TEXT NOT NULL DEFAULT 'internal' CHECK (kind IN ('internal', 'client')),
  client_id   TEXT REFERENCES clients(id) ON DELETE SET NULL,
  color       TEXT,
  icon        TEXT,
  is_private  INTEGER NOT NULL DEFAULT 0 CHECK (is_private IN (0, 1)),
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  archived_at TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_spaces_client ON spaces(client_id);

-- Who can see a private space, and how much they can do in it.
CREATE TABLE space_members (
  space_id     TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  access_level TEXT NOT NULL DEFAULT 'edit'
                 CHECK (access_level IN ('view', 'comment', 'edit', 'full')),
  added_at     TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (space_id, user_id)
);
CREATE INDEX idx_space_members_user ON space_members(user_id);

-- Task statuses are customisable per space (like ClickUp).
-- category drives behaviour: 'done'/'closed' mark a task complete.
CREATE TABLE statuses (
  id         TEXT PRIMARY KEY,
  space_id   TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  color      TEXT NOT NULL DEFAULT '#8d8d8d',
  category   TEXT NOT NULL CHECK (category IN ('todo', 'in_progress', 'done', 'closed')),
  sort_order INTEGER NOT NULL DEFAULT 0,
  UNIQUE (space_id, name)
);

CREATE TABLE projects (
  id          TEXT PRIMARY KEY,
  space_id    TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  client_id   TEXT REFERENCES clients(id) ON DELETE SET NULL,
  name        TEXT NOT NULL,
  description TEXT,
  status      TEXT NOT NULL DEFAULT 'active'
                CHECK (status IN ('planned', 'active', 'on_hold', 'completed', 'cancelled')),
  color       TEXT,
  owner_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  start_date  TEXT,                          -- YYYY-MM-DD
  due_date    TEXT,                          -- YYYY-MM-DD
  sort_order  INTEGER NOT NULL DEFAULT 0,
  created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  archived_at TEXT,
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_projects_space ON projects(space_id);
CREATE INDEX idx_projects_client ON projects(client_id);

CREATE TABLE tasks (
  id                    TEXT PRIMARY KEY,
  project_id            TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  parent_task_id        TEXT REFERENCES tasks(id) ON DELETE CASCADE,  -- subtasks
  status_id             TEXT NOT NULL REFERENCES statuses(id),
  title                 TEXT NOT NULL,
  description           TEXT,
  priority              INTEGER CHECK (priority IN (1, 2, 3, 4)),     -- 1 urgent .. 4 low, NULL none
  start_date            TEXT,
  due_date              TEXT,
  time_estimate_minutes INTEGER CHECK (time_estimate_minutes >= 0),
  sort_order            REAL NOT NULL DEFAULT 0,  -- REAL so drag-and-drop can insert between rows
  created_by            TEXT REFERENCES users(id) ON DELETE SET NULL,
  completed_at          TEXT,
  archived_at           TEXT,
  created_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  updated_at            TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_tasks_project ON tasks(project_id, sort_order);
CREATE INDEX idx_tasks_parent ON tasks(parent_task_id);
CREATE INDEX idx_tasks_status ON tasks(status_id);
CREATE INDEX idx_tasks_due ON tasks(due_date);

CREATE TABLE task_assignees (
  task_id     TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  assigned_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')),
  PRIMARY KEY (task_id, user_id)
);
CREATE INDEX idx_task_assignees_user ON task_assignees(user_id);

CREATE TABLE tags (
  id       TEXT PRIMARY KEY,
  space_id TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  name     TEXT NOT NULL,
  color    TEXT,
  UNIQUE (space_id, name)
);

CREATE TABLE task_tags (
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  tag_id  TEXT NOT NULL REFERENCES tags(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, tag_id)
);

CREATE TABLE task_comments (
  id         TEXT PRIMARY KEY,
  task_id    TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  body       TEXT NOT NULL,
  edited_at  TEXT,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_task_comments_task ON task_comments(task_id, created_at);

-- ------------------------------------------------------------------
-- Audit trail: who did what, when.
-- ------------------------------------------------------------------
CREATE TABLE activity_log (
  id          INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id     TEXT REFERENCES users(id) ON DELETE SET NULL,
  entity_type TEXT NOT NULL,                 -- 'task', 'project', 'user', ...
  entity_id   TEXT NOT NULL,
  action      TEXT NOT NULL,                 -- 'created', 'updated', 'status_changed', ...
  details     TEXT,                          -- JSON
  created_at  TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
);
CREATE INDEX idx_activity_entity ON activity_log(entity_type, entity_id);

-- Simple key/value store for app settings.
CREATE TABLE app_settings (
  key   TEXT PRIMARY KEY,
  value TEXT
);
`
};

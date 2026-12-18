// Migration 004: tables for the step 3 features added to the plan on
// 2026-12-18 (views, custom fields, task details, dependencies, time
// tracking, recurring tasks and templates, docs, goals, dashboards,
// automations, search, notifications and reminders, CSV import/export).
// The screens come in step 3; the tables are created now so the data model
// is complete from the start.
//
// "Location" columns: several features can live at a space, folder or
// project (list) level, like in ClickUp. Those tables have nullable
// space_id / folder_id / project_id columns and a CHECK that at most one is
// set. All three empty means "everywhere" (or personal, for views).

const NOW = "(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))";
const ONE_LOCATION =
  'CHECK ((space_id IS NOT NULL) + (folder_id IS NOT NULL) + (project_id IS NOT NULL) <= 1)';
const LOCATION = `
  space_id   TEXT REFERENCES spaces(id) ON DELETE CASCADE,
  folder_id  TEXT REFERENCES folders(id) ON DELETE CASCADE,
  project_id TEXT REFERENCES projects(id) ON DELETE CASCADE,`;

const NEW_PERMISSIONS = [
  ['folders.manage', 'Spaces', 'Create, edit and archive folders in spaces the user can edit'],
  ['custom_fields.manage', 'Spaces', 'Create and edit custom fields'],
  ['views.share', 'Views', 'Save views that other users can see'],
  ['docs.create', 'Docs', 'Create and edit docs'],
  ['docs.manage', 'Docs', 'Edit and archive any doc'],
  ['templates.manage', 'Templates', 'Create and edit templates'],
  ['time.track', 'Time', 'Track time on tasks'],
  ['time.view_all', 'Time', "See and edit everyone's time entries"],
  ['goals.manage', 'Goals', 'Create and edit goals and targets'],
  ['dashboards.manage', 'Dashboards', 'Create and edit shared dashboards'],
  ['automations.manage', 'Automations', 'Create and edit automations'],
  ['data.import', 'Admin', 'Import data from CSV'],
  ['data.export', 'Admin', 'Export data to CSV']
];

// Which built-in roles get the new permissions (owner gets all).
const GRANTS = {
  role_owner: NEW_PERMISSIONS.map(([key]) => key),
  role_admin: NEW_PERMISSIONS.map(([key]) => key),
  role_manager: [
    'folders.manage', 'custom_fields.manage', 'views.share', 'docs.create', 'docs.manage',
    'templates.manage', 'time.track', 'time.view_all', 'goals.manage', 'dashboards.manage',
    'automations.manage', 'data.export'
  ],
  role_member: ['views.share', 'docs.create', 'time.track'],
  role_guest: []
};

export default {
  version: 4,
  name: 'step3_features',
  sql: `
-- ------------------------------------------------------------------
-- 1 + 11. Views and saved views
-- One row per saved view: list, board, calendar, gantt or table, with its
-- filters, sorting, grouping and visible columns in config (JSON).
-- No location = a personal view (e.g. in My Work).
-- ------------------------------------------------------------------
CREATE TABLE views (
  id          TEXT PRIMARY KEY,
  ${LOCATION}
  name        TEXT NOT NULL,
  type        TEXT NOT NULL CHECK (type IN ('list', 'board', 'calendar', 'gantt', 'table')),
  config      TEXT NOT NULL DEFAULT '{}',   -- JSON: filters, sort, group_by, columns, ...
  is_default  INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
  is_private  INTEGER NOT NULL DEFAULT 0 CHECK (is_private IN (0, 1)),
  is_pinned   INTEGER NOT NULL DEFAULT 0 CHECK (is_pinned IN (0, 1)),
  sort_order  REAL NOT NULL DEFAULT 0,
  created_by  TEXT REFERENCES users(id) ON DELETE CASCADE,
  created_at  TEXT NOT NULL DEFAULT ${NOW},
  updated_at  TEXT NOT NULL DEFAULT ${NOW},
  ${ONE_LOCATION}
);
CREATE INDEX idx_views_space ON views(space_id);
CREATE INDEX idx_views_folder ON views(folder_id);
CREATE INDEX idx_views_project ON views(project_id);
CREATE INDEX idx_views_owner ON views(created_by);

-- ------------------------------------------------------------------
-- 2. Custom fields
-- ------------------------------------------------------------------
CREATE TABLE custom_fields (
  id          TEXT PRIMARY KEY,
  ${LOCATION}
  name        TEXT NOT NULL,
  type        TEXT NOT NULL CHECK (type IN (
                'text', 'long_text', 'number', 'money', 'date', 'checkbox',
                'dropdown', 'labels', 'email', 'phone', 'url', 'rating',
                'progress', 'user')),
  settings    TEXT NOT NULL DEFAULT '{}',   -- JSON: currency, precision, max rating, ...
  description TEXT,
  is_required INTEGER NOT NULL DEFAULT 0 CHECK (is_required IN (0, 1)),
  sort_order  REAL NOT NULL DEFAULT 0,
  created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  archived_at TEXT,
  created_at  TEXT NOT NULL DEFAULT ${NOW},
  ${ONE_LOCATION}
);
CREATE INDEX idx_custom_fields_space ON custom_fields(space_id);
CREATE INDEX idx_custom_fields_folder ON custom_fields(folder_id);
CREATE INDEX idx_custom_fields_project ON custom_fields(project_id);

-- Choices for 'dropdown' (pick one) and 'labels' (pick many) fields.
CREATE TABLE custom_field_options (
  id         TEXT PRIMARY KEY,
  field_id   TEXT NOT NULL REFERENCES custom_fields(id) ON DELETE CASCADE,
  label      TEXT NOT NULL,
  color      TEXT,
  sort_order REAL NOT NULL DEFAULT 0
);
CREATE INDEX idx_custom_field_options_field ON custom_field_options(field_id);

-- One value per task per field. Only the column that suits the field type
-- is used: text/email/phone/url -> value_text; number/money/rating/progress
-- -> value_number; date -> value_text (YYYY-MM-DD or ISO time);
-- checkbox -> value_number 0/1; dropdown -> option_id;
-- labels -> value_json (array of option ids); user -> value_json (user ids).
CREATE TABLE task_custom_values (
  task_id      TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  field_id     TEXT NOT NULL REFERENCES custom_fields(id) ON DELETE CASCADE,
  value_text   TEXT,
  value_number REAL,
  value_json   TEXT,
  option_id    TEXT REFERENCES custom_field_options(id) ON DELETE SET NULL,
  updated_by   TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_at   TEXT NOT NULL DEFAULT ${NOW},
  PRIMARY KEY (task_id, field_id)
);
CREATE INDEX idx_task_custom_values_field ON task_custom_values(field_id);

-- ------------------------------------------------------------------
-- 3. Task details: checklists, attachments, @mentions, watchers, threads
-- (start/due dates, multiple assignees, tags and comments are in 001)
-- ------------------------------------------------------------------
CREATE TABLE checklists (
  id         TEXT PRIMARY KEY,
  task_id    TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  name       TEXT NOT NULL DEFAULT 'Checklist',
  sort_order REAL NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX idx_checklists_task ON checklists(task_id);

CREATE TABLE checklist_items (
  id             TEXT PRIMARY KEY,
  checklist_id   TEXT NOT NULL REFERENCES checklists(id) ON DELETE CASCADE,
  parent_item_id TEXT REFERENCES checklist_items(id) ON DELETE CASCADE,  -- nested items
  text           TEXT NOT NULL,
  is_done        INTEGER NOT NULL DEFAULT 0 CHECK (is_done IN (0, 1)),
  assignee_id    TEXT REFERENCES users(id) ON DELETE SET NULL,
  sort_order     REAL NOT NULL DEFAULT 0,
  done_at        TEXT,
  created_at     TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX idx_checklist_items_list ON checklist_items(checklist_id, sort_order);

-- Comment replies (threads) and resolving comments.
ALTER TABLE task_comments ADD COLUMN parent_comment_id TEXT REFERENCES task_comments(id) ON DELETE CASCADE;
ALTER TABLE task_comments ADD COLUMN resolved_at TEXT;

-- Files are copied into the app data folder; stored_path is relative to it.
CREATE TABLE attachments (
  id          TEXT PRIMARY KEY,
  task_id     TEXT REFERENCES tasks(id) ON DELETE CASCADE,
  comment_id  TEXT REFERENCES task_comments(id) ON DELETE CASCADE,
  doc_id      TEXT REFERENCES docs(id) ON DELETE CASCADE,
  file_name   TEXT NOT NULL,
  stored_path TEXT NOT NULL,
  mime_type   TEXT,
  size_bytes  INTEGER NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
  uploaded_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL DEFAULT ${NOW},
  CHECK ((task_id IS NOT NULL) + (comment_id IS NOT NULL) + (doc_id IS NOT NULL) = 1)
);
CREATE INDEX idx_attachments_task ON attachments(task_id);
CREATE INDEX idx_attachments_comment ON attachments(comment_id);
CREATE INDEX idx_attachments_doc ON attachments(doc_id);

-- @mentions in comments, task descriptions or docs.
CREATE TABLE mentions (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,   -- who was mentioned
  author_id  TEXT REFERENCES users(id) ON DELETE SET NULL,
  task_id    TEXT REFERENCES tasks(id) ON DELETE CASCADE,
  comment_id TEXT REFERENCES task_comments(id) ON DELETE CASCADE,
  doc_id     TEXT REFERENCES docs(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT ${NOW},
  CHECK ((task_id IS NOT NULL) + (comment_id IS NOT NULL) + (doc_id IS NOT NULL) = 1)
);
CREATE INDEX idx_mentions_user ON mentions(user_id, created_at);

-- People who get notified about a task without being assigned.
CREATE TABLE task_watchers (
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (task_id, user_id)
);
CREATE INDEX idx_task_watchers_user ON task_watchers(user_id);

-- ------------------------------------------------------------------
-- 4. Dependencies
-- One row means "blocker_task_id blocks blocked_task_id"; seen from the
-- other side, the blocked task is "waiting on" the blocker.
-- 'relates_to' links two tasks without blocking.
-- ------------------------------------------------------------------
CREATE TABLE task_dependencies (
  blocker_task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  blocked_task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  type            TEXT NOT NULL DEFAULT 'blocks' CHECK (type IN ('blocks', 'relates_to')),
  created_by      TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at      TEXT NOT NULL DEFAULT ${NOW},
  PRIMARY KEY (blocker_task_id, blocked_task_id),
  CHECK (blocker_task_id <> blocked_task_id)
);
CREATE INDEX idx_task_dependencies_blocked ON task_dependencies(blocked_task_id);

-- ------------------------------------------------------------------
-- 5. Time tracking (estimates: tasks.time_estimate_minutes in 001)
-- A running timer has ended_at = NULL; one per user at a time.
-- ------------------------------------------------------------------
CREATE TABLE time_entries (
  id               TEXT PRIMARY KEY,
  task_id          TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at       TEXT NOT NULL,
  ended_at         TEXT,
  duration_seconds INTEGER CHECK (duration_seconds >= 0),  -- filled when stopped or entered manually
  description      TEXT,
  is_billable      INTEGER NOT NULL DEFAULT 0 CHECK (is_billable IN (0, 1)),
  created_at       TEXT NOT NULL DEFAULT ${NOW},
  updated_at       TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX idx_time_entries_task ON time_entries(task_id);
CREATE INDEX idx_time_entries_user ON time_entries(user_id, started_at);
CREATE UNIQUE INDEX idx_time_entries_one_running ON time_entries(user_id) WHERE ended_at IS NULL;

-- ------------------------------------------------------------------
-- 6. Recurring tasks and templates
-- rule is an RFC 5545 RRULE, e.g. 'FREQ=WEEKLY;INTERVAL=1;BYDAY=MO'.
-- mode 'on_schedule' repeats by date; 'on_complete' repeats when done.
-- ------------------------------------------------------------------
CREATE TABLE task_recurrences (
  task_id            TEXT PRIMARY KEY REFERENCES tasks(id) ON DELETE CASCADE,
  rule               TEXT NOT NULL,
  mode               TEXT NOT NULL DEFAULT 'on_schedule' CHECK (mode IN ('on_schedule', 'on_complete')),
  create_new_task    INTEGER NOT NULL DEFAULT 1 CHECK (create_new_task IN (0, 1)),  -- 0 = reuse the task
  reset_status_id    TEXT REFERENCES statuses(id) ON DELETE SET NULL,
  next_due_date      TEXT,
  ends_on            TEXT,
  occurrences_left   INTEGER CHECK (occurrences_left >= 0),
  last_generated_at  TEXT,
  created_at         TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX idx_task_recurrences_next ON task_recurrences(next_due_date);

-- Reusable snapshots of a task, project, folder, space or doc.
CREATE TABLE templates (
  id          TEXT PRIMARY KEY,
  kind        TEXT NOT NULL CHECK (kind IN ('task', 'project', 'folder', 'space', 'doc', 'checklist')),
  name        TEXT NOT NULL,
  description TEXT,
  payload     TEXT NOT NULL,                -- JSON snapshot of the item and its children
  is_shared   INTEGER NOT NULL DEFAULT 1 CHECK (is_shared IN (0, 1)),
  created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL DEFAULT ${NOW},
  updated_at  TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX idx_templates_kind ON templates(kind);

-- ------------------------------------------------------------------
-- 7. Docs / wiki pages (pages nest via parent_doc_id)
-- ------------------------------------------------------------------
CREATE TABLE docs (
  id             TEXT PRIMARY KEY,
  space_id       TEXT NOT NULL REFERENCES spaces(id) ON DELETE CASCADE,
  folder_id      TEXT REFERENCES folders(id) ON DELETE CASCADE,
  project_id     TEXT REFERENCES projects(id) ON DELETE CASCADE,
  parent_doc_id  TEXT REFERENCES docs(id) ON DELETE CASCADE,
  title          TEXT NOT NULL DEFAULT 'Untitled',
  content        TEXT NOT NULL DEFAULT '',
  content_format TEXT NOT NULL DEFAULT 'markdown' CHECK (content_format IN ('markdown', 'json')),
  icon           TEXT,
  is_wiki        INTEGER NOT NULL DEFAULT 0 CHECK (is_wiki IN (0, 1)),
  is_private     INTEGER NOT NULL DEFAULT 0 CHECK (is_private IN (0, 1)),
  sort_order     REAL NOT NULL DEFAULT 0,
  created_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
  updated_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
  archived_at    TEXT,
  created_at     TEXT NOT NULL DEFAULT ${NOW},
  updated_at     TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX idx_docs_space ON docs(space_id);
CREATE INDEX idx_docs_parent ON docs(parent_doc_id, sort_order);

-- ------------------------------------------------------------------
-- 8. Goals with progress targets
-- Progress of a target: number/currency -> current vs target value;
-- true_false -> done or not; tasks -> share of linked tasks completed.
-- ------------------------------------------------------------------
CREATE TABLE goal_folders (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  created_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT ${NOW}
);

CREATE TABLE goals (
  id             TEXT PRIMARY KEY,
  goal_folder_id TEXT REFERENCES goal_folders(id) ON DELETE SET NULL,
  space_id       TEXT REFERENCES spaces(id) ON DELETE SET NULL,
  name           TEXT NOT NULL,
  description    TEXT,
  color          TEXT,
  owner_id       TEXT REFERENCES users(id) ON DELETE SET NULL,
  start_date     TEXT,
  due_date       TEXT,
  is_private     INTEGER NOT NULL DEFAULT 0 CHECK (is_private IN (0, 1)),
  archived_at    TEXT,
  created_at     TEXT NOT NULL DEFAULT ${NOW},
  updated_at     TEXT NOT NULL DEFAULT ${NOW}
);

CREATE TABLE goal_targets (
  id            TEXT PRIMARY KEY,
  goal_id       TEXT NOT NULL REFERENCES goals(id) ON DELETE CASCADE,
  name          TEXT NOT NULL,
  kind          TEXT NOT NULL CHECK (kind IN ('number', 'currency', 'true_false', 'tasks')),
  start_value   REAL NOT NULL DEFAULT 0,
  target_value  REAL,
  current_value REAL NOT NULL DEFAULT 0,
  unit          TEXT,
  currency      TEXT,
  owner_id      TEXT REFERENCES users(id) ON DELETE SET NULL,
  sort_order    REAL NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT ${NOW},
  updated_at    TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX idx_goal_targets_goal ON goal_targets(goal_id);

CREATE TABLE goal_target_tasks (
  target_id TEXT NOT NULL REFERENCES goal_targets(id) ON DELETE CASCADE,
  task_id   TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  PRIMARY KEY (target_id, task_id)
);

-- ------------------------------------------------------------------
-- 9. Dashboards with charts and workload widgets
-- ------------------------------------------------------------------
CREATE TABLE dashboards (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL,
  space_id   TEXT REFERENCES spaces(id) ON DELETE CASCADE,
  is_private INTEGER NOT NULL DEFAULT 1 CHECK (is_private IN (0, 1)),
  created_by TEXT REFERENCES users(id) ON DELETE CASCADE,
  created_at TEXT NOT NULL DEFAULT ${NOW},
  updated_at TEXT NOT NULL DEFAULT ${NOW}
);

CREATE TABLE dashboard_widgets (
  id           TEXT PRIMARY KEY,
  dashboard_id TEXT NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
  type         TEXT NOT NULL CHECK (type IN (
                 'bar_chart', 'line_chart', 'pie_chart', 'number', 'task_list',
                 'workload', 'time_tracked', 'goal_progress', 'text')),
  title        TEXT,
  config       TEXT NOT NULL DEFAULT '{}',  -- JSON: data source, filters, grouping
  pos_x        INTEGER NOT NULL DEFAULT 0,
  pos_y        INTEGER NOT NULL DEFAULT 0,
  width        INTEGER NOT NULL DEFAULT 4 CHECK (width > 0),
  height       INTEGER NOT NULL DEFAULT 4 CHECK (height > 0),
  created_at   TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX idx_dashboard_widgets_dashboard ON dashboard_widgets(dashboard_id);

-- ------------------------------------------------------------------
-- 10. Automations: "when <trigger>, if <conditions>, do <actions>"
-- e.g. trigger_type 'status_changed', trigger_config {"to": "<status id>"},
--      actions [{"type": "assign", "user_id": "..."}]
-- ------------------------------------------------------------------
CREATE TABLE automations (
  id             TEXT PRIMARY KEY,
  ${LOCATION}
  name           TEXT NOT NULL,
  is_enabled     INTEGER NOT NULL DEFAULT 1 CHECK (is_enabled IN (0, 1)),
  trigger_type   TEXT NOT NULL CHECK (trigger_type IN (
                   'task_created', 'status_changed', 'priority_changed', 'assignee_added',
                   'due_date_arrives', 'start_date_arrives', 'task_overdue',
                   'custom_field_changed', 'comment_added', 'checklist_completed',
                   'all_subtasks_done', 'task_moved')),
  trigger_config TEXT NOT NULL DEFAULT '{}',
  conditions     TEXT NOT NULL DEFAULT '[]',
  actions        TEXT NOT NULL DEFAULT '[]',
  created_by     TEXT REFERENCES users(id) ON DELETE SET NULL,
  last_run_at    TEXT,
  run_count      INTEGER NOT NULL DEFAULT 0,
  created_at     TEXT NOT NULL DEFAULT ${NOW},
  updated_at     TEXT NOT NULL DEFAULT ${NOW},
  ${ONE_LOCATION}
);
CREATE INDEX idx_automations_trigger ON automations(trigger_type, is_enabled);

CREATE TABLE automation_runs (
  id            INTEGER PRIMARY KEY AUTOINCREMENT,
  automation_id TEXT NOT NULL REFERENCES automations(id) ON DELETE CASCADE,
  task_id       TEXT REFERENCES tasks(id) ON DELETE SET NULL,
  status        TEXT NOT NULL CHECK (status IN ('success', 'failed', 'skipped')),
  message       TEXT,
  ran_at        TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX idx_automation_runs_automation ON automation_runs(automation_id, ran_at);

-- ------------------------------------------------------------------
-- 11. Search (saved views are in "views"; My Work is built from
-- assignments, due dates, mentions and notifications)
-- Full-text index over tasks, docs and comments, kept in sync by triggers.
-- ------------------------------------------------------------------
CREATE VIRTUAL TABLE search_index USING fts5(
  entity_type UNINDEXED,
  entity_id UNINDEXED,
  title,
  body,
  tokenize = 'unicode61 remove_diacritics 2'
);

CREATE TRIGGER trg_search_tasks_ai AFTER INSERT ON tasks BEGIN
  INSERT INTO search_index (entity_type, entity_id, title, body)
  VALUES ('task', NEW.id, NEW.title, COALESCE(NEW.description, ''));
END;
CREATE TRIGGER trg_search_tasks_au AFTER UPDATE OF title, description ON tasks BEGIN
  UPDATE search_index SET title = NEW.title, body = COALESCE(NEW.description, '')
   WHERE entity_type = 'task' AND entity_id = NEW.id;
END;
CREATE TRIGGER trg_search_tasks_ad AFTER DELETE ON tasks BEGIN
  DELETE FROM search_index WHERE entity_type = 'task' AND entity_id = OLD.id;
END;

CREATE TRIGGER trg_search_docs_ai AFTER INSERT ON docs BEGIN
  INSERT INTO search_index (entity_type, entity_id, title, body)
  VALUES ('doc', NEW.id, NEW.title, NEW.content);
END;
CREATE TRIGGER trg_search_docs_au AFTER UPDATE OF title, content ON docs BEGIN
  UPDATE search_index SET title = NEW.title, body = NEW.content
   WHERE entity_type = 'doc' AND entity_id = NEW.id;
END;
CREATE TRIGGER trg_search_docs_ad AFTER DELETE ON docs BEGIN
  DELETE FROM search_index WHERE entity_type = 'doc' AND entity_id = OLD.id;
END;

CREATE TRIGGER trg_search_comments_ai AFTER INSERT ON task_comments BEGIN
  INSERT INTO search_index (entity_type, entity_id, title, body)
  VALUES ('comment', NEW.id, '', NEW.body);
END;
CREATE TRIGGER trg_search_comments_au AFTER UPDATE OF body ON task_comments BEGIN
  UPDATE search_index SET body = NEW.body
   WHERE entity_type = 'comment' AND entity_id = NEW.id;
END;
CREATE TRIGGER trg_search_comments_ad AFTER DELETE ON task_comments BEGIN
  DELETE FROM search_index WHERE entity_type = 'comment' AND entity_id = OLD.id;
END;

-- Tasks pinned to a user's My Work list, plus favourites in the sidebar.
CREATE TABLE user_favorites (
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  entity_type TEXT NOT NULL CHECK (entity_type IN ('space', 'folder', 'project', 'task', 'doc', 'view', 'dashboard')),
  entity_id   TEXT NOT NULL,
  sort_order  REAL NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT ${NOW},
  PRIMARY KEY (user_id, entity_type, entity_id)
);

-- ------------------------------------------------------------------
-- 12. In-app notifications and reminders
-- ------------------------------------------------------------------
CREATE TABLE notifications (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,   -- recipient
  actor_id    TEXT REFERENCES users(id) ON DELETE SET NULL,           -- who caused it
  type        TEXT NOT NULL CHECK (type IN (
                'assigned', 'mentioned', 'comment', 'status_changed', 'due_soon',
                'overdue', 'reminder', 'dependency_unblocked', 'automation', 'system')),
  entity_type TEXT,
  entity_id   TEXT,
  title       TEXT NOT NULL,
  body        TEXT,
  read_at     TEXT,
  cleared_at  TEXT,
  snoozed_until TEXT,
  created_at  TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX idx_notifications_inbox ON notifications(user_id, cleared_at, created_at);

CREATE TABLE notification_preferences (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type    TEXT NOT NULL,
  enabled INTEGER NOT NULL DEFAULT 1 CHECK (enabled IN (0, 1)),
  desktop INTEGER NOT NULL DEFAULT 1 CHECK (desktop IN (0, 1)),  -- also show a Windows toast
  PRIMARY KEY (user_id, type)
);

CREATE TABLE reminders (
  id          TEXT PRIMARY KEY,
  user_id     TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  task_id     TEXT REFERENCES tasks(id) ON DELETE CASCADE,  -- optional link
  title       TEXT NOT NULL,
  note        TEXT,
  remind_at   TEXT NOT NULL,
  rule        TEXT,                                          -- optional RRULE for repeating reminders
  done_at     TEXT,
  notified_at TEXT,
  created_at  TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX idx_reminders_due ON reminders(remind_at) WHERE done_at IS NULL;

-- ------------------------------------------------------------------
-- 13. CSV import/export history
-- ------------------------------------------------------------------
CREATE TABLE data_transfers (
  id          TEXT PRIMARY KEY,
  direction   TEXT NOT NULL CHECK (direction IN ('import', 'export')),
  entity      TEXT NOT NULL CHECK (entity IN ('tasks', 'projects', 'clients', 'users', 'time_entries')),
  file_name   TEXT NOT NULL,
  target_project_id TEXT REFERENCES projects(id) ON DELETE SET NULL,  -- where imported tasks went
  column_map  TEXT,                         -- JSON: CSV column -> Granite field
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'running', 'done', 'failed')),
  row_count   INTEGER NOT NULL DEFAULT 0,
  error_count INTEGER NOT NULL DEFAULT 0,
  errors      TEXT,                         -- JSON: [{row, message}]
  created_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  created_at  TEXT NOT NULL DEFAULT ${NOW},
  finished_at TEXT
);
`,
  up(db) {
    const insertPerm = db.prepare('INSERT INTO permissions (key, area, description) VALUES (?, ?, ?)');
    for (const p of NEW_PERMISSIONS) insertPerm.run(...p);
    const grant = db.prepare('INSERT INTO role_permissions (role_id, permission_key) VALUES (?, ?)');
    for (const [roleId, keys] of Object.entries(GRANTS)) {
      for (const key of keys) grant.run(roleId, key);
    }
  }
};

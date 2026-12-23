// Migration 011: full time tracking. Time without a task, labels, billable
// defaults, estimates per assignee, capacity, timesheet approvals and a
// 30-day bin for deleted entries.
//
// SQLite can't drop NOT NULL or change a CHECK, so time_entries (task_id may
// now be empty) and dashboard_widgets (new 'time_report' type) are rebuilt.
// Nothing references either table, so dropping the old ones is safe.
const NOW = "(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))";

export default {
  version: 11,
  name: 'time_tracking',
  sql: `
CREATE TABLE time_entries_new (
  id               TEXT PRIMARY KEY,
  task_id          TEXT REFERENCES tasks(id) ON DELETE CASCADE,  -- empty = time without a task
  user_id          TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  started_at       TEXT NOT NULL,
  ended_at         TEXT,                                         -- empty while the timer runs
  duration_seconds INTEGER CHECK (duration_seconds >= 0),
  description      TEXT,
  is_billable      INTEGER NOT NULL DEFAULT 0 CHECK (is_billable IN (0, 1)),
  created_at       TEXT NOT NULL DEFAULT ${NOW},
  updated_at       TEXT NOT NULL DEFAULT ${NOW},
  invoice_line_id  TEXT REFERENCES invoice_lines(id) ON DELETE SET NULL
);
INSERT INTO time_entries_new (id, task_id, user_id, started_at, ended_at, duration_seconds, description, is_billable, created_at, updated_at, invoice_line_id)
SELECT id, task_id, user_id, started_at, ended_at, duration_seconds, description, is_billable, created_at, updated_at, invoice_line_id FROM time_entries;
DROP TABLE time_entries;
ALTER TABLE time_entries_new RENAME TO time_entries;
CREATE INDEX idx_time_entries_task ON time_entries(task_id);
CREATE INDEX idx_time_entries_user ON time_entries(user_id, started_at);
CREATE UNIQUE INDEX idx_time_entries_one_running ON time_entries(user_id) WHERE ended_at IS NULL;
CREATE INDEX idx_time_entries_invoice_line ON time_entries(invoice_line_id);

-- Labels are for time only and shared by the whole workspace (task tags are per space).
CREATE TABLE time_labels (
  id         TEXT PRIMARY KEY,
  name       TEXT NOT NULL UNIQUE COLLATE NOCASE,
  created_at TEXT NOT NULL DEFAULT ${NOW}
);
CREATE TABLE time_entry_labels (
  entry_id TEXT NOT NULL REFERENCES time_entries(id) ON DELETE CASCADE,
  label_id TEXT NOT NULL REFERENCES time_labels(id) ON DELETE CASCADE,
  PRIMARY KEY (entry_id, label_id)
);
CREATE INDEX idx_time_entry_labels_label ON time_entry_labels(label_id);

-- Deleted entries stay restorable for 30 days. data is the entry as JSON.
CREATE TABLE deleted_time_entries (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  data       TEXT NOT NULL,
  deleted_by TEXT REFERENCES users(id) ON DELETE SET NULL,
  deleted_at TEXT NOT NULL DEFAULT ${NOW}
);

ALTER TABLE spaces ADD COLUMN billable_default INTEGER CHECK (billable_default IN (0, 1));  -- empty = the workspace's
ALTER TABLE spaces ADD COLUMN time_tracking INTEGER NOT NULL DEFAULT 1 CHECK (time_tracking IN (0, 1));

-- Only when set per person; otherwise the task's estimate is split evenly.
CREATE TABLE task_estimates (
  task_id TEXT NOT NULL REFERENCES tasks(id) ON DELETE CASCADE,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  minutes INTEGER NOT NULL CHECK (minutes >= 0),
  PRIMARY KEY (task_id, user_id)
);

CREATE TABLE user_capacity (
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  minutes TEXT NOT NULL              -- JSON: minutes for Monday to Sunday
);
CREATE TABLE days_off (
  day  TEXT PRIMARY KEY,             -- YYYY-MM-DD, for everyone
  name TEXT NOT NULL
);

-- A week with no row here, or a withdrawn one, has not been submitted.
CREATE TABLE timesheets (
  id           TEXT PRIMARY KEY,
  user_id      TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_start   TEXT NOT NULL,        -- a Monday
  status       TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'changes', 'approved', 'withdrawn')),
  submitted_at TEXT NOT NULL DEFAULT ${NOW},
  reviewed_by  TEXT REFERENCES users(id) ON DELETE SET NULL,
  reviewed_at  TEXT,
  UNIQUE (user_id, week_start)
);
CREATE TABLE timesheet_comments (
  id           TEXT PRIMARY KEY,
  timesheet_id TEXT NOT NULL REFERENCES timesheets(id) ON DELETE CASCADE,
  user_id      TEXT REFERENCES users(id) ON DELETE SET NULL,
  body         TEXT NOT NULL,
  created_at   TEXT NOT NULL DEFAULT ${NOW}
);
CREATE INDEX idx_timesheet_comments_sheet ON timesheet_comments(timesheet_id);
CREATE TABLE timesheet_submitters (  -- people reminded to submit every week
  user_id TEXT PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE
);
CREATE TABLE timesheet_approvers (
  user_id     TEXT NOT NULL REFERENCES timesheet_submitters(user_id) ON DELETE CASCADE,
  approver_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  PRIMARY KEY (user_id, approver_id)
);
CREATE TABLE timesheet_reminders (   -- reminders already sent
  user_id    TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  week_start TEXT NOT NULL,
  kind       TEXT NOT NULL CHECK (kind IN ('before', 'after')),
  PRIMARY KEY (user_id, week_start, kind)
);

CREATE TABLE dashboard_widgets_new (
  id           TEXT PRIMARY KEY,
  dashboard_id TEXT NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
  type         TEXT NOT NULL CHECK (type IN (
                 'bar_chart', 'line_chart', 'pie_chart', 'number', 'task_list',
                 'workload', 'time_tracked', 'goal_progress', 'text', 'activity', 'time_report')),
  title        TEXT,
  config       TEXT NOT NULL DEFAULT '{}',
  pos_x        INTEGER NOT NULL DEFAULT 0,
  pos_y        INTEGER NOT NULL DEFAULT 0,
  width        INTEGER NOT NULL DEFAULT 4 CHECK (width > 0),
  height       INTEGER NOT NULL DEFAULT 4 CHECK (height > 0),
  created_at   TEXT NOT NULL DEFAULT ${NOW}
);
INSERT INTO dashboard_widgets_new (id, dashboard_id, type, title, config, pos_x, pos_y, width, height, created_at)
SELECT id, dashboard_id, type, title, config, pos_x, pos_y, width, height, created_at FROM dashboard_widgets;
DROP TABLE dashboard_widgets;
ALTER TABLE dashboard_widgets_new RENAME TO dashboard_widgets;
CREATE INDEX idx_dashboard_widgets_dashboard ON dashboard_widgets(dashboard_id);

INSERT INTO permissions (key, area, description) VALUES
  ('time.manage', 'Time', 'Change time settings and capacity, approve any timesheet and edit submitted time');
INSERT INTO role_permissions (role_id, permission_key)
SELECT id, 'time.manage' FROM roles WHERE id IN ('role_owner', 'role_admin');
`
};

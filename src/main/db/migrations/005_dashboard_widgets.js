// Migration 005: dashboard widgets for step 3, part 3.
// Adds an 'activity' widget type (recent activity feed, as in the dashboard
// mockup) and a 'stat' type for the number tiles' preset metrics. SQLite
// cannot change a CHECK constraint, so the (still empty) table is rebuilt.
const NOW = "(strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))";

export default {
  version: 5,
  name: 'dashboard_widgets',
  sql: `
CREATE TABLE dashboard_widgets_new (
  id           TEXT PRIMARY KEY,
  dashboard_id TEXT NOT NULL REFERENCES dashboards(id) ON DELETE CASCADE,
  type         TEXT NOT NULL CHECK (type IN (
                 'bar_chart', 'line_chart', 'pie_chart', 'number', 'task_list',
                 'workload', 'time_tracked', 'goal_progress', 'text', 'activity')),
  title        TEXT,
  config       TEXT NOT NULL DEFAULT '{}',
  pos_x        INTEGER NOT NULL DEFAULT 0,
  pos_y        INTEGER NOT NULL DEFAULT 0,
  width        INTEGER NOT NULL DEFAULT 4 CHECK (width > 0),
  height       INTEGER NOT NULL DEFAULT 4 CHECK (height > 0),
  created_at   TEXT NOT NULL DEFAULT ${NOW}
);
INSERT INTO dashboard_widgets_new SELECT * FROM dashboard_widgets;
DROP TABLE dashboard_widgets;
ALTER TABLE dashboard_widgets_new RENAME TO dashboard_widgets;
CREATE INDEX idx_dashboard_widgets_dashboard ON dashboard_widgets(dashboard_id);
`
};

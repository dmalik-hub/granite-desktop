import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID as id } from 'node:crypto';
import Database from '../src/main/db/sqlite.js';
import { openDatabase } from '../src/main/db/index.js';
import { migrate, currentVersion } from '../src/main/db/migrate.js';
import { migrations } from '../src/main/db/migrations/index.js';

/** A space with one status, a folder, a project in it and two tasks. */
function seed() {
  const db = openDatabase(':memory:');
  const s = { user: id(), space: id(), status: id(), folder: id(), project: id(), t1: id(), t2: id() };
  db.prepare("INSERT INTO users (id, username, password_hash, role_id) VALUES (?, 'dana', 'x', 'role_owner')").run(s.user);
  db.prepare("INSERT INTO spaces (id, name) VALUES (?, 'Marketing')").run(s.space);
  db.prepare("INSERT INTO statuses (id, space_id, name, category) VALUES (?, ?, 'To do', 'todo')").run(s.status, s.space);
  db.prepare("INSERT INTO folders (id, space_id, name) VALUES (?, ?, 'Campaigns')").run(s.folder, s.space);
  db.prepare("INSERT INTO projects (id, space_id, folder_id, name) VALUES (?, ?, ?, 'Spring launch')").run(s.project, s.space, s.folder);
  const task = db.prepare('INSERT INTO tasks (id, project_id, status_id, title, description) VALUES (?, ?, ?, ?, ?)');
  task.run(s.t1, s.project, s.status, 'Write press release', 'Draft the announcement for the spring launch');
  task.run(s.t2, s.project, s.status, 'Book photographer', null);
  return { db, s };
}

test('a version 2 database upgrades to the latest version', () => {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  migrate(db, migrations.filter((m) => m.version <= 2));
  assert.equal(currentVersion(db), 2);
  const space = id();
  db.prepare("INSERT INTO spaces (id, name) VALUES (?, 'Old')").run(space);
  db.prepare("INSERT INTO projects (id, space_id, name) VALUES ('p1', ?, 'Existing')").run(space);
  migrate(db);
  assert.equal(currentVersion(db), migrations.at(-1).version);
  assert.equal(db.prepare("SELECT folder_id FROM projects WHERE id = 'p1'").get().folder_id, null);
});

test('folders: projects can sit in a folder or directly in the space', () => {
  const { db, s } = seed();
  db.prepare("INSERT INTO projects (id, space_id, name) VALUES (?, ?, 'Folderless')").run(id(), s.space);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM projects WHERE folder_id IS NULL').get().n, 1);
});

test('folders: a project cannot use a folder from another space', () => {
  const { db, s } = seed();
  const other = id();
  db.prepare("INSERT INTO spaces (id, name) VALUES (?, 'Other')").run(other);
  assert.throws(
    () => db.prepare("INSERT INTO projects (id, space_id, folder_id, name) VALUES (?, ?, ?, 'x')").run(id(), other, s.folder),
    /same space/
  );
  assert.throws(() => db.prepare('UPDATE projects SET space_id = ? WHERE id = ?').run(other, s.project), /same space/);
});

test('folders: deleting a folder deletes its projects and tasks', () => {
  const { db, s } = seed();
  db.prepare('DELETE FROM folders WHERE id = ?').run(s.folder);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM tasks').get().n, 0);
});

test('views and custom fields allow at most one location', () => {
  const { db, s } = seed();
  db.prepare("INSERT INTO views (id, project_id, name, type) VALUES (?, ?, 'Board', 'board')").run(id(), s.project);
  db.prepare("INSERT INTO views (id, name, type, created_by) VALUES (?, 'My overdue', 'list', ?)").run(id(), s.user);
  assert.throws(() =>
    db.prepare("INSERT INTO views (id, space_id, project_id, name, type) VALUES (?, ?, ?, 'x', 'list')").run(id(), s.space, s.project)
  );
  assert.throws(() => db.prepare("INSERT INTO views (id, name, type) VALUES (?, 'x', 'kanban')").run(id()));

  const field = id();
  const option = id();
  db.prepare("INSERT INTO custom_fields (id, space_id, name, type) VALUES (?, ?, 'Channel', 'dropdown')").run(field, s.space);
  db.prepare("INSERT INTO custom_field_options (id, field_id, label) VALUES (?, ?, 'Social')").run(option, field);
  db.prepare('INSERT INTO task_custom_values (task_id, field_id, option_id) VALUES (?, ?, ?)').run(s.t1, field, option);
  const budget = id();
  db.prepare("INSERT INTO custom_fields (id, space_id, name, type, settings) VALUES (?, ?, 'Budget', 'money', '{\"currency\":\"USD\"}')").run(budget, s.space);
  db.prepare('INSERT INTO task_custom_values (task_id, field_id, value_number) VALUES (?, ?, 1500)').run(s.t1, budget);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM task_custom_values WHERE task_id = ?').get(s.t1).n, 2);
});

test('task details: checklists, threaded comments, attachments, mentions, watchers', () => {
  const { db, s } = seed();
  const list = id();
  db.prepare('INSERT INTO checklists (id, task_id) VALUES (?, ?)').run(list, s.t1);
  db.prepare("INSERT INTO checklist_items (id, checklist_id, text) VALUES (?, ?, 'Get quote')").run(id(), list);
  const c1 = id();
  const c2 = id();
  db.prepare("INSERT INTO task_comments (id, task_id, user_id, body) VALUES (?, ?, ?, 'Draft is ready')").run(c1, s.t1, s.user);
  db.prepare("INSERT INTO task_comments (id, task_id, user_id, body, parent_comment_id) VALUES (?, ?, ?, 'Thanks', ?)").run(c2, s.t1, s.user, c1);
  db.prepare("INSERT INTO attachments (id, comment_id, file_name, stored_path, size_bytes) VALUES (?, ?, 'brief.pdf', 'attachments/a.pdf', 1024)").run(id(), c1);
  assert.throws(() =>
    db.prepare("INSERT INTO attachments (id, task_id, comment_id, file_name, stored_path) VALUES (?, ?, ?, 'x', 'x')").run(id(), s.t1, c1)
  );
  db.prepare('INSERT INTO mentions (id, user_id, author_id, comment_id) VALUES (?, ?, ?, ?)').run(id(), s.user, s.user, c1);
  db.prepare('INSERT INTO task_watchers (task_id, user_id) VALUES (?, ?)').run(s.t1, s.user);
  db.prepare('DELETE FROM task_comments WHERE id = ?').run(c1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM task_comments').get().n, 0, 'replies go with the parent');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM attachments').get().n, 0);
});

test('dependencies: a task cannot block itself', () => {
  const { db, s } = seed();
  db.prepare('INSERT INTO task_dependencies (blocker_task_id, blocked_task_id) VALUES (?, ?)').run(s.t2, s.t1);
  assert.throws(() => db.prepare('INSERT INTO task_dependencies (blocker_task_id, blocked_task_id) VALUES (?, ?)').run(s.t1, s.t1));
  const waitingOn = db.prepare('SELECT blocker_task_id FROM task_dependencies WHERE blocked_task_id = ?').get(s.t1);
  assert.equal(waitingOn.blocker_task_id, s.t2);
});

test('time tracking: only one running timer per user', () => {
  const { db, s } = seed();
  const start = db.prepare('INSERT INTO time_entries (id, task_id, user_id, started_at) VALUES (?, ?, ?, ?)');
  start.run(id(), s.t1, s.user, '2026-12-18T09:00:00Z');
  assert.throws(() => start.run(id(), s.t2, s.user, '2026-12-18T09:05:00Z'));
  db.prepare("UPDATE time_entries SET ended_at = '2026-12-18T10:00:00Z', duration_seconds = 3600").run();
  start.run(id(), s.t2, s.user, '2026-12-18T10:05:00Z');
});

test('recurring tasks, templates, docs, goals, dashboards, automations', () => {
  const { db, s } = seed();
  db.prepare("INSERT INTO task_recurrences (task_id, rule, mode) VALUES (?, 'FREQ=WEEKLY;BYDAY=MO', 'on_complete')").run(s.t2);
  db.prepare("INSERT INTO templates (id, kind, name, payload) VALUES (?, 'task', 'Blog post', '{}')").run(id());
  const doc = id();
  db.prepare("INSERT INTO docs (id, space_id, title, content) VALUES (?, ?, 'Brand guide', 'Use the teal logo')").run(doc, s.space);
  db.prepare("INSERT INTO docs (id, space_id, parent_doc_id, title) VALUES (?, ?, ?, 'Colours')").run(id(), s.space, doc);

  const goal = id();
  const target = id();
  db.prepare("INSERT INTO goals (id, name, owner_id) VALUES (?, 'Q1 leads', ?)").run(goal, s.user);
  db.prepare("INSERT INTO goal_targets (id, goal_id, name, kind, target_value) VALUES (?, ?, 'Launch tasks', 'tasks', NULL)").run(target, goal);
  db.prepare('INSERT INTO goal_target_tasks (target_id, task_id) VALUES (?, ?)').run(target, s.t1);

  const dash = id();
  db.prepare("INSERT INTO dashboards (id, name, created_by) VALUES (?, 'Team', ?)").run(dash, s.user);
  db.prepare("INSERT INTO dashboard_widgets (id, dashboard_id, type) VALUES (?, ?, 'workload')").run(id(), dash);

  const auto = id();
  db.prepare(
    `INSERT INTO automations (id, space_id, name, trigger_type, trigger_config, actions)
     VALUES (?, ?, 'Assign on review', 'status_changed', '{"to":"review"}', '[{"type":"assign"}]')`
  ).run(auto, s.space);
  db.prepare("INSERT INTO automation_runs (automation_id, task_id, status) VALUES (?, ?, 'success')").run(auto, s.t1);
  assert.throws(() =>
    db.prepare("INSERT INTO automations (id, name, trigger_type) VALUES (?, 'x', 'when_it_rains')").run(id())
  );
});

test('search index follows tasks, docs and comments', () => {
  const { db, s } = seed();
  const find = (q) =>
    db.prepare('SELECT entity_type, entity_id FROM search_index WHERE search_index MATCH ? ORDER BY rank').all(q);
  assert.deepEqual(find('press').map((r) => r.entity_id), [s.t1]);
  assert.equal(find('announcement').length, 1, 'description is searchable');

  db.prepare("UPDATE tasks SET title = 'Write blog post' WHERE id = ?").run(s.t1);
  assert.equal(find('press').length, 0);
  assert.equal(find('blog').length, 1);

  db.prepare("INSERT INTO docs (id, space_id, title, content) VALUES (?, ?, 'Tone of voice', 'Friendly and clear')").run(id(), s.space);
  db.prepare("INSERT INTO task_comments (id, task_id, body) VALUES (?, ?, 'Photographer confirmed')").run(id(), s.t2);
  assert.deepEqual(find('friendly').map((r) => r.entity_type), ['doc']);
  assert.deepEqual(find('photographer').map((r) => r.entity_type).sort(), ['comment', 'task']);

  db.prepare('DELETE FROM tasks WHERE id = ?').run(s.t2);
  assert.deepEqual(find('photographer').map((r) => r.entity_type), []);
});

test('notifications, reminders, favourites and CSV transfers', () => {
  const { db, s } = seed();
  db.prepare("INSERT INTO notifications (id, user_id, type, entity_type, entity_id, title) VALUES (?, ?, 'assigned', 'task', ?, 'You were assigned')").run(id(), s.user, s.t1);
  db.prepare("INSERT INTO reminders (id, user_id, task_id, title, remind_at) VALUES (?, ?, ?, 'Chase client', '2026-12-19T09:00:00Z')").run(id(), s.user, s.t1);
  db.prepare("INSERT INTO user_favorites (user_id, entity_type, entity_id) VALUES (?, 'folder', ?)").run(s.user, s.folder);
  db.prepare("INSERT INTO data_transfers (id, direction, entity, file_name, target_project_id) VALUES (?, 'import', 'tasks', 'tasks.csv', ?)").run(id(), s.project);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND read_at IS NULL').get(s.user).n, 1);
});

test('new permissions are granted by role', () => {
  const db = openDatabase(':memory:');
  const has = (role, key) =>
    !!db.prepare('SELECT 1 FROM role_permissions WHERE role_id = ? AND permission_key = ?').get(role, key);
  assert.ok(has('role_owner', 'automations.manage'));
  assert.ok(has('role_manager', 'folders.manage'));
  assert.ok(has('role_member', 'time.track'));
  assert.ok(!has('role_member', 'automations.manage'));
  assert.ok(!has('role_guest', 'docs.create'));
  const all = db.prepare('SELECT COUNT(*) n FROM permissions').get().n;
  assert.equal(db.prepare("SELECT COUNT(*) n FROM role_permissions WHERE role_id = 'role_owner'").get().n, all);
});

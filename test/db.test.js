import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDatabase } from '../src/main/db/index.js';
import { migrate, currentVersion } from '../src/main/db/migrate.js';
import { migrations } from '../src/main/db/migrations/index.js';

test('fresh database migrates to the latest version', () => {
  const db = openDatabase(':memory:');
  assert.equal(currentVersion(db), migrations.at(-1).version);
  assert.equal(db.pragma('foreign_keys', { simple: true }), 1);
});

test('running migrations twice is a no-op', () => {
  const db = openDatabase(':memory:');
  assert.deepEqual(migrate(db), []);
});

test('built-in roles are seeded and the owner has every permission', () => {
  const db = openDatabase(':memory:');
  const roles = db.prepare('SELECT key FROM roles ORDER BY rank DESC').all().map((r) => r.key);
  assert.deepEqual(roles, ['owner', 'admin', 'manager', 'member', 'guest']);
  const perms = db.prepare('SELECT COUNT(*) n FROM permissions').get().n;
  const ownerPerms = db
    .prepare("SELECT COUNT(*) n FROM role_permissions WHERE role_id = 'role_owner'")
    .get().n;
  assert.equal(ownerPerms, perms);
});

test('a failing migration rolls back and leaves the version unchanged', () => {
  const db = openDatabase(':memory:');
  const before = currentVersion(db);
  const bad = { version: 999, name: 'bad', sql: 'CREATE TABLE ok_table (x); SELECT * FROM missing_table;' };
  assert.throws(() => migrate(db, [...migrations, bad]));
  assert.equal(currentVersion(db), before);
  const t = db.prepare("SELECT name FROM sqlite_master WHERE name = 'ok_table'").get();
  assert.equal(t, undefined);
});

test('core hierarchy: user, space, status, project, task, assignee', () => {
  const db = openDatabase(':memory:');
  const userId = randomUUID();
  db.prepare(
    "INSERT INTO users (id, username, password_hash, role_id) VALUES (?, 'dana', 'x', 'role_owner')"
  ).run(userId);
  db.prepare('INSERT INTO user_profiles (user_id, display_name) VALUES (?, ?)').run(userId, 'Dana');
  db.prepare('INSERT INTO account (id, business_name, account_holder_user_id) VALUES (1, ?, ?)').run(
    'Acme Marketing',
    userId
  );

  const clientId = randomUUID();
  db.prepare('INSERT INTO clients (id, name) VALUES (?, ?)').run(clientId, 'Client Co');
  const spaceId = randomUUID();
  db.prepare("INSERT INTO spaces (id, name, kind, client_id) VALUES (?, 'Client Co', 'client', ?)").run(
    spaceId,
    clientId
  );
  const statusId = randomUUID();
  db.prepare("INSERT INTO statuses (id, space_id, name, category) VALUES (?, ?, 'To do', 'todo')").run(
    statusId,
    spaceId
  );
  const projectId = randomUUID();
  db.prepare("INSERT INTO projects (id, space_id, client_id, name) VALUES (?, ?, ?, 'Q1 campaign')").run(
    projectId,
    spaceId,
    clientId
  );
  const taskId = randomUUID();
  db.prepare(
    "INSERT INTO tasks (id, project_id, status_id, title, priority, due_date) VALUES (?, ?, ?, 'Write brief', 2, '2027-01-15')"
  ).run(taskId, projectId, statusId);
  db.prepare('INSERT INTO task_assignees (task_id, user_id) VALUES (?, ?)').run(taskId, userId);

  const row = db
    .prepare(
      `SELECT t.title, s.name AS status, p.name AS project, sp.name AS space, up.display_name AS assignee
         FROM tasks t
         JOIN statuses s ON s.id = t.status_id
         JOIN projects p ON p.id = t.project_id
         JOIN spaces sp ON sp.id = p.space_id
         JOIN task_assignees ta ON ta.task_id = t.id
         JOIN user_profiles up ON up.user_id = ta.user_id`
    )
    .get();
  assert.deepEqual(
    { ...row },
    { title: 'Write brief', status: 'To do', project: 'Q1 campaign', space: 'Client Co', assignee: 'Dana' }
  );

  // Deleting a space removes its projects and tasks.
  db.prepare('DELETE FROM spaces WHERE id = ?').run(spaceId);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM tasks').get().n, 0);
});

test('constraints reject bad data', () => {
  const db = openDatabase(':memory:');
  assert.throws(() =>
    db.prepare("INSERT INTO users (id, username, password_hash, role_id) VALUES ('u', 'x', 'h', 'no_such_role')").run()
  );
  assert.throws(() => db.prepare("INSERT INTO account (id, business_name) VALUES (2, 'Second')").run());
});

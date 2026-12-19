import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/main/db/index.js';
import { setupOwner } from '../src/main/services/auth.js';
import { createSpace } from '../src/main/services/workspace.js';
import * as work from '../src/main/services/work.js';
import * as planning from '../src/main/services/planning.js';
import { buildRule, nextDate, parseRule, localToday, addDays } from '../src/main/services/recurrence.js';

async function seed() {
  const db = openDatabase(':memory:');
  const owner = (
    await setupOwner(db, {
      businessName: 'Acme Agency',
      displayName: 'Daniel Malik',
      username: 'daniel',
      password: 'correct horse',
      confirmPassword: 'correct horse'
    })
  ).id;
  const addUser = (username, role, name) => {
    const id = `u_${username}`;
    db.prepare("INSERT INTO users (id, username, password_hash, role_id) VALUES (?, ?, 'x', ?)").run(id, username, role);
    db.prepare('INSERT INTO user_profiles (user_id, display_name) VALUES (?, ?)').run(id, name);
    return id;
  };
  const sara = addUser('sara', 'role_member', 'Sara Khan');
  const space = createSpace(db, owner, { name: 'Northwind', kind: 'client' });
  const folder = work.createFolder(db, owner, { spaceId: space.id, name: 'Website' });
  const project = work.createProject(db, owner, { folderId: folder.id, name: 'Website refresh' });
  const other = work.createProject(db, owner, { spaceId: space.id, name: 'SEO retainer' });
  const statuses = db.prepare('SELECT id, name FROM statuses WHERE space_id = ? ORDER BY sort_order').all(space.id);
  const status = Object.fromEntries(statuses.map((s) => [s.name, s.id]));
  return { db, owner, sara, space, folder, project, other, status };
}

// ---------------------------------------------------------------------------
test('repeat rules: parse, build and step through dates', () => {
  assert.deepEqual(parseRule('FREQ=WEEKLY;INTERVAL=2;BYDAY=TH,MO'), { freq: 'WEEKLY', interval: 2, byDay: ['MO', 'TH'] });
  assert.equal(parseRule('FREQ=HOURLY'), null);
  assert.equal(parseRule('FREQ=DAILY;BYDAY=MO'), null);
  assert.equal(buildRule({ freq: 'monthly', interval: 1 }), 'FREQ=MONTHLY;INTERVAL=1');

  assert.equal(nextDate('FREQ=DAILY;INTERVAL=3', '2026-12-30'), '2027-01-02');
  assert.equal(nextDate('FREQ=WEEKLY;INTERVAL=1', '2026-12-19'), '2026-12-26');
  // 2026-12-21 is a Monday.
  assert.equal(nextDate('FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE', '2026-12-21'), '2026-12-23');
  assert.equal(nextDate('FREQ=WEEKLY;INTERVAL=1;BYDAY=MO,WE', '2026-12-23'), '2026-12-28');
  assert.equal(nextDate('FREQ=WEEKLY;INTERVAL=2;BYDAY=MO', '2026-12-21'), '2027-01-04');
  // Month ends clamp, then return to the original day.
  assert.equal(nextDate('FREQ=MONTHLY;INTERVAL=1', '2027-01-31'), '2027-02-28');
  assert.equal(nextDate('FREQ=MONTHLY;INTERVAL=1', '2027-02-28', 31), '2027-03-31');
  assert.equal(nextDate('FREQ=YEARLY;INTERVAL=1', '2028-02-29'), '2029-02-28');
});

test('dependencies: waiting on, blocking, loops and unblock notices', async () => {
  const { db, owner, sara, project, status } = await seed();
  const design = work.createTask(db, owner, { projectId: project.id, title: 'Design' }).id;
  const build = work.createTask(db, owner, { projectId: project.id, title: 'Build' }).id;
  const launch = work.createTask(db, owner, { projectId: project.id, title: 'Launch' }).id;
  work.updateTask(db, owner, launch, { assigneeIds: [sara] });

  let deps = planning.addDependency(db, owner, build, design, 'waiting_on');
  assert.deepEqual(deps.waitingOn.map((t) => t.title), ['Design']);
  deps = planning.addDependency(db, owner, build, launch, 'blocking');
  assert.deepEqual(deps.blocking.map((t) => t.title), ['Launch']);
  assert.throws(() => planning.addDependency(db, owner, launch, design, 'blocking'), /loop/);
  assert.throws(() => planning.addDependency(db, owner, design, build, 'relates_to'), /already linked/);
  assert.throws(() => planning.addDependency(db, owner, design, design, 'waiting_on'), /itself/);

  const view = work.getWork(db, owner, { type: 'project', id: project.id });
  assert.equal(view.dependencies.length, 2);
  assert.equal(view.tasks.find((t) => t.id === launch).waitingOn, 1);
  assert.deepEqual(
    planning.dependencyChoices(db, owner, build, 'lau').map((t) => t.title),
    ['Launch']
  );

  // Finishing Build frees Launch, and Sara (assigned to Launch) hears about it.
  work.updateTask(db, owner, design, { statusId: status.Done });
  work.updateTask(db, owner, build, { statusId: status.Done });
  const note = db.prepare("SELECT title FROM notifications WHERE user_id = ? AND type = 'dependency_unblocked'").get(sara);
  assert.equal(note.title, 'Launch is ready to start');

  deps = planning.removeDependency(db, owner, launch, build);
  assert.equal(deps.waitingOn.length, 0);
});

test('custom fields: locations, every type and values on tasks', async () => {
  const { db, owner, sara, space, folder, project, other } = await seed();
  const budget = planning.createField(db, owner, { location: { type: 'space', id: space.id }, name: 'Budget', type: 'money', settings: { currency: 'eur' } });
  assert.equal(budget.settings.currency, 'EUR');
  const channel = planning.createField(db, owner, {
    location: { type: 'folder', id: folder.id },
    name: 'Channel',
    type: 'dropdown',
    options: [{ label: 'Email', color: 'blue' }, { label: 'Social', color: 'purple' }]
  });
  const seo = planning.createField(db, owner, { location: { type: 'project', id: other.id }, name: 'Keyword', type: 'text' });
  assert.throws(
    () => planning.createField(db, owner, { location: { type: 'space', id: space.id }, name: 'Empty', type: 'labels', options: [] }),
    /at least one option/
  );
  assert.throws(() => planning.createField(db, sara, { location: { type: 'space', id: space.id }, name: 'X', type: 'text' }), /cannot create/);

  // Project in the folder sees space + folder fields; the SEO project sees space + its own.
  assert.deepEqual(planning.fieldsForProject(db, project.id).map((f) => f.name), ['Budget', 'Channel']);
  assert.deepEqual(planning.fieldsForProject(db, other.id).map((f) => f.name), ['Budget', 'Keyword']);
  // A space view shows every field used inside it.
  assert.equal(work.getWork(db, owner, { type: 'space', id: space.id }).fields.length, 3);

  const task = work.createTask(db, owner, { projectId: project.id, title: 'Newsletter' }).id;
  let fields = planning.setFieldValue(db, owner, task, budget.id, '1,250.50');
  assert.equal(fields.find((f) => f.id === budget.id).value, 1250.5);
  fields = planning.setFieldValue(db, owner, task, channel.id, channel.options[1].id);
  assert.equal(fields.find((f) => f.id === channel.id).value, channel.options[1].id);
  assert.throws(() => planning.setFieldValue(db, owner, task, seo.id, 'x'), /not used/);
  assert.throws(() => planning.setFieldValue(db, owner, task, budget.id, 'lots'), /needs a number/);

  const view = work.getWork(db, owner, { type: 'project', id: project.id });
  assert.equal(view.tasks[0].customValues[budget.id], 1250.5);

  // The other types.
  const types = {
    email: ['a@b.co', 'not-an-email'],
    url: ['example.com', 'javascript:alert(1)'],
    rating: [4, 9],
    progress: [55, 120],
    date: ['2026-12-31', '31/12/2026'],
    phone: ['+44 20 7946 0958', 'call me']
  };
  for (const [type, [good, bad]] of Object.entries(types)) {
    const f = planning.createField(db, owner, { location: { type: 'project', id: project.id }, name: type, type });
    const after = planning.setFieldValue(db, owner, task, f.id, good);
    assert.ok(after.find((x) => x.id === f.id).value !== null, type);
    assert.throws(() => planning.setFieldValue(db, owner, task, f.id, bad), undefined, type);
  }
  const people = planning.createField(db, owner, { location: { type: 'project', id: project.id }, name: 'Reviewer', type: 'user' });
  assert.deepEqual(planning.setFieldValue(db, owner, task, people.id, [sara]).find((f) => f.id === people.id).value, [sara]);
  const check = planning.createField(db, owner, { location: { type: 'project', id: project.id }, name: 'Approved', type: 'checkbox' });
  assert.equal(planning.setFieldValue(db, owner, task, check.id, true).find((f) => f.id === check.id).value, true);
  assert.equal(planning.setFieldValue(db, owner, task, check.id, false).find((f) => f.id === check.id).value, null);

  // Removing an option clears values that used it; deleting the field removes its values.
  const labels = planning.createField(db, owner, {
    location: { type: 'project', id: project.id }, name: 'Audience', type: 'labels',
    options: [{ label: 'B2B' }, { label: 'B2C' }]
  });
  planning.setFieldValue(db, owner, task, labels.id, labels.options.map((o) => o.id));
  planning.updateField(db, owner, labels.id, { options: [labels.options[0]] });
  assert.deepEqual(planning.taskFields(db, project.id, task).find((f) => f.id === labels.id).value, [labels.options[0].id]);
  planning.deleteField(db, owner, budget.id);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM task_custom_values WHERE field_id = ?').get(budget.id).n, 0);
});

test('recurring tasks: a new copy on schedule, or the same task reopened', async () => {
  const { db, owner, sara, project, status } = await seed();
  const today = localToday();
  const due = addDays(today, 2);
  const { id } = work.createTask(db, owner, { projectId: project.id, title: 'Weekly report' });
  work.updateTask(db, owner, id, { startDate: addDays(due, -1), dueDate: due, assigneeIds: [sara], tags: ['reports'] });
  const list = work.createChecklist(db, owner, id, 'Steps');
  work.addChecklistItem(db, owner, list[0].id, 'Pull numbers');
  assert.throws(() => planning.setRecurrence(db, owner, id, { freq: 'HOURLY' }), /how often/);
  const rec = planning.setRecurrence(db, owner, id, { freq: 'WEEKLY', interval: 1, mode: 'on_schedule', count: 2 });
  assert.equal(rec.freq, 'WEEKLY');

  work.updateTask(db, owner, id, { statusId: status.Done });
  const next = db.prepare("SELECT id, due_date AS due, start_date AS start, status_id AS s FROM tasks WHERE title = 'Weekly report' AND id <> ?").get(id);
  assert.equal(next.due, addDays(due, 7));
  assert.equal(next.start, addDays(due, 6));
  assert.equal(next.s, status['To do']);
  const copy = work.getTask(db, owner, next.id);
  assert.deepEqual(copy.assignees.map((a) => a.id), [sara]);
  assert.deepEqual(copy.tags.map((t) => t.name), ['reports']);
  assert.equal(copy.checklists[0].items[0].isDone, false);
  assert.equal(copy.recurrence.occurrencesLeft, 1);
  assert.equal(work.getTask(db, owner, id).recurrence, null);

  // Reuse the task instead of copying it.
  const reuse = work.createTask(db, owner, { projectId: project.id, title: 'Water plants' }).id;
  planning.setRecurrence(db, owner, reuse, { freq: 'DAILY', interval: 2, mode: 'on_complete', createNewTask: false });
  work.updateTask(db, owner, reuse, { statusId: status.Done });
  const again = work.getTask(db, owner, reuse);
  assert.equal(again.statusId, status['To do']);
  assert.equal(again.dueDate, addDays(today, 2));
  assert.equal(again.completedAt, null);

  // A series that has run out stops repeating.
  const last = work.createTask(db, owner, { projectId: project.id, title: 'One more' }).id;
  planning.setRecurrence(db, owner, last, { freq: 'DAILY', endsOn: today });
  work.updateTask(db, owner, last, { statusId: status.Done });
  assert.equal(db.prepare("SELECT COUNT(*) n FROM tasks WHERE title = 'One more'").get().n, 1);
  assert.equal(planning.getRecurrence(db, last), null);
});

test('templates: save a task or project and create new ones from it', async () => {
  const { db, owner, sara, space, project, other, status } = await seed();
  const field = planning.createField(db, owner, { location: { type: 'space', id: space.id }, name: 'Budget', type: 'money' });
  const { id } = work.createTask(db, owner, { projectId: project.id, title: 'Blog post', priority: 2 });
  work.updateTask(db, owner, id, { statusId: status['In review'], tags: ['content'] });
  work.createTask(db, owner, { parentTaskId: id, title: 'Draft' });
  work.createTask(db, owner, { parentTaskId: id, title: 'Edit' });
  planning.setFieldValue(db, owner, id, field.id, 300);
  const cl = work.createChecklist(db, owner, id, 'Publish');
  work.addChecklistItem(db, owner, cl[0].id, 'Add images');

  assert.throws(() => planning.saveTaskTemplate(db, sara, id, { name: 'Nope' }), /cannot create templates/);
  const tpl = planning.saveTaskTemplate(db, owner, id, { name: 'Blog post' });
  assert.equal(planning.listTemplates(db, owner, 'task')[0].taskCount, 3);

  const made = planning.createTaskFromTemplate(db, owner, tpl.id, { projectId: other.id, title: 'Holiday post' });
  const t = work.getTask(db, owner, made.id);
  assert.equal(t.title, 'Holiday post');
  assert.equal(t.priority, 2);
  assert.equal(t.statusId, status['In review']);
  assert.deepEqual(t.subtasks.map((s) => s.title), ['Draft', 'Edit']);
  assert.equal(t.checklists[0].items[0].text, 'Add images');
  assert.equal(t.fields.find((f) => f.id === field.id).value, 300);

  const ptpl = planning.saveProjectTemplate(db, owner, project.id, { name: 'Website launch' });
  const p = planning.createProjectFromTemplate(db, owner, ptpl.id, { spaceId: space.id, name: 'Contoso site' });
  const view = work.getWork(db, owner, { type: 'project', id: p.id });
  assert.equal(view.tasks.filter((x) => !x.parentTaskId).length, 1);
  assert.equal(view.tasks.length, 3);

  planning.renameTemplate(db, owner, tpl.id, 'Blog article');
  assert.ok(planning.deleteTemplate(db, owner, tpl.id));
  assert.equal(planning.listTemplates(db, owner, 'task').length, 0);
});

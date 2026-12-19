// Step 3, part 4: inbox, reminders, docs, automations, search, saved views and CSV.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/main/db/index.js';
import { setupOwner } from '../src/main/services/auth.js';
import { createSpace, getSidebar } from '../src/main/services/workspace.js';
import * as work from '../src/main/services/work.js';
import * as inbox from '../src/main/services/inbox.js';
import * as docs from '../src/main/services/docs.js';
import * as auto from '../src/main/services/automations.js';
import * as find from '../src/main/services/search.js';
import * as csv from '../src/main/services/transfer.js';
import { addDays, localToday } from '../src/main/services/recurrence.js';

async function seed() {
  const db = openDatabase(':memory:');
  const owner = (
    await setupOwner(db, { businessName: 'Acme', displayName: 'Daniel Malik', username: 'daniel', password: 'correct horse', confirmPassword: 'correct horse' })
  ).id;
  const addUser = (username, role, name) => {
    const id = `u_${username}`;
    db.prepare("INSERT INTO users (id, username, password_hash, role_id) VALUES (?, ?, 'x', ?)").run(id, username, role);
    db.prepare('INSERT INTO user_profiles (user_id, display_name) VALUES (?, ?)').run(id, name);
    return id;
  };
  const sara = addUser('sara', 'role_member', 'Sara Khan');
  const space = createSpace(db, owner, { name: 'Northwind', kind: 'client' });
  const project = work.createProject(db, owner, { spaceId: space.id, name: 'Website refresh' });
  const st = Object.fromEntries(db.prepare('SELECT id, name FROM statuses WHERE space_id = ?').all(space.id).map((s) => [s.name, s.id]));
  return { db, owner, sara, space, project, st };
}

test('inbox: notifications, replies, assigned comments and My Tasks', async () => {
  const { db, owner, sara, project } = await seed();
  const t = work.createTask(db, owner, { projectId: project.id, title: 'Homepage copy' }).id;
  work.updateTask(db, owner, t, { assigneeIds: [sara], dueDate: addDays(localToday(), -1) });
  work.addComment(db, owner, t, 'Can you check this @sara?');
  let list = inbox.listNotifications(db, sara);
  assert.deepEqual(list.map((n) => n.type).sort(), ['assigned', 'mentioned']);
  assert.equal(inbox.inboxCounts(db, sara).inbox, 2);
  assert.equal(getSidebar(db, sara).counts.assignedComments, 1);

  inbox.updateNotification(db, sara, list[0].id, { read: true });
  assert.equal(inbox.inboxCounts(db, sara).inbox, 1);
  inbox.bulkNotifications(db, sara, 'clear');
  assert.equal(inbox.listNotifications(db, sara).length, 0);
  assert.equal(inbox.listNotifications(db, sara, { filter: 'cleared' }).length, 2);
  assert.throws(() => inbox.updateNotification(db, owner, list[0].id, { read: true }), /no longer exists/);

  // Replies: Sara commented, then Daniel answered.
  work.addComment(db, sara, t, 'Looks good');
  work.addComment(db, owner, t, 'Thanks!');
  assert.deepEqual(inbox.listReplies(db, sara).map((r) => r.body), ['Thanks!', 'Can you check this @sara?']);

  const mentions = inbox.listAssignedComments(db, sara);
  assert.equal(mentions.length, 1);
  inbox.resolveMention(db, sara, mentions[0].id);
  assert.equal(inbox.listAssignedComments(db, sara).length, 0);
  assert.equal(inbox.listAssignedComments(db, sara, { done: true }).length, 1);

  const mine = inbox.myTasks(db, sara);
  assert.deepEqual(mine.tasks.map((x) => x.title), ['Homepage copy']);
});

test('reminders and daily due checks create notifications once', async () => {
  const { db, owner, sara, project } = await seed();
  const t = work.createTask(db, owner, { projectId: project.id, title: 'Send invoice' }).id;
  work.updateTask(db, owner, t, { assigneeIds: [sara], dueDate: localToday() });
  const late = work.createTask(db, owner, { projectId: project.id, title: 'Old task' }).id;
  work.updateTask(db, owner, late, { assigneeIds: [sara], dueDate: addDays(localToday(), -3) });
  assert.throws(() => inbox.createReminder(db, sara, { title: '', remindAt: new Date().toISOString() }), /remind you about/);
  const soon = new Date(Date.now() - 60000).toISOString();
  inbox.createReminder(db, sara, { title: 'Call the client', remindAt: soon, taskId: t });
  inbox.createReminder(db, sara, { title: 'Later', remindAt: new Date(Date.now() + 3600000).toISOString() });

  const made = inbox.runDueChecks(db);
  assert.deepEqual(made.map((n) => n.type).sort(), ['due_soon', 'overdue', 'reminder']);
  assert.equal(inbox.runDueChecks(db).length, 0, 'second run creates nothing');
  const reminders = inbox.listReminders(db, sara);
  assert.equal(reminders.length, 2);
  inbox.updateReminder(db, sara, reminders[0].id, { done: true });
  assert.equal(inbox.listReminders(db, sara).length, 1);
  assert.throws(() => inbox.deleteReminder(db, owner, reminders[1].id), /no longer exists/);
});

test('docs: create, nest, edit rights and delete', async () => {
  const { db, owner, sara, space } = await seed();
  const top = docs.createDoc(db, owner, { spaceId: space.id, title: 'Brand guide' });
  const child = docs.createDoc(db, sara, { parentId: top.id, title: 'Logo use' });
  assert.equal(child.spaceId, space.id);
  assert.deepEqual(docs.getDoc(db, owner, child.id).trail.map((d) => d.title), ['Brand guide']);
  assert.equal(docs.getDoc(db, owner, top.id).children.length, 1);
  // Sara (member) can read the owner's doc but not change it.
  assert.equal(docs.getDoc(db, sara, top.id).canEdit, false);
  assert.throws(() => docs.updateDoc(db, sara, top.id, { content: 'x' }), /not change it/);
  docs.updateDoc(db, sara, child.id, { content: '# Logo\nUse the **blue** one.' });
  const priv = docs.createDoc(db, owner, { spaceId: space.id, title: 'Secret', isPrivate: true });
  assert.equal(docs.listDocs(db, sara).docs.length, 2);
  assert.throws(() => docs.getDoc(db, sara, priv.id), /no longer exists/);
  assert.equal(find.search(db, owner, 'blue').docs[0].id, child.id);
  docs.deleteDoc(db, owner, top.id);
  assert.equal(docs.listDocs(db, owner).docs.length, 1, 'sub-pages go with their parent');
});

test('automations: status change assigns, comments and notifies; loops stop', async () => {
  const { db, owner, sara, space, project, st } = await seed();
  assert.throws(() => auto.createAutomation(db, sara, { location: { type: 'space', id: space.id } }), /cannot set up/);
  const rule = auto.createAutomation(db, owner, {
    location: { type: 'project', id: project.id },
    name: 'Review hand-off',
    trigger: 'status_changed',
    triggerConfig: { toStatusId: st['In review'] },
    actions: [
      { type: 'assign', userId: sara },
      { type: 'set_priority', priority: 2 },
      { type: 'add_tag', tag: 'review' },
      { type: 'add_comment', text: 'Ready for review' },
      { type: 'notify', to: 'assignees', message: 'please review' }
    ]
  });
  const t = work.createTask(db, owner, { projectId: project.id, title: 'Landing page' }).id;
  work.updateTask(db, owner, t, { statusId: st['In progress'] });
  assert.equal(work.getTask(db, owner, t).assignees.length, 0, 'other statuses do not match');
  const after = work.updateTask(db, owner, t, { statusId: st['In review'] });
  assert.deepEqual(after.assignees.map((a) => a.id), [sara]);
  const task = work.getTask(db, owner, t);
  assert.equal(task.priority, 2);
  assert.deepEqual(task.tags.map((g) => g.name), ['review']);
  assert.equal(task.comments.at(-1).body, 'Ready for review');
  assert.ok(inbox.listNotifications(db, sara).some((n) => n.type === 'automation' && /please review/.test(n.title)));
  const listed = auto.listAutomations(db, owner, { type: 'project', id: project.id });
  assert.equal(listed.automations[0].runCount, 1);

  // Two rules that set each other's status stop after a few rounds.
  auto.updateAutomation(db, owner, rule.id, { enabled: false });
  auto.createAutomation(db, owner, {
    location: { type: 'space', id: space.id }, name: 'A', trigger: 'status_changed',
    triggerConfig: { toStatusId: st['To do'] }, actions: [{ type: 'set_status', statusId: st['In progress'] }]
  });
  auto.createAutomation(db, owner, {
    location: { type: 'space', id: space.id }, name: 'B', trigger: 'status_changed',
    triggerConfig: { toStatusId: st['In progress'] }, actions: [{ type: 'set_status', statusId: st['To do'] }]
  });
  work.updateTask(db, owner, t, { statusId: st['To do'] });
  const skipped = db.prepare("SELECT COUNT(*) AS n FROM automation_runs WHERE status = 'skipped'").get().n;
  assert.ok(skipped >= 1);

  // Due date rules run once a day.
  auto.createAutomation(db, owner, {
    location: { type: 'space', id: space.id }, name: 'Due today', trigger: 'due_date_arrives', actions: [{ type: 'set_priority', priority: 1 }]
  });
  const due = work.createTask(db, owner, { projectId: project.id, title: 'Due one' }).id;
  work.updateTask(db, owner, due, { dueDate: localToday() });
  assert.equal(auto.runDateAutomations(db), 1);
  assert.equal(work.getTask(db, owner, due).priority, 1);
  assert.equal(auto.runDateAutomations(db), 0);
});

test('search and saved views', async () => {
  const { db, owner, sara, space, project } = await seed();
  const t = work.createTask(db, owner, { projectId: project.id, title: 'Holiday promo email' }).id;
  work.addComment(db, owner, t, 'Draft the subject lines');
  const r = find.search(db, owner, 'holi');
  assert.equal(r.tasks[0].id, t);
  assert.equal(find.search(db, owner, 'subject').comments[0].taskId, t);
  assert.equal(find.search(db, owner, 'website').projects[0].id, project.id);
  assert.equal(find.search(db, owner, 'sara').people[0].username, 'sara');
  assert.equal(find.search(db, owner, '"*()').tasks.length, 0, 'odd input is safe');

  const v = find.saveView(db, owner, { scope: { type: 'project', id: project.id }, name: 'Urgent', layout: 'board', filters: { priorities: [1], due: 'overdue', bad: 1 } });
  assert.deepEqual(v.filters, { priorities: [1], due: 'overdue' });
  assert.equal(v.layout, 'board');
  assert.equal(find.listViews(db, sara, { type: 'project', id: project.id }).length, 0, 'private by default');
  find.updateView(db, owner, v.id, { name: 'Urgent and late' });
  find.saveView(db, owner, { scope: { type: 'space', id: space.id }, name: 'Team', shared: true });
  assert.equal(find.listViews(db, sara, { type: 'space', id: space.id }).length, 1);
  find.deleteView(db, owner, v.id);
  assert.equal(find.listViews(db, owner, { type: 'project', id: project.id }).length, 0);
});

test('CSV: parse, export and import tasks', async () => {
  const { db, owner, sara, project, st } = await seed();
  assert.deepEqual(csv.parseCsv('a,b\r\n"x, y","he said ""hi"""\n'), [['a', 'b'], ['x, y', 'he said "hi"']]);
  assert.deepEqual(csv.parseCsv('a;b\n1;2'), [['a', 'b'], ['1', '2']]);

  const file = [
    'Task name,Status,Priority,Assignees,Tags,Due date,Estimate,Notes',
    'Write brief,In progress,High,sara,"copy, brief",12/31/2026,2h 30m,First draft',
    'Bad row,Nope,,,,,,',
    ',,,,,,,',
    'No such person,,Low,nobody,,,,',
    '=cmd,,,,,2026-12-01,,'
  ].join('\n');
  const preview = csv.previewImport(db, owner, project.id, file);
  assert.equal(preview.rowCount, 4);
  assert.deepEqual(preview.mapping, { title: 0, description: 7, status: 1, priority: 2, assignees: 3, tags: 4, dueDate: 5, estimate: 6 });
  assert.throws(() => csv.previewImport(db, sara, project.id, file), /cannot import/);
  const result = csv.importTasks(db, owner, project.id, file, preview.mapping, 'tasks.csv');
  assert.equal(result.created, 2);
  assert.deepEqual(result.errors.map((e) => e.row), [3, 5]);
  const work1 = work.getWork(db, owner, { type: 'project', id: project.id });
  const brief = work1.tasks.find((x) => x.title === 'Write brief');
  assert.equal(brief.statusId, st['In progress']);
  assert.equal(brief.priority, 2);
  assert.equal(brief.dueDate, '2026-12-31');
  assert.equal(brief.timeEstimateMinutes, 150);
  assert.deepEqual(brief.assignees.map((a) => a.id), [sara]);
  assert.deepEqual(brief.tags.map((g) => g.name), ['brief', 'copy']);

  const out = csv.exportTasks(db, owner, { type: 'project', id: project.id });
  assert.equal(out.rowCount, 2);
  assert.match(out.csv, /Write brief,First draft,In progress,High,sara,"brief, copy"/);
  assert.match(out.csv, /'=cmd/, 'formulas are defused');
  assert.throws(() => csv.exportTasks(db, sara, { type: 'project', id: project.id }), /cannot export/);
  assert.equal(db.prepare('SELECT COUNT(*) AS n FROM data_transfers').get().n, 2);
});

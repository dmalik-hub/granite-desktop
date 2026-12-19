import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../src/main/db/index.js';
import { setupOwner } from '../src/main/services/auth.js';
import { createSpace, getSidebar } from '../src/main/services/workspace.js';
import * as work from '../src/main/services/work.js';
import { addAttachments, attachmentPath, removeAttachment, resolveStored } from '../src/main/attachments.js';

const OWNER = {
  businessName: 'Acme Agency',
  displayName: 'Daniel Malik',
  username: 'daniel',
  password: 'correct horse',
  confirmPassword: 'correct horse'
};

/** An owner, a member and a guest, plus a space with a folder and two projects. */
async function seed() {
  const db = openDatabase(':memory:');
  const owner = await setupOwner(db, OWNER);
  const addUser = (username, role, name) => {
    const id = `u_${username}`;
    db.prepare("INSERT INTO users (id, username, password_hash, role_id) VALUES (?, ?, 'x', ?)").run(id, username, role);
    db.prepare('INSERT INTO user_profiles (user_id, display_name) VALUES (?, ?)').run(id, name);
    return id;
  };
  const sara = addUser('sara', 'role_member', 'Sara Khan');
  const guest = addUser('gus', 'role_guest', 'Gus Guest');
  const space = createSpace(db, owner.id, { name: 'Northwind', kind: 'client' });
  const folder = work.createFolder(db, owner.id, { spaceId: space.id, name: 'Website' });
  const project = work.createProject(db, owner.id, { folderId: folder.id, name: 'Website refresh' });
  const loose = work.createProject(db, owner.id, { spaceId: space.id, name: 'SEO retainer' });
  return { db, owner: owner.id, sara, guest, space, folder, project, loose };
}

test('folders and projects appear in the sidebar tree and can be renamed', async () => {
  const { db, owner, space, folder, project, loose } = await seed();
  let tree = getSidebar(db, owner).spaces[0];
  assert.equal(tree.folders[0].name, 'Website');
  assert.deepEqual(tree.folders[0].projects.map((p) => p.id), [project.id]);
  assert.deepEqual(tree.projects.map((p) => p.id), [loose.id]);

  work.renameFolder(db, owner, folder.id, 'Web');
  work.renameProject(db, owner, loose.id, 'SEO');
  work.renameSpace(db, owner, space.id, 'Northwind Ltd');
  tree = getSidebar(db, owner).spaces[0];
  assert.equal(tree.name, 'Northwind Ltd');
  assert.equal(tree.folders[0].name, 'Web');
  assert.equal(tree.projects[0].name, 'SEO');
  assert.throws(() => work.renameFolder(db, owner, folder.id, '  '), /Enter a name/);
});

test('deleting a folder removes its projects and tasks', async () => {
  const { db, owner, folder, project } = await seed();
  work.createTask(db, owner, { projectId: project.id, title: 'Homepage hero copy' });
  work.deleteFolder(db, owner, folder.id);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM projects WHERE id = ?').get(project.id).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM tasks').get().n, 0);
});

test('members cannot manage folders; guests cannot see public spaces', async () => {
  const { db, sara, guest, space, folder } = await seed();
  assert.throws(() => work.createFolder(db, sara, { spaceId: space.id, name: 'X' }), /cannot create folders/);
  assert.throws(() => work.deleteFolder(db, sara, folder.id), /cannot delete folders/);
  assert.throws(() => work.getWork(db, guest, { type: 'space', id: space.id }), /no longer exists/);
  // Members can create projects and tasks in public spaces.
  const p = work.createProject(db, sara, { spaceId: space.id, name: 'Sara’s project' });
  assert.ok(work.createTask(db, sara, { projectId: p.id, title: 'Mine' }).id);
});

test('private spaces are hidden from people who are not members', async () => {
  const { db, owner, sara } = await seed();
  const priv = createSpace(db, owner, { name: 'Finance', isPrivate: true });
  assert.throws(() => work.getWork(db, sara, { type: 'space', id: priv.id }), /no longer exists/);
  db.prepare("INSERT INTO space_members (space_id, user_id, access_level) VALUES (?, ?, 'view')").run(priv.id, sara);
  const p = work.createProject(db, owner, { spaceId: priv.id, name: 'Budget' });
  assert.equal(work.getWork(db, sara, { type: 'space', id: priv.id }).access, 'view');
  assert.throws(() => work.createTask(db, sara, { projectId: p.id, title: 'x' }), /only view/);
});

test('tasks and subtasks: create, list per scope, edit and delete', async () => {
  const { db, owner, space, folder, project, loose } = await seed();
  const t = work.createTask(db, owner, { projectId: project.id, title: 'Homepage hero copy' });
  const sub = work.createTask(db, owner, { parentTaskId: t.id, title: 'Write headline' });
  work.createTask(db, owner, { projectId: loose.id, title: 'Keyword research' });
  assert.equal(sub.projectId, project.id);
  assert.throws(() => work.createTask(db, owner, { parentTaskId: sub.id, title: 'too deep' }), /cannot have their own subtasks/);

  assert.equal(work.getWork(db, owner, { type: 'project', id: project.id }).tasks.length, 2);
  assert.equal(work.getWork(db, owner, { type: 'folder', id: folder.id }).tasks.length, 2);
  const all = work.getWork(db, owner, { type: 'space', id: space.id });
  assert.equal(all.tasks.length, 3);
  assert.equal(all.statuses.length, 4);
  assert.equal(all.tasks.find((x) => x.id === t.id).subtaskCount, 1);

  work.updateTask(db, owner, t.id, { title: 'Hero copy', description: 'Short and punchy' });
  const full = work.getTask(db, owner, t.id);
  assert.equal(full.title, 'Hero copy');
  assert.equal(full.description, 'Short and punchy');
  assert.equal(full.subtasks[0].title, 'Write headline');
  assert.equal(full.folder.name, 'Website');

  work.deleteTask(db, owner, t.id);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM tasks WHERE project_id = ?').get(project.id).n, 0, 'subtasks go too');
});

test('task details: status, priority, dates, assignees and tags', async () => {
  const { db, owner, sara, project } = await seed();
  const { id } = work.createTask(db, owner, { projectId: project.id, title: 'Q1 media plan' });
  const { statuses } = work.getTask(db, owner, id).options;
  const done = statuses.find((s) => s.category === 'done');

  let t = work.updateTask(db, owner, id, {
    statusId: done.id,
    priority: 2,
    startDate: '2026-12-01',
    dueDate: '2026-12-14',
    assigneeIds: [owner, sara],
    tags: ['Paid social', 'q1', 'Q1']
  });
  assert.equal(t.statusId, done.id);
  assert.ok(t.completedAt, 'moving to a done status completes the task');
  assert.equal(t.priority, 2);
  assert.equal(t.startDate, '2026-12-01');
  assert.deepEqual(t.assignees.map((a) => a.displayName).sort(), ['Daniel Malik', 'Sara Khan']);
  assert.deepEqual(t.tags.map((g) => g.name), ['Paid social', 'q1'], 'tags are matched without case');

  // Sara was notified about the assignment; the owner did it, so not them.
  assert.equal(db.prepare("SELECT COUNT(*) n FROM notifications WHERE user_id = ? AND type = 'assigned'").get(sara).n, 1);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM notifications WHERE user_id = ?').get(owner).n, 0);

  t = work.updateTask(db, owner, id, { statusId: statuses[0].id, priority: null, dueDate: null, assigneeIds: [], tags: [] });
  assert.equal(t.completedAt, null);
  assert.equal(t.priority, null);
  assert.equal(t.dueDate, null);
  assert.equal(t.assignees.length, 0);
  assert.equal(t.tags.length, 0);

  assert.throws(() => work.updateTask(db, owner, id, { priority: 7 }), /priority/);
  assert.throws(() => work.updateTask(db, owner, id, { dueDate: '14/12/2026' }), /2026-12-31/);
  assert.throws(() => work.updateTask(db, owner, id, { startDate: '2026-12-20', dueDate: '2026-12-10' }), /on or before/);
  const other = createSpace(db, owner, { name: 'Other' });
  const otherStatus = db.prepare('SELECT id FROM statuses WHERE space_id = ?').get(other.id).id;
  assert.throws(() => work.updateTask(db, owner, id, { statusId: otherStatus }), /this space/);
});

test('members can only edit tasks they created or are assigned to', async () => {
  const { db, owner, sara, project } = await seed();
  const { id } = work.createTask(db, owner, { projectId: project.id, title: 'Owner task' });
  assert.throws(() => work.updateTask(db, sara, id, { title: 'Nope' }), /created or are assigned/);
  work.updateTask(db, owner, id, { assigneeIds: [sara] });
  assert.equal(work.updateTask(db, sara, id, { title: 'Now I can' }).title, 'Now I can');
  assert.throws(() => work.deleteTask(db, sara, id), /only delete tasks you created/);
});

test('comments: @mentions are recorded and notify the person', async () => {
  const { db, owner, sara, project } = await seed();
  const { id } = work.createTask(db, owner, { projectId: project.id, title: 'Brand guidelines v2' });
  const comments = work.addComment(db, owner, id, 'Can you review this, @sara? cc @nobody and email a@b.com');
  assert.equal(comments.length, 1);
  assert.equal(comments[0].author, 'Daniel Malik');
  const mentions = db.prepare('SELECT user_id FROM mentions').all();
  assert.deepEqual(mentions.map((m) => m.user_id), [sara]);
  const n = db.prepare("SELECT title, body FROM notifications WHERE user_id = ? AND type = 'mentioned'").get(sara);
  assert.match(n.title, /Daniel Malik mentioned you on Brand guidelines v2/);
  assert.equal(getSidebar(db, sara).counts.inbox, 1);

  // Editing keeps one mention per person.
  work.editComment(db, owner, comments[0].id, 'Updated: @sara please check');
  assert.equal(db.prepare('SELECT COUNT(*) n FROM mentions').get().n, 1);
  assert.throws(() => work.editComment(db, sara, comments[0].id, 'hijack'), /your own/);
  assert.equal(work.deleteComment(db, owner, comments[0].id).length, 0);
});

test('checklists: add items, tick them off and see progress on the task', async () => {
  const { db, owner, project } = await seed();
  const { id } = work.createTask(db, owner, { projectId: project.id, title: 'Newsletter template QA' });
  let lists = work.createChecklist(db, owner, id, 'Before sending');
  const listId = lists[0].id;
  work.addChecklistItem(db, owner, listId, 'Check links');
  lists = work.addChecklistItem(db, owner, listId, 'Test on mobile');
  lists = work.updateChecklistItem(db, owner, lists[0].items[0].id, { isDone: true });
  assert.deepEqual(lists[0].items.map((i) => i.isDone), [true, false]);
  const row = work.getWork(db, owner, { type: 'project', id: project.id }).tasks[0];
  assert.deepEqual(row.checklist, { total: 2, done: 1 });

  lists = work.updateChecklistItem(db, owner, lists[0].items[1].id, { text: 'Test on phone' });
  assert.equal(lists[0].items[1].text, 'Test on phone');
  lists = work.deleteChecklistItem(db, owner, lists[0].items[0].id);
  assert.equal(lists[0].items.length, 1);
  lists = work.renameChecklist(db, owner, listId, 'QA');
  assert.equal(lists[0].name, 'QA');
  assert.equal(work.deleteChecklist(db, owner, listId).length, 0);
});

test('attachments are copied into the app folder and removed with the task', async () => {
  const { db, owner, project } = await seed();
  const { id } = work.createTask(db, owner, { projectId: project.id, title: 'Logo' });
  const dir = await mkdtemp(join(tmpdir(), 'granite-'));
  const root = join(dir, 'attachments');
  const source = join(dir, 'Brief.PDF');
  await writeFile(source, 'hello');

  const [attId] = await addAttachments(db, owner, root, id, [source]);
  const task = work.getTask(db, owner, id);
  assert.equal(task.attachments[0].fileName, 'Brief.PDF');
  assert.equal(task.attachments[0].mimeType, 'application/pdf');
  assert.equal(task.attachmentCount, 1);
  assert.equal((await readdir(join(root, id))).length, 1);
  assert.ok(attachmentPath(db, owner, root, attId).startsWith(root));

  await removeAttachment(db, owner, root, attId);
  assert.equal((await readdir(join(root, id))).length, 0);
  assert.throws(() => resolveStored(root, '../outside.txt'), /not in the attachments folder/);
});

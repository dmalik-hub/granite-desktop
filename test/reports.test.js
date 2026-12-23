// Client progress reports: what they count, list and leave out, and access.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/main/db/index.js';
import { setupOwner } from '../src/main/services/auth.js';
import { createSpace } from '../src/main/services/workspace.js';
import { addDays, localToday } from '../src/main/services/recurrence.js';
import * as work from '../src/main/services/work.js';
import * as people from '../src/main/services/users.js';
import * as clients from '../src/main/services/clients.js';
import * as tracking from '../src/main/services/tracking.js';
import { checkReportExport, clientReport, recordReportExport } from '../src/main/services/reports.js';

const PW = 'correct horse';
const TODAY = localToday();
const day = (n) => addDays(TODAY, n);
/** Noon local time on a day, as stored. */
const noon = (iso) => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, m - 1, d, 12).toISOString();
};

async function seed() {
  const db = openDatabase(':memory:');
  const owner = (await setupOwner(db, { businessName: 'Acme', displayName: 'Dana', username: 'dana', password: PW, confirmPassword: PW })).id;
  const user = async (username, roleId) =>
    (await people.createUser(db, owner, { displayName: username, username, roleId, password: 'temp-pass-1', confirmPassword: 'temp-pass-1' })).id;
  const client = clients.createClient(db, owner, { name: 'North & West: Ltd.' });
  const space = createSpace(db, owner, { name: 'Client work', kind: 'client', clientId: client.id });
  const site = work.createProject(db, owner, { spaceId: space.id, name: 'Website' });
  const ads = work.createProject(db, owner, { spaceId: space.id, name: 'Ads' });
  const statuses = db.prepare('SELECT id, category FROM statuses WHERE space_id = ? ORDER BY sort_order').all(space.id);
  const status = (category) => statuses.find((s) => s.category === category).id;
  const task = (projectId, title, category = 'todo', extra = {}) => {
    const t = work.createTask(db, owner, { projectId, title, statusId: status(category), dueDate: extra.dueDate, parentTaskId: extra.parentTaskId });
    if (extra.completedOn) db.prepare('UPDATE tasks SET completed_at = ? WHERE id = ?').run(noon(extra.completedOn), t.id);
    return t.id;
  };
  return { db, owner, user, client, space, site, ads, task };
}

test('lists work done in the period and all open work, and counts everything', async () => {
  const { db, owner, client, site, ads, task } = await seed();
  task(site.id, 'Before', 'done', { completedOn: day(-20) });
  task(site.id, 'First day', 'done', { completedOn: day(-10) });
  task(site.id, 'Last day', 'done', { completedOn: day(-3) });
  task(site.id, 'After', 'done', { completedOn: day(-2) });
  const parent = task(site.id, 'Late', 'in_progress', { dueDate: day(-1) });
  task(site.id, 'Sub', 'todo', { parentTaskId: parent });
  task(site.id, 'Today', 'todo', { dueDate: TODAY });
  task(ads.id, 'Ad copy');

  const r = clientReport(db, owner, client.id, { from: day(-10), to: day(-3) });
  assert.equal(r.businessName, 'Acme');
  assert.deepEqual(r.projects.map((p) => p.name), ['Ads', 'Website']);
  const web = r.projects[1];
  assert.deepEqual(web.tasks.map((t) => t.title), ['First day', 'Last day', 'Late', 'Today', 'Sub']);
  assert.deepEqual(web.tasks.map((t) => t.completedOn), [day(-10), day(-3), null, null, null]);
  assert.deepEqual(web.tasks.filter((t) => t.pastDue).map((t) => t.title), ['Late'], 'due today is not past due');
  assert.equal(web.tasks.at(-1).parentTitle, 'Late');
  assert.deepEqual(r.totals, { done: 4, inProgress: 1, toDo: 3, total: 8, pastDue: 1, doneInPeriod: 2, trackedSeconds: null });

  const one = clientReport(db, owner, client.id, { from: day(-10), to: day(-3), projectIds: [ads.id] });
  assert.deepEqual(one.projects.map((p) => p.name), ['Ads']);
  assert.equal(one.projectChoices.length, 2, 'the choices stay complete');
  assert.equal(one.totals.total, 1);
});

test('time tracked is off unless asked for, and only counts the period', async () => {
  const { db, owner, client, site, task } = await seed();
  const t = task(site.id, 'Build');
  for (const [date, duration] of [[day(-9), '5h'], [day(-5), '1h 30m'], [day(-1), '30m'], [TODAY, '3h']]) {
    tracking.addTimeEntry(db, owner, t, { date, duration });
  }
  tracking.startTimer(db, owner, t);
  const range = { from: day(-5), to: day(-1) };
  assert.equal(clientReport(db, owner, client.id, range).projects[1].trackedSeconds, null);
  assert.equal(clientReport(db, owner, client.id, { ...range, includeTime: true }).totals.trackedSeconds, 2 * 3600);
});

test('holds nothing internal: no people, priorities, comments or descriptions', async () => {
  const { db, owner, client, site, task } = await seed();
  const t = task(site.id, 'Launch');
  work.updateTask(db, owner, t, { description: 'SECRET-DESC', assigneeIds: [owner], priority: 1, tags: ['SECRET-TAG'], timeEstimateMinutes: 7777 });
  work.addComment(db, owner, t, 'SECRET-COMMENT');
  const json = JSON.stringify(clientReport(db, owner, client.id, { from: TODAY, to: TODAY, includeTime: true }));
  assert.doesNotMatch(json, /SECRET|Dana|dana|priority|7777/);
});

test('checks the dates and who is asking', async () => {
  const { db, owner, user, client, space, site } = await seed();
  const range = { from: day(-7), to: TODAY };
  assert.throws(() => clientReport(db, owner, client.id, { from: TODAY, to: day(-1) }), /on or before/);
  assert.throws(() => clientReport(db, owner, client.id, {}), /start and end date/);
  assert.throws(() => clientReport(db, owner, 'nope', range));

  const guest = await user('gus', 'role_guest');
  assert.throws(() => clientReport(db, guest, client.id, range), /cannot see clients/);
  const member = await user('mia', 'role_member');
  assert.equal(clientReport(db, member, client.id, range).projects.length, 2);
  assert.throws(() => checkReportExport(db, member, client.id, range), /cannot export/);

  db.prepare('UPDATE spaces SET is_private = 1 WHERE id = ?').run(space.id);
  const hidden = clientReport(db, member, client.id, { ...range, projectIds: [site.id] });
  assert.deepEqual([hidden.projects, hidden.projectChoices], [[], []], 'private spaces stay private');
});

test('export suggests a safe file name and is logged', async () => {
  const { db, owner, client } = await seed();
  const { fileName } = checkReportExport(db, owner, client.id, { from: '2026-12-01', to: '2026-12-23' });
  assert.equal(fileName, 'North-West-Ltd-progress-report-2026-12-01-to-2026-12-23.pdf');
  recordReportExport(db, owner, client.id, fileName);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM activity_log WHERE action = 'report_exported'").get().n, 1);
  const empty = clients.createClient(db, owner, { name: 'Empty' });
  assert.throws(() => checkReportExport(db, owner, empty.id, { from: TODAY, to: TODAY }), /no projects/);
});

// Full time tracking: typed times, billable defaults, labels, time without a
// task, the bin, estimates per assignee, capacity, approvals and reports.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import Database from '../src/main/db/sqlite.js';
import { openDatabase } from '../src/main/db/index.js';
import { migrations } from '../src/main/db/migrations/index.js';
import { migrate } from '../src/main/db/migrate.js';
import { setupOwner } from '../src/main/services/auth.js';
import { createSpace } from '../src/main/services/workspace.js';
import { addDays, localToday } from '../src/main/services/recurrence.js';
import * as work from '../src/main/services/work.js';
import * as time from '../src/main/services/time.js';
import * as sheets from '../src/main/services/timesheets.js';
import * as tracking from '../src/main/services/tracking.js';
import { exportTime } from '../src/main/services/transfer.js';
import { listNotifications, runDueChecks } from '../src/main/services/inbox.js';

const TODAY = localToday();
const LAST_WEEK = addDays(time.mondayOf(TODAY), -7);
const PW = 'correct horse';

async function seed() {
  const db = openDatabase(':memory:');
  const owner = (await setupOwner(db, { businessName: 'Acme', displayName: 'Dana', username: 'dana', password: PW, confirmPassword: PW })).id;
  const addUser = (username, role) => {
    db.prepare("INSERT INTO users (id, username, password_hash, role_id, created_at) VALUES (?, ?, 'x', ?, '2020-01-01T00:00:00.000Z')").run(username, username, `role_${role}`);
    db.prepare('INSERT INTO user_profiles (user_id, display_name) VALUES (?, ?)').run(username, username);
    return username;
  };
  const [sara, omar, mia] = [addUser('sara', 'member'), addUser('omar', 'member'), addUser('mia', 'manager')];
  const space = createSpace(db, owner, { name: 'Northwind', kind: 'client' });
  const project = work.createProject(db, owner, { spaceId: space.id, name: 'Website' });
  const task = (title, extra = {}) => work.createTask(db, owner, { projectId: project.id, title, ...extra }).id;
  return { db, owner, sara, omar, mia, space, project, task };
}
const local = (iso) => new Date(iso).toTimeString().slice(0, 5);

test('typed durations', () => {
  const cases = {
    '1h 30m': 5400, '1h30m': 5400, '45m': 2700, '1.5h': 5400, '1:30': 5400, '2:10:30': 7830, 90: 5400, '90': 5400, '30s': 30,
    '2 hours, 10 minutes, 30 seconds': 7830, '2h, 10m, 30s': 7830, '1 hour': 3600, '2 hrs 5 mins': 7500
  };
  for (const [text, seconds] of Object.entries(cases)) assert.equal(time.parseDuration(text), seconds, text);
  for (const bad of ['lots', '1:75', '-1h', '1h 30x', 'h']) assert.ok(Number.isNaN(time.parseDuration(bad)), bad);
});

test('start and end times, overnight work, and editing one part of an entry', async () => {
  const { db, owner, task } = await seed();
  const id = task('Copy');
  const day = addDays(TODAY, -3);
  let t = time.addTimeEntry(db, owner, id, { date: day, start: '09:15', end: '11:45' });
  let e = t.entries[0];
  assert.deepEqual([e.seconds, e.date, local(e.startedAt), local(e.endedAt)], [9000, day, '09:15', '11:45']);

  t = time.updateTimeEntry(db, owner, e.id, { date: addDays(day, -1) });
  e = t.entries[0];
  assert.deepEqual([e.date, local(e.startedAt), e.seconds], [addDays(day, -1), '09:15', 9000], 'a new date keeps the times');
  t = time.updateTimeEntry(db, owner, e.id, { duration: '1h' });
  assert.equal(local(t.entries[0].endedAt), '10:15');
  t = time.updateTimeEntry(db, owner, e.id, { start: '14:00' });
  assert.deepEqual([local(t.entries[0].startedAt), t.entries[0].seconds], ['14:00', 3600], 'a new start keeps the duration');

  t = time.addTimeEntry(db, owner, id, { date: day, start: '23:00', end: '01:00' });
  assert.equal(t.entries.find((x) => x.date === day).seconds, 7200);
  for (const [input, field] of [
    [{ start: '9', end: '10:00' }, 'start'], [{ start: '09:00', end: '09:00' }, 'end'], [{ start: '09:00', end: '25:00' }, 'end'],
    [{}, 'duration'], [{ duration: '1h', date: addDays(TODAY, 1) }, 'date']
  ]) {
    assert.throws(() => time.addTimeEntry(db, owner, id, input), (err) => err.field === field, JSON.stringify(input));
  }
  // Time added for today with no hours never crosses into yesterday.
  t = time.addTimeEntry(db, owner, id, { duration: '20h' });
  assert.ok(t.entries.some((x) => x.date === TODAY && x.seconds === 72000));
});

test('billable: workspace default, space override, and the choice on a timer', async () => {
  const { db, owner, sara, space, task } = await seed();
  const id = task('Copy');
  assert.equal(time.startTimer(db, owner, id).billable, false);
  assert.throws(() => time.updateTimeSettings(db, sara, { billableDefault: true }), /Only the Owner and Admins/);
  time.updateTimeSettings(db, owner, { billableDefault: true });
  assert.equal(time.startTimer(db, owner, id).billable, true);
  assert.equal(time.startTimer(db, owner, null).billable, true, 'also without a task');
  assert.equal(time.startTimer(db, owner, id, { billable: false }).billable, false, 'a choice wins over the default');
  time.updateSpaceTime(db, owner, space.id, { billableDefault: false });
  assert.equal(time.startTimer(db, owner, id).billable, false);
  assert.equal(time.addTimeEntry(db, owner, id, { duration: '1h' }).entries.find((e) => e.seconds === 3600).billable, false);
  assert.throws(() => time.updateSpaceTime(db, sara, space.id, {}), /full access/);

  time.updateSpaceTime(db, owner, space.id, { billableDefault: null, timeTracking: false });
  assert.equal(time.taskTime(db, owner, id).canTrack, false);
  assert.equal(work.getWork(db, owner, { type: 'space', id: space.id }).canTrack, false);
  assert.throws(() => time.startTimer(db, owner, id), /turned off/);
  assert.equal(time.timeTaskChoices(db, owner, 'Copy').length, 0);
});

test('timers without a task, edited while running, labeled and continued', async () => {
  const { db, owner, sara, task } = await seed();
  const id = task('Copy');
  let timer = time.startTimer(db, owner, null, { description: 'Call', labels: ['Meetings', 'meetings', 'Sales'] });
  assert.deepEqual([timer.taskId, timer.taskTitle, timer.labels], [null, null, ['Meetings', 'Sales']]);
  const start = new Date(Date.now() - 60000);
  if (time.localDate(start.toISOString()) === TODAY) {
    time.updateTimeEntry(db, owner, timer.id, { start: local(start) });
    assert.equal(local(time.currentTimer(db, owner).startedAt), local(start));
  }
  assert.throws(() => time.updateTimeEntry(db, owner, timer.id, { duration: '1h' }), /Stop the timer/);
  time.updateTimeEntry(db, owner, timer.id, { taskId: id, billable: true });
  timer = time.currentTimer(db, owner);
  assert.deepEqual([timer.taskTitle, timer.billable, timer.description], ['Copy', true, 'Call']);
  time.stopTimer(db, owner);
  const again = time.continueEntry(db, owner, timer.id);
  assert.notEqual(again.id, timer.id);
  assert.deepEqual([again.taskId, again.description, again.billable, again.labels], [id, 'Call', true, ['Meetings', 'Sales']]);
  assert.throws(() => time.continueEntry(db, sara, timer.id), /your own/);
  time.stopTimer(db, owner);

  // Deleting a label takes it off its entries.
  const label = time.listLabels(db).find((l) => l.name === 'Sales');
  time.renameLabel(db, owner, label.id, 'New business');
  assert.throws(() => time.renameLabel(db, owner, label.id, 'MEETINGS'), /already exists/);
  time.deleteLabel(db, owner, label.id);
  assert.deepEqual(time.taskTime(db, owner, id).entries[0].labels, ['Meetings']);
});

test('time for someone else needs the permission', async () => {
  const { db, owner, sara, omar, mia, task } = await seed();
  const id = task('Copy');
  assert.throws(() => time.addTimeEntry(db, sara, id, { duration: '1h', personId: omar }), /your own time/);
  const e = time.addTimeEntry(db, mia, id, { duration: '1h', personId: sara }).entries[0];
  assert.equal(e.userId, sara);
  assert.equal(time.updateTimeEntry(db, owner, e.id, { personId: omar }).entries[0].userId, omar);
  assert.throws(() => time.updateTimeEntry(db, sara, e.id, { description: 'x' }), /your own/);
});

test('deleted time can be restored, without its task if that is gone', async () => {
  const { db, owner, sara, task } = await seed();
  const id = task('Copy');
  const [a] = time.addTimeEntry(db, sara, id, { duration: '1h', labels: ['Design'], description: 'Hero' }).entries;
  time.deleteTimeEntry(db, sara, a.id);
  assert.equal(time.taskTime(db, sara, id).totalSeconds, 0);
  assert.deepEqual(time.listDeletedTime(db, sara).map((d) => [d.taskTitle, d.seconds]), [['Copy', 3600]]);
  assert.equal(time.restoreTimeEntry(db, sara, a.id).length, 0);
  assert.deepEqual([time.taskTime(db, sara, id).entries[0].labels, time.taskTime(db, sara, id).entries[0].description], [['Design'], 'Hero']);

  time.deleteTimeEntries(db, owner, [a.id]);
  assert.equal(time.listDeletedTime(db, 'omar').length, 0, 'others don’t see it');
  work.deleteTask(db, owner, id);
  time.restoreTimeEntry(db, owner, a.id);
  assert.equal(sheets.timesheet(db, sara).rows[0].title, 'No task');

  time.deleteTimeEntries(db, sara, [a.id]);
  db.prepare("UPDATE deleted_time_entries SET deleted_at = '2020-01-01T00:00:00.000Z'").run();
  assert.equal(time.listDeletedTime(db, sara).length, 0, 'gone after 30 days');
});

test('subtask time and estimates add up on the parent', async () => {
  const { db, owner, task } = await seed();
  const id = task('Page');
  const sub = work.createTask(db, owner, { parentTaskId: id, title: 'Hero' }).id;
  time.addTimeEntry(db, owner, id, { duration: '1h' });
  time.addTimeEntry(db, owner, sub, { duration: '30m' });
  work.updateTask(db, owner, id, { timeEstimateMinutes: 60 });
  work.updateTask(db, owner, sub, { timeEstimateMinutes: 90 });
  const t = time.taskTime(db, owner, id);
  assert.deepEqual([t.totalSeconds, t.withSubtasksSeconds, t.withSubtasksEstimate], [3600, 5400, 150]);
  assert.deepEqual(t.subtasks.map((s) => [s.title, s.seconds]), [['Hero', 1800]]);
});

test('estimates per assignee: even split, own values, and back to even', async () => {
  const { db, owner, sara, omar, task } = await seed();
  const id = task('Copy');
  const minutes = () => time.assigneeEstimates(db, id).map((s) => s.minutes);
  work.updateTask(db, owner, id, { assigneeIds: [sara, omar], timeEstimateMinutes: 61 });
  assert.deepEqual(minutes(), [31, 30]);
  const t = time.setAssigneeEstimate(db, owner, id, omar, 120);
  assert.equal(t.estimateMinutes, 151);
  work.updateTask(db, owner, id, { title: 'Copy 2', assigneeIds: [sara, omar] });
  assert.deepEqual(Object.fromEntries(time.assigneeEstimates(db, id).map((s) => [s.userId, s.minutes])), { sara: 31, omar: 120 }, 'kept when nobody changed');
  assert.throws(() => work.updateTask(db, owner, id, { timeEstimateMinutes: 5, startDate: '2026-02-02', dueDate: '2026-02-01' }), /start date/);
  assert.equal(minutes().reduce((a, b) => a + b), 151, 'a refused change leaves the split alone');
  work.updateTask(db, owner, id, { timeEstimateMinutes: 60 });
  assert.deepEqual(minutes(), [30, 30]);
  assert.throws(() => time.setAssigneeEstimate(db, owner, id, owner, 5), /not assigned/);
});

test('capacity: 40 hours by default, per day, and none on days off', async () => {
  const { db, owner, sara, omar } = await seed();
  assert.equal(sheets.timesheet(db, sara, { weekStart: LAST_WEEK }).capacitySeconds, 40 * 3600);
  time.setCapacity(db, sara, sara, [360, 360, 360, 360, 0, 0, 0]);
  assert.throws(() => time.setCapacity(db, sara, omar, [0]), /Only the Owner and Admins/);
  assert.throws(() => time.setCapacity(db, owner, sara, [1441]), (e) => e.field === 'day0');
  time.addDayOff(db, owner, { day: LAST_WEEK, name: 'Holiday' });
  const s = sheets.timesheet(db, sara, { weekStart: LAST_WEEK });
  assert.deepEqual([s.capacitySeconds, s.capacity[0], s.daysOff[0]], [18 * 3600, 0, 'Holiday']);
});

test('timesheet filters and who can open whose', async () => {
  const { db, owner, sara, omar, task } = await seed();
  const id = task('Copy');
  time.addTimeEntry(db, sara, id, { date: LAST_WEEK, duration: '2h', billable: true, labels: ['Design'] });
  time.addTimeEntry(db, sara, null, { date: LAST_WEEK, duration: '30m' });
  const get = (f) => sheets.timesheet(db, sara, { weekStart: addDays(LAST_WEEK, 3), ...f });
  assert.deepEqual([get().totalSeconds, get().billableSeconds, get().dayBillable[0]], [9000, 7200, 7200]);
  assert.equal(get({ billable: 'nonbillable' }).totalSeconds, 1800);
  assert.equal(get({ labels: ['Design'] }).rows.length, 1);
  assert.equal(get({ minSeconds: 3600 }).entries.length, 1);
  assert.throws(() => sheets.timesheet(db, omar, { personId: sara }), /only see your own/);
  assert.throws(() => sheets.teamTimesheets(db, omar, {}), /only see your own/);
  time.setSubmitter(db, owner, sara, [omar]);
  assert.equal(sheets.timesheet(db, omar, { personId: sara, weekStart: LAST_WEEK }).totalSeconds, 9000, 'an approver can');
  assert.deepEqual(sheets.teamTimesheets(db, omar, { weekStart: LAST_WEEK }).people.map((p) => [p.id, p.totalSeconds]), [['omar', 0], ['sara', 9000]]);
});

test('approvals: submit locks the week, review, changes, withdraw and access', async () => {
  const { db, owner, sara, omar, mia, task } = await seed();
  const id = task('Copy');
  const [e] = time.addTimeEntry(db, sara, id, { date: LAST_WEEK, duration: '2h' }).entries;
  assert.throws(() => sheets.submitTimesheet(db, sara, LAST_WEEK), /turned off/);
  time.updateTimeSettings(db, owner, { approvals: { enabled: true } });
  time.setSubmitter(db, owner, sara, [omar]);

  let s = sheets.submitTimesheet(db, sara, LAST_WEEK, 'All in');
  assert.deepEqual([s.status, s.canWithdraw, s.comments[0].body], ['pending', true, 'All in']);
  assert.equal(listNotifications(db, omar)[0].entityId, `sara|${LAST_WEEK}`);
  assert.equal(listNotifications(db, owner).length, 0, 'only the approver hears about it');
  assert.throws(() => sheets.submitTimesheet(db, sara, LAST_WEEK), /already/);
  for (const change of [
    () => time.updateTimeEntry(db, sara, e.id, { description: 'x' }),
    () => time.deleteTimeEntry(db, sara, e.id),
    () => time.addTimeEntry(db, sara, id, { date: LAST_WEEK, duration: '1h' }),
    () => time.updateTimeEntry(db, mia, e.id, { description: 'x' })
  ]) assert.throws(change, /has been submitted/);
  assert.equal(time.taskTime(db, sara, id).entries[0].locked, 'submitted');
  const later = time.addTimeEntry(db, sara, id, { date: TODAY, duration: '1m' }).entries[0];
  assert.throws(() => time.updateTimeEntry(db, sara, later.id, { date: LAST_WEEK }), /has been submitted/, 'nor moved in');
  time.updateTimeEntry(db, owner, e.id, { description: 'Checked' });

  assert.throws(() => sheets.reviewTimesheets(db, mia, [s.id], 'approve'), /do not approve/);
  assert.throws(() => sheets.commentTimesheet(db, mia, s.id, 'hi'), /approvers/);
  assert.equal(sheets.listApprovals(db, mia).sheets.length, 0);
  assert.equal(sheets.listApprovals(db, omar, { status: 'pending' }).sheets[0].totalSeconds, 7200);
  sheets.reviewTimesheets(db, omar, [s.id], 'request_changes', 'Add Friday');
  assert.equal(listNotifications(db, sara)[0].body, 'Add Friday');
  time.updateTimeEntry(db, sara, e.id, { duration: '3h' });
  sheets.submitTimesheet(db, sara, LAST_WEEK);
  s = sheets.withdrawTimesheet(db, sara, LAST_WEEK);
  assert.deepEqual([s.status, s.canSubmit, s.comments.length], [null, true, 2], 'withdrawing keeps the comments');
  sheets.submitTimesheet(db, sara, LAST_WEEK);
  sheets.reviewTimesheets(db, owner, [s.id], 'approve');
  assert.throws(() => sheets.withdrawTimesheet(db, sara, LAST_WEEK), /not been reviewed/);
  assert.throws(() => sheets.reviewTimesheets(db, omar, [s.id], 'approve'), /already been reviewed/);
  assert.equal(sheets.commentTimesheet(db, sara, s.id, 'Thanks').comments.length, 3);
  sheets.reviewTimesheets(db, omar, [s.id], 'request_changes');
  assert.equal(sheets.timesheet(db, sara, { weekStart: LAST_WEEK }).approval.status, 'changes', 'an approver can reopen it');

  time.startTimer(db, sara, id);
  assert.throws(() => sheets.submitTimesheet(db, sara, TODAY), /Stop your timer/);
  time.stopTimer(db, sara);
  sheets.submitTimesheet(db, sara, TODAY);
  assert.throws(() => time.startTimer(db, sara, id), /has been submitted/);
  time.updateTimeSettings(db, owner, { approvals: { enabled: false } });
  time.startTimer(db, sara, id);
});

test('deadline reminders: once before and once after, not when submitted', async () => {
  const { db, owner, sara, omar } = await seed();
  const settings = { enabled: true, weekday: 0, time: '10:00', hoursBefore: 2, hoursAfter: 1 };
  const deadline = sheets.deadlineOf('2026-12-14', settings);
  assert.deepEqual([localToday(deadline), deadline.getHours()], ['2026-12-21', 10], 'Monday is after the week');
  assert.equal(localToday(sheets.deadlineOf('2026-12-14', { weekday: 4, time: '17:00' })), '2026-12-18', 'Friday is in it');

  time.updateTimeSettings(db, owner, { approvals: settings });
  time.setSubmitter(db, owner, sara, []);
  time.setSubmitter(db, owner, omar, []);
  db.prepare("INSERT INTO timesheets (id, user_id, week_start) VALUES ('t', 'omar', '2026-12-14')").run();
  const run = (hours) => runDueChecks(db, new Date(deadline.getTime() + hours * 3600000)).map((n) => [n.userId, n.title]);
  assert.deepEqual(run(-3), []);
  assert.deepEqual(run(-1), [['sara', 'Submit your timesheet for the week of Dec 14']]);
  assert.deepEqual(run(-0.5), []);
  assert.deepEqual(run(0.5), []);
  assert.deepEqual(run(2), [['sara', 'Your timesheet for the week of Dec 14 is late']]);
  assert.deepEqual(run(3), []);
});

test('report: groups, filters, estimates and what each role sees', async () => {
  const { db, owner, sara, omar, space, task } = await seed();
  const [a, b] = [task('A'), task('B')];
  work.updateTask(db, owner, a, { assigneeIds: [sara, omar], timeEstimateMinutes: 120 });
  time.addTimeEntry(db, sara, a, { date: LAST_WEEK, duration: '1h', billable: true, labels: ['Design', 'Web'] });
  time.addTimeEntry(db, omar, a, { date: LAST_WEEK, duration: '2h' });
  time.addTimeEntry(db, omar, b, { date: LAST_WEEK, duration: '30m', billable: true });
  time.addTimeEntry(db, omar, null, { date: LAST_WEEK, duration: '15m' });
  const report = (user, o) => time.timeReport(db, user, { from: LAST_WEEK, to: TODAY, ...o });
  let r = report(owner, { groupBy: 'person', groupBy2: 'task' });
  assert.deepEqual(r.total, { tasks: 2, estimateMinutes: 120, seconds: 13500, billableSeconds: 5400 });
  assert.deepEqual(r.rows.map((x) => [x.name, x.seconds, x.estimateMinutes]), [['omar', 9900, 60], ['sara', 3600, 60]]);
  assert.deepEqual(r.rows[0].rows.map((x) => x.name), ['A', 'B', 'No task']);
  r = report(owner, { groupBy: 'label' });
  assert.deepEqual(r.rows.map((x) => [x.name, x.seconds]), [['No label', 9900], ['Design', 3600], ['Web', 3600]]);
  assert.equal(r.total.seconds, 13500, 'the total counts an entry once');
  assert.equal(report(owner, { groupBy: 'space', billable: 'billable' }).total.seconds, 5400);
  assert.equal(report(owner, { groupBy: 'folder', spaceId: space.id }).rows[0].name, 'No folder');
  assert.equal(report(owner, { statuses: ['approved'] }).rows.length, 0);
  assert.equal(report(sara, {}).total.seconds, 3600, 'members see their own');

  const csv = exportTime(db, owner, { from: LAST_WEEK, to: TODAY, billable: 'billable' });
  assert.equal(csv.rowCount, 2);
  assert.match(csv.csv, /"?Design, Web"?/);

  const [dash] = tracking.listDashboards(db, owner);
  const added = tracking.addWidget(db, owner, dash.id, { type: 'time_report', title: 'Billable', config: { groupBy: 'project', billable: 'billable' } });
  assert.equal(added.widgets.at(-1).report.groupBy, 'project');
  assert.throws(() => tracking.addWidget(db, owner, dash.id, { type: 'time_report', title: 'X', config: {} }), (e) => e.field === 'groupBy');
});

test('upgrading keeps time entries, invoice links and widgets', () => {
  const db = new Database(':memory:');
  db.pragma('foreign_keys = ON');
  migrate(db, migrations.filter((m) => m.version <= 10));
  db.exec(`
    INSERT INTO users (id, username, password_hash, role_id) VALUES ('u', 'u', 'x', 'role_owner');
    INSERT INTO spaces (id, name) VALUES ('s', 'S');
    INSERT INTO projects (id, space_id, name) VALUES ('p', 's', 'P');
    INSERT INTO statuses (id, space_id, name, color, category) VALUES ('st', 's', 'To do', '#000', 'todo');
    INSERT INTO tasks (id, project_id, status_id, title) VALUES ('t', 'p', 'st', 'T');
    INSERT INTO clients (id, name) VALUES ('c', 'C');
    INSERT INTO invoices (id, client_id, currency) VALUES ('i', 'c', 'USD');
    INSERT INTO invoice_lines (id, invoice_id, description, quantity, unit_price, amount) VALUES ('l', 'i', 'D', 100, 100, 100);
    INSERT INTO time_entries (id, task_id, user_id, started_at, ended_at, duration_seconds, description, is_billable, invoice_line_id)
      VALUES ('e', 't', 'u', '2026-12-01T09:00:00.000Z', '2026-12-01T10:00:00.000Z', 3600, 'Work', 1, 'l');
    INSERT INTO dashboards (id, name) VALUES ('d', 'D');
    INSERT INTO dashboard_widgets (id, dashboard_id, type, title) VALUES ('w', 'd', 'number', 'Open');
  `);
  const before = db.prepare('SELECT * FROM time_entries').get();
  migrate(db);
  assert.deepEqual(db.prepare('SELECT * FROM time_entries').get(), before);
  assert.equal(db.prepare('SELECT title FROM dashboard_widgets').get().title, 'Open');
  assert.equal(db.pragma('foreign_key_check').length, 0);
  db.prepare("DELETE FROM invoice_lines WHERE id = 'l'").run();
  assert.equal(db.prepare('SELECT invoice_line_id AS l FROM time_entries').get().l, null);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/main/db/index.js';
import { setupOwner } from '../src/main/services/auth.js';
import { createSpace } from '../src/main/services/workspace.js';
import * as work from '../src/main/services/work.js';
import * as tracking from '../src/main/services/tracking.js';
import * as time from '../src/main/services/time.js';
import { timesheet } from '../src/main/services/timesheets.js';
import { addDays, localToday } from '../src/main/services/recurrence.js';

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
  const guest = addUser('gus', 'role_guest', 'Gus Guest');
  const space = createSpace(db, owner, { name: 'Northwind', kind: 'client' });
  const project = work.createProject(db, owner, { spaceId: space.id, name: 'Website refresh' });
  const st = Object.fromEntries(db.prepare('SELECT id, name FROM statuses WHERE space_id = ?').all(space.id).map((s) => [s.name, s.id]));
  return { db, owner, sara, guest, space, project, st };
}

test('timers: start, switch and stop; one running timer per person', async () => {
  const { db, owner, project } = await seed();
  const a = work.createTask(db, owner, { projectId: project.id, title: 'Copy' }).id;
  const b = work.createTask(db, owner, { projectId: project.id, title: 'Design' }).id;
  let timer = time.startTimer(db, owner, a);
  assert.equal(timer.taskTitle, 'Copy');
  // Back-date the running timer by 30 minutes.
  db.prepare('UPDATE time_entries SET started_at = ? WHERE ended_at IS NULL').run(new Date(Date.now() - 30 * 60000).toISOString());
  timer = time.startTimer(db, owner, b);
  assert.equal(timer.taskTitle, 'Design');
  const stopped = db.prepare('SELECT duration_seconds AS s FROM time_entries WHERE task_id = ?').get(a);
  assert.ok(stopped.s >= 1799 && stopped.s <= 1801);
  time.stopTimer(db, owner);
  assert.equal(time.currentTimer(db, owner), null);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM time_entries WHERE ended_at IS NULL').get().n, 0);
});

test('manual time, estimates and editing entries', async () => {
  const { db, owner, sara, guest, project } = await seed();
  const id = work.createTask(db, owner, { projectId: project.id, title: 'Copy' }).id;
  let t = time.addTimeEntry(db, owner, id, { date: localToday(), duration: '1h 30m', billable: true });
  assert.equal(t.totalSeconds, 5400);
  t = time.addTimeEntry(db, owner, id, { duration: '45m' });
  t = time.addTimeEntry(db, owner, id, { duration: '1:15' });
  t = time.addTimeEntry(db, owner, id, { duration: '0.5h' });
  assert.equal(t.totalSeconds, 5400 + 2700 + 4500 + 1800);
  assert.throws(() => time.addTimeEntry(db, owner, id, { duration: 'lots' }), /Enter time/);
  assert.throws(() => time.addTimeEntry(db, owner, id, { duration: '25h' }), /24 hours/);
  assert.throws(() => time.addTimeEntry(db, owner, id, { duration: '1h', date: addDays(localToday(), 2) }), /future/);
  assert.throws(() => time.startTimer(db, guest, id), /cannot track time|no longer exists/);

  const entry = t.entries.find((e) => e.seconds === 2700);
  t = time.updateTimeEntry(db, owner, entry.id, { duration: '1h', description: 'Edits', billable: true });
  assert.equal(t.entries.find((e) => e.id === entry.id).seconds, 3600);
  assert.throws(() => time.updateTimeEntry(db, sara, entry.id, { duration: '2h' }), /your own/);
  t = time.deleteTimeEntry(db, owner, entry.id);
  assert.equal(t.entries.length, 3);

  const task = work.updateTask(db, owner, id, { timeEstimateMinutes: 240 });
  assert.equal(task.timeEstimateMinutes, 240);
  assert.equal(task.time.estimateMinutes, 240);
  assert.equal(task.trackedSeconds, 5400 + 4500 + 1800);
});

test('timesheet: a week of one person’s time by task and day', async () => {
  const { db, owner, sara, project } = await seed();
  const id = work.createTask(db, owner, { projectId: project.id, title: 'Copy' }).id;
  const today = localToday();
  time.addTimeEntry(db, owner, id, { date: today, duration: '2h', billable: true });
  time.addTimeEntry(db, owner, id, { date: today, duration: '1h' });
  const week = timesheet(db, owner, {});
  assert.equal(week.weekStart, time.mondayOf(today));
  assert.equal(week.rows.length, 1);
  assert.equal(week.rows[0].days[week.days.indexOf(today)], 3 * 3600);
  assert.equal(week.totalSeconds, 3 * 3600);
  assert.equal(week.billableSeconds, 2 * 3600);
  assert.ok(week.people.length >= 2);
  assert.throws(() => timesheet(db, sara, { personId: owner }), /only see your own/);
  assert.equal(timesheet(db, sara, {}).totalSeconds, 0);
});

test('goals: number, currency, yes/no and task targets roll up to progress', async () => {
  const { db, owner, sara, project, st } = await seed();
  const t1 = work.createTask(db, owner, { projectId: project.id, title: 'Post 1' }).id;
  const t2 = work.createTask(db, owner, { projectId: project.id, title: 'Post 2' }).id;
  assert.throws(() => tracking.createGoal(db, sara, { name: 'Nope' }), /cannot create goals/);
  let goal = tracking.createGoal(db, owner, { name: 'Q4 growth', startDate: '2026-10-01', dueDate: '2026-12-31' });
  goal = tracking.addTarget(db, owner, goal.id, { name: 'New clients', kind: 'number', startValue: 0, targetValue: 8, currentValue: 6 });
  goal = tracking.addTarget(db, owner, goal.id, { name: 'Revenue', kind: 'currency', currency: 'usd', startValue: 0, targetValue: 1000, currentValue: 250 });
  goal = tracking.addTarget(db, owner, goal.id, { name: 'Rebrand live', kind: 'true_false' });
  goal = tracking.addTarget(db, owner, goal.id, { name: 'Blog posts', kind: 'tasks', taskIds: [t1, t2] });
  assert.deepEqual(goal.targets.map((t) => t.percent), [75, 25, 0, 0]);
  assert.equal(goal.percent, 25);
  assert.throws(() => tracking.addTarget(db, owner, goal.id, { name: 'X', kind: 'number', startValue: 5, targetValue: 5 }), /differ/);

  work.updateTask(db, owner, t1, { statusId: st.Done });
  goal = tracking.updateTarget(db, owner, goal.targets[2].id, { currentValue: true });
  goal = tracking.getGoal(db, owner, goal.id);
  assert.deepEqual(goal.targets.map((t) => t.percent), [75, 25, 100, 50]);
  assert.equal(goal.targets[3].taskDone, 1);
  assert.deepEqual(goal.targets[3].tasks.map((k) => [k.title, k.done]), [['Post 1', true], ['Post 2', false]]);
  const choices = tracking.goalTaskChoices(db, owner, 'Post 2', [t1]);
  assert.deepEqual(choices.map((c) => c.title), ['Post 1', 'Post 2']);
  assert.equal(goal.percent, 63);
  assert.equal(tracking.listGoals(db, sara).length, 1);
  assert.throws(() => tracking.updateGoal(db, sara, goal.id, { name: 'Mine' }), /owner or a manager/);

  const priv = tracking.createGoal(db, owner, { name: 'Secret', isPrivate: true });
  assert.equal(tracking.listGoals(db, sara).length, 1);
  assert.throws(() => tracking.getGoal(db, sara, priv.id), /no longer exists/);
  goal = tracking.deleteTarget(db, owner, goal.targets[0].id);
  assert.equal(goal.targets.length, 3);
  assert.ok(tracking.deleteGoal(db, owner, goal.id));
});

test('dashboard: default widgets and the numbers behind them', async () => {
  const { db, owner, sara, project, st } = await seed();
  const today = localToday();
  const late = work.createTask(db, owner, { projectId: project.id, title: 'Late one', priority: 1 }).id;
  work.updateTask(db, owner, late, { dueDate: addDays(today, -3), assigneeIds: [sara] });
  const soon = work.createTask(db, owner, { projectId: project.id, title: 'This week' }).id;
  work.updateTask(db, owner, soon, { dueDate: today, assigneeIds: [sara, owner], timeEstimateMinutes: 600 });
  const done = work.createTask(db, owner, { projectId: project.id, title: 'Done' }).id;
  work.updateTask(db, owner, done, { statusId: st.Done });
  time.addTimeEntry(db, owner, soon, { duration: '2h', billable: true });
  time.addTimeEntry(db, owner, soon, { duration: '1h' });

  const [dash] = tracking.listDashboards(db, owner);
  assert.equal(dash.name, 'Agency overview');
  assert.equal(dash.widgetCount, 10);
  const view = tracking.getDashboard(db, owner, dash.id, { range: 'month' });
  const s = view.data.stats;
  assert.equal(s.open.value, 2);
  assert.equal(s.overdue.value, 1);
  assert.equal(s.completed.value, 1);
  assert.equal(s.time.seconds, 3 * 3600);
  assert.equal(s.time.billableSeconds, 2 * 3600);
  assert.equal(view.data.byStatus.find((x) => x.name === 'To do').count, 2);
  assert.equal(view.data.overdue[0].title, 'Late one');
  assert.equal(view.data.overdue[0].assignee, 'Sara Khan');
  assert.equal(view.data.timeByDay.at(-1).billable, 7200);
  assert.equal(view.data.workload.find((w) => w.id === sara).hours, 5);
  assert.ok(view.data.activity.some((a) => a.verb === 'completed' && a.title === 'Done'));

  // Widgets can be added, moved and removed; a member cannot edit someone else's shared dashboard.
  const added = tracking.addWidget(db, owner, dash.id, { type: 'number', title: 'Overdue again', config: { metric: 'overdue' } });
  assert.equal(added.widgets.at(-1).title, 'Overdue again');
  tracking.moveWidget(db, owner, added.widgets.at(-1).id, -1);
  const moved = tracking.getDashboard(db, owner, dash.id);
  assert.equal(moved.widgets.at(-2).title, 'Overdue again');
  tracking.removeWidget(db, owner, added.widgets.at(-1).id);
  assert.equal(tracking.getDashboard(db, owner, dash.id).widgets.length, 10);
  tracking.updateDashboard(db, owner, dash.id, { shared: true });
  assert.throws(() => tracking.removeWidget(db, sara, moved.widgets[0].id), /Only the person/);

  // Periods.
  assert.deepEqual(tracking.periodRange('month', '2026-12-19'), { start: '2026-12-01', end: '2026-12-31', prevStart: '2026-10-31', prevEnd: '2026-11-30' });
  assert.equal(tracking.periodRange('quarter', '2026-11-05').start, '2026-10-01');
  assert.equal(tracking.periodRange('week', '2026-12-19').start, '2026-12-14');
});

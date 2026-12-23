// Weekly timesheets: one person's week, everyone's weeks, and approvals
// (submit, withdraw, approve, ask for changes, comments, reminders).
// A submitted or approved week is locked in time.js.
import { randomUUID } from 'node:crypto';
import { AuthError, hasPermission } from './auth.js';
import { notFound } from './work.js';
import { addDays, isIsoDate, localToday } from './recurrence.js';
import { activePeople, approvalSettings, capacityOn, getCapacity, localDate, mondayOf, personEntries, personName, weekLocked } from './time.js';

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";
const STATUSES = ['pending', 'changes', 'approved'];

const weekOf = (weekStart) => mondayOf(isIsoDate(weekStart) ? weekStart : localToday());
const daysOf = (start) => Array.from({ length: 7 }, (_, i) => addDays(start, i));
const total = (list) => list.reduce((n, x) => n + x, 0);

// ---------------------------------------------------------------------------
// Access
// ---------------------------------------------------------------------------
/** People whose timesheets the user approves. The Owner and Admins can approve anyone's. */
const approves = (db, userId, personId) =>
  hasPermission(db, userId, 'time.manage') ||
  !!db.prepare('SELECT 1 FROM timesheet_approvers WHERE user_id = ? AND approver_id = ?').get(personId, userId);

const canSee = (db, userId, personId) =>
  personId === userId || hasPermission(db, userId, 'time.view_all') || approves(db, userId, personId);

/** Other people whose timesheets the user can open. */
function visiblePeople(db, userId) {
  const people = activePeople(db);
  if (hasPermission(db, userId, 'time.view_all')) return people;
  return people.filter((p) => p.id === userId || approves(db, userId, p.id));
}

/** Which timesheet pages the user has: other people's weeks, and approvals. */
export function timesheetPages(db, userId) {
  const reviews = hasPermission(db, userId, 'time.manage') || !!db.prepare('SELECT 1 FROM timesheet_approvers WHERE approver_id = ?').get(userId);
  return { team: reviews || hasPermission(db, userId, 'time.view_all'), review: reviews && approvalSettings(db).enabled };
}

// ---------------------------------------------------------------------------
// One week
// ---------------------------------------------------------------------------
/** 'withdrawn' only keeps a week's comments: to everyone it is not submitted. */
const statusOf = (sheet) => (!sheet || sheet.status === 'withdrawn' ? null : sheet.status);

const sheetRow = (db, personId, weekStart) => db.prepare('SELECT * FROM timesheets WHERE user_id = ? AND week_start = ?').get(personId, weekStart);

function shapeSheet(db, userId, personId, weekStart) {
  const settings = approvalSettings(db);
  const s = sheetRow(db, personId, weekStart);
  const status = statusOf(s);
  const mine = personId === userId;
  const reviewer = approves(db, userId, personId);
  return {
    enabled: settings.enabled,
    id: s?.id ?? null,
    status,
    submittedAt: status ? s.submitted_at : null,
    reviewedAt: s?.reviewed_at ?? null,
    reviewedBy: s?.reviewed_by ? personName(db, s.reviewed_by) : null,
    canSubmit: settings.enabled && mine && (!status || status === 'changes') && weekStart <= localToday(),
    canWithdraw: settings.enabled && mine && s?.status === 'pending',
    canApprove: settings.enabled && reviewer && s?.status === 'pending',
    canRequestChanges: settings.enabled && reviewer && ['pending', 'approved'].includes(s?.status),
    comments: s
      ? db
          .prepare('SELECT id, user_id AS userId, body, created_at AS createdAt FROM timesheet_comments WHERE timesheet_id = ? ORDER BY created_at, rowid')
          .all(s.id)
          .map((c) => ({ ...c, who: c.userId ? personName(db, c.userId) : 'Someone' }))
      : []
  };
}

/**
 * A week of time for one person: rows per task with seconds per day, and
 * every entry. weekStart is any date in the week. filters: { billable:
 * 'all' | 'billable' | 'nonbillable', labels: [names], minSeconds (per task) }.
 */
export function timesheet(db, userId, { weekStart, personId, ...filters } = {}) {
  const who = personId || userId;
  if (!canSee(db, userId, who)) throw new AuthError('Your role can only see your own timesheet.');
  const start = weekOf(weekStart);
  const days = daysOf(start);
  const labels = Array.isArray(filters.labels) ? filters.labels : [];
  const entries = personEntries(db, userId, who, start, days[6]).filter(
    (e) =>
      (filters.billable === 'billable' ? e.billable : filters.billable === 'nonbillable' ? !e.billable : true) &&
      (!labels.length || e.labels.some((l) => labels.includes(l)))
  );
  const byTask = new Map();
  for (const e of entries) {
    const key = e.taskId ?? '';
    if (!byTask.has(key)) {
      byTask.set(key, {
        taskId: e.taskId, title: e.taskTitle ?? 'No task', projectId: e.projectId, projectName: e.projectName, spaceName: e.spaceName,
        days: Array(7).fill(0), total: 0, billableSeconds: 0, firstAdded: e.startedAt, entries: []
      });
    }
    const row = byTask.get(key);
    row.days[days.indexOf(e.date)] += e.seconds;
    row.total += e.seconds;
    if (e.billable) row.billableSeconds += e.seconds;
    row.firstAdded = e.startedAt; // entries come newest first
    row.entries.push(e);
  }
  const rows = [...byTask.values()].filter((r) => r.total >= (filters.minSeconds || 0)).sort((a, b) => a.firstAdded.localeCompare(b.firstAdded));
  const shown = rows.flatMap((r) => r.entries).sort((a, b) => b.startedAt.localeCompare(a.startedAt));
  const dayTotals = days.map((_, i) => total(rows.map((r) => r.days[i])));
  const capacity = capacityOn(db, who, days);
  const off = db.prepare('SELECT name FROM days_off WHERE day = ?');
  return {
    weekStart: start,
    days,
    personId: who,
    personName: personName(db, who),
    rows,
    entries: shown,
    dayTotals,
    dayBillable: days.map((d) => total(shown.filter((e) => e.billable && e.date === d).map((e) => e.seconds))),
    totalSeconds: total(dayTotals),
    billableSeconds: total(rows.map((r) => r.billableSeconds)),
    capacity,
    capacitySeconds: total(capacity),
    weeklyCapacity: getCapacity(db, who),
    daysOff: days.map((d) => off.get(d)?.name ?? null),
    people: visiblePeople(db, userId),
    canTrack: hasPermission(db, userId, 'time.track') && (who === userId || hasPermission(db, userId, 'time.view_all')),
    locked: weekLocked(db, userId, who, start),
    canSetCapacity: who === userId || hasPermission(db, userId, 'time.manage'),
    approval: shapeSheet(db, userId, who, start)
  };
}

/** Everyone's week, one row per person: time per day, capacity and approval status. */
export function teamTimesheets(db, userId, { weekStart } = {}) {
  const start = weekOf(weekStart);
  const days = daysOf(start);
  const people = visiblePeople(db, userId);
  if (people.length === 1 && !hasPermission(db, userId, 'time.view_all')) throw new AuthError('Your role can only see your own timesheet.');
  const canSet = hasPermission(db, userId, 'time.manage');
  return {
    weekStart: start,
    days,
    approvals: approvalSettings(db).enabled,
    people: people.map((p) => {
      const entries = personEntries(db, userId, p.id, start, days[6]);
      const sum = (list) => total(list.map((e) => e.seconds));
      const capacity = capacityOn(db, p.id, days);
      return {
        ...p,
        days: days.map((d) => sum(entries.filter((e) => e.date === d))),
        totalSeconds: sum(entries),
        billableSeconds: sum(entries.filter((e) => e.billable)),
        capacity,
        capacitySeconds: total(capacity),
        weeklyCapacity: getCapacity(db, p.id),
        canSetCapacity: canSet || p.id === userId,
        status: statusOf(sheetRow(db, p.id, start))
      };
    })
  };
}

// ---------------------------------------------------------------------------
// Approvals
// ---------------------------------------------------------------------------
function requireApprovals(db) {
  if (!approvalSettings(db).enabled) throw new AuthError('Timesheet approvals are turned off.');
}

const weekName = (weekStart) =>
  new Date(`${weekStart}T00:00:00Z`).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });

/** Inbox note about a week. entity_id "person|week" lets the Inbox open the timesheet. */
function notifySheet(db, recipients, actorId, personId, weekStart, title, body = null) {
  const created = [];
  for (const id of new Set(recipients)) {
    if (!id || id === actorId) continue;
    const n = { id: randomUUID(), userId: id, type: 'system', entityType: 'timesheet', entityId: `${personId}|${weekStart}`, title, body };
    db.prepare('INSERT INTO notifications (id, user_id, actor_id, type, entity_type, entity_id, title, body) VALUES (?, ?, ?, ?, ?, ?, ?, ?)').run(
      n.id, id, actorId, n.type, n.entityType, n.entityId, title, body
    );
    created.push(n);
  }
  return created;
}

/** A person's approvers; without any, the Owner and Admins. */
function approversOf(db, personId) {
  const set = db
    .prepare("SELECT a.approver_id AS id FROM timesheet_approvers a JOIN users u ON u.id = a.approver_id WHERE a.user_id = ? AND u.status = 'active'")
    .all(personId);
  const list = set.length
    ? set
    : db
        .prepare(
          `SELECT u.id FROM users u JOIN role_permissions r ON r.role_id = u.role_id AND r.permission_key = 'time.manage' WHERE u.status = 'active'`
        )
        .all();
  return list.map((r) => r.id);
}

function addNote(db, sheetId, userId, body) {
  const text = typeof body === 'string' ? body.trim() : '';
  if (!text) return null;
  if (text.length > 2000) throw new AuthError('Keep the comment under 2,000 characters.', 'comment');
  db.prepare('INSERT INTO timesheet_comments (id, timesheet_id, user_id, body) VALUES (?, ?, ?, ?)').run(randomUUID(), sheetId, userId, text);
  return text;
}

/** Sends your week for approval, which locks its time. */
export function submitTimesheet(db, userId, weekStart, comment) {
  requireApprovals(db);
  const start = weekOf(weekStart);
  if (start > localToday()) throw new AuthError('That week has not started yet.');
  const s = sheetRow(db, userId, start);
  if (['pending', 'approved'].includes(s?.status)) throw new AuthError('This timesheet has already been submitted.');
  const running = db.prepare('SELECT started_at AS at FROM time_entries WHERE user_id = ? AND ended_at IS NULL').get(userId);
  if (running && mondayOf(localDate(running.at)) === start) throw new AuthError('Stop your timer before you submit this week.');
  db.transaction(() => {
    db.prepare(
      `INSERT INTO timesheets (id, user_id, week_start) VALUES (?, ?, ?)
       ON CONFLICT(user_id, week_start) DO UPDATE SET status = 'pending', submitted_at = ${NOW}, reviewed_by = NULL, reviewed_at = NULL`
    ).run(randomUUID(), userId, start);
    const note = addNote(db, sheetRow(db, userId, start).id, userId, comment);
    notifySheet(db, approversOf(db, userId), userId, userId, start, `${personName(db, userId)} submitted their timesheet for the week of ${weekName(start)}`, note);
  })();
  return shapeSheet(db, userId, userId, start);
}

/** Takes back a timesheet nobody has reviewed yet. */
export function withdrawTimesheet(db, userId, weekStart) {
  requireApprovals(db);
  const start = weekOf(weekStart);
  const s = sheetRow(db, userId, start);
  if (s?.status !== 'pending') throw new AuthError('Only a timesheet that has not been reviewed can be withdrawn.');
  db.prepare("UPDATE timesheets SET status = 'withdrawn' WHERE id = ?").run(s.id);
  return shapeSheet(db, userId, userId, start);
}

/** action: 'approve' submitted weeks, or 'request_changes', which also reopens approved ones. */
export function reviewTimesheets(db, userId, sheetIds, action, comment) {
  requireApprovals(db);
  if (!['approve', 'request_changes'].includes(action)) throw new AuthError('Unknown action.');
  const from = action === 'approve' ? ['pending'] : ['pending', 'approved'];
  const status = action === 'approve' ? 'approved' : 'changes';
  db.transaction(() => {
    for (const id of new Set(sheetIds)) {
      const s = db.prepare('SELECT * FROM timesheets WHERE id = ?').get(id ?? null);
      if (!s) throw notFound('timesheet');
      if (!approves(db, userId, s.user_id)) throw new AuthError('You do not approve this person’s timesheets.');
      if (!from.includes(s.status)) throw new AuthError('This timesheet has already been reviewed.');
      db.prepare(`UPDATE timesheets SET status = ?, reviewed_by = ?, reviewed_at = ${NOW} WHERE id = ?`).run(status, userId, id);
      const note = addNote(db, id, userId, comment);
      const title = `Your timesheet for the week of ${weekName(s.week_start)} ${action === 'approve' ? 'was approved' : 'needs changes'}`;
      notifySheet(db, [s.user_id], userId, s.user_id, s.week_start, title, note);
    }
  })();
  return true;
}

export function commentTimesheet(db, userId, sheetId, body) {
  requireApprovals(db);
  const s = db.prepare('SELECT * FROM timesheets WHERE id = ?').get(sheetId ?? null);
  if (!s) throw notFound('timesheet');
  if (s.user_id !== userId && !approves(db, userId, s.user_id)) throw new AuthError('Only this person and their approvers can comment.');
  db.transaction(() => {
    const note = addNote(db, s.id, userId, body);
    if (!note) throw new AuthError('Enter a comment.', 'comment');
    const others = db.prepare('SELECT DISTINCT user_id AS id FROM timesheet_comments WHERE timesheet_id = ?').all(s.id).map((r) => r.id);
    const title = `${personName(db, userId)} commented on ${s.user_id === userId ? 'their' : 'a'} timesheet for the week of ${weekName(s.week_start)}`;
    notifySheet(db, [s.user_id, ...(s.user_id === userId ? approversOf(db, s.user_id) : []), ...others], userId, s.user_id, s.week_start, title, note);
  })();
  return shapeSheet(db, userId, s.user_id, s.week_start);
}

/** Submitted timesheets the user can review. filters: { status, personId, from, to } (weeks). */
export function listApprovals(db, userId, { status, personId, from, to } = {}) {
  const all = hasPermission(db, userId, 'time.manage');
  const rows = db
    .prepare(
      `SELECT t.* FROM timesheets t WHERE t.status <> 'withdrawn' AND (? OR EXISTS (SELECT 1 FROM timesheet_approvers a WHERE a.user_id = t.user_id AND a.approver_id = ?))
        ORDER BY t.week_start DESC, t.submitted_at DESC LIMIT 500`
    )
    .all(all ? 1 : 0, userId)
    .filter((t) => (!personId || t.user_id === personId) && (!from || t.week_start >= mondayOf(from)) && (!to || t.week_start <= to));
  return {
    enabled: approvalSettings(db).enabled,
    counts: Object.fromEntries(STATUSES.map((s) => [s, rows.filter((t) => t.status === s).length])),
    people: visiblePeople(db, userId).filter((p) => approves(db, userId, p.id)),
    sheets: rows
      .filter((t) => !status || t.status === status)
      .map((t) => {
        const end = addDays(t.week_start, 6);
        const entries = personEntries(db, userId, t.user_id, t.week_start, end);
        return {
          id: t.id,
          personId: t.user_id,
          personName: personName(db, t.user_id),
          weekStart: t.week_start,
          weekEnd: end,
          status: t.status,
          submittedAt: t.submitted_at,
          reviewedAt: t.reviewed_at,
          reviewedBy: t.reviewed_by ? personName(db, t.reviewed_by) : null,
          totalSeconds: total(entries.map((e) => e.seconds)),
          billableSeconds: total(entries.filter((e) => e.billable).map((e) => e.seconds)),
          capacitySeconds: total(capacityOn(db, t.user_id, daysOf(t.week_start))),
          commentCount: db.prepare('SELECT COUNT(*) AS n FROM timesheet_comments WHERE timesheet_id = ?').get(t.id).n
        };
      })
  };
}

// ---------------------------------------------------------------------------
// Deadline reminders (called every minute by inbox.runDueChecks)
// ---------------------------------------------------------------------------
/** When a week is due: the deadline's first turn from that week's Friday on. */
export function deadlineOf(weekStart, { weekday, time }) {
  const [y, m, d] = addDays(weekStart, weekday >= 4 ? weekday : weekday + 7).split('-').map(Number);
  const [h, min] = time.split(':').map(Number);
  return new Date(y, m - 1, d, h, min);
}

/** Reminds submitters before and after the deadline, once each per week. */
export function runTimesheetReminders(db, now = new Date()) {
  const settings = approvalSettings(db);
  if (!settings.enabled) return [];
  const HOUR = 3600 * 1000;
  const thisWeek = mondayOf(localToday(now));
  const people = db
    .prepare("SELECT u.id, u.created_at AS createdAt FROM timesheet_submitters s JOIN users u ON u.id = s.user_id WHERE u.status = 'active'")
    .all();
  const created = [];
  for (const week of [addDays(thisWeek, -7), thisWeek]) {
    const due = deadlineOf(week, settings).getTime();
    const kind =
      settings.hoursBefore && now >= due - settings.hoursBefore * HOUR && now < due
        ? 'before'
        : settings.hoursAfter && now >= due + settings.hoursAfter * HOUR
          ? 'after'
          : null;
    if (!kind) continue;
    for (const p of people) {
      if (Date.parse(p.createdAt) > due || ['pending', 'approved'].includes(sheetRow(db, p.id, week)?.status)) continue;
      const added = db.prepare('INSERT OR IGNORE INTO timesheet_reminders (user_id, week_start, kind) VALUES (?, ?, ?)').run(p.id, week, kind);
      if (!added.changes) continue;
      const title = kind === 'before' ? `Submit your timesheet for the week of ${weekName(week)}` : `Your timesheet for the week of ${weekName(week)} is late`;
      created.push(...notifySheet(db, [p.id], null, p.id, week, title));
    }
  }
  return created;
}

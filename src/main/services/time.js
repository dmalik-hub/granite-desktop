// Time tracking: timers, entries, labels, estimates per assignee, capacity,
// settings and the time report. Timesheets and approvals are in timesheets.js.
// Like work.js, every function takes the signed-in user's id and checks access.
import { randomUUID } from 'node:crypto';
import { AuthError, hasPermission } from './auth.js';
import { getTaskRow, log, notFound, requirePermission, requireSpaceManage, requireTaskEdit, spaceAccess } from './work.js';
import { visibleSpaces } from './workspace.js';
import { addDays, daysBetween, isIsoDate, localToday } from './recurrence.js';

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";
const MAX_ENTRY_SECONDS = 24 * 3600;
const BIN_DAYS = 30;
const DAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

export const displayName = (alias) => `COALESCE(${alias}p.display_name, ${alias}u.username)`;
const marksOf = (list) => (list.length ? list.map(() => '?').join(',') : 'NULL');

/** Local calendar date (YYYY-MM-DD) of an ISO timestamp on this computer. */
export function localDate(iso) {
  return localToday(new Date(iso));
}

export function mondayOf(iso) {
  const d = new Date(`${iso}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return addDays(iso, -((d + 6) % 7));
}

/** Seconds of an entry; a running timer counts up to now. */
export function entrySeconds(e, now = Date.now()) {
  if (e.duration_seconds !== null && e.duration_seconds !== undefined) return e.duration_seconds;
  return Math.max(0, Math.round((now - Date.parse(e.started_at)) / 1000));
}

/** ISO timestamps that surely contain the local dates from..to; filter by localDate after. */
const wideRange = (from, to) => [`${addDays(from, -1)}T00:00:00.000Z`, `${addDays(to, 2)}T00:00:00.000Z`];

export const personName = (db, id) =>
  db.prepare(`SELECT ${displayName('')} AS name FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.id = ?`).get(id)?.name ?? null;

export const activePeople = (db) =>
  db
    .prepare(
      `SELECT u.id, ${displayName('')} AS displayName FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id
        WHERE u.status = 'active' ORDER BY displayName COLLATE NOCASE`
    )
    .all();

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
const setting = (db, key) => db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key)?.value ?? null;
const saveSetting = (db, key, value) =>
  db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, value);

export const requireManage = (db, userId) => requirePermission(db, userId, 'time.manage', 'Only the Owner and Admins can change time settings.');

// weekday: 0 = Monday. Reminders are hours before and after the deadline; 0 = none.
const APPROVALS_OFF = { enabled: false, weekday: 0, time: '10:00', hoursBefore: 24, hoursAfter: 0 };
export function approvalSettings(db) {
  return { ...APPROVALS_OFF, ...JSON.parse(setting(db, 'time.approvals') ?? '{}') };
}

export function getTimeSettings(db, userId) {
  return {
    canManage: hasPermission(db, userId, 'time.manage'),
    billableDefault: setting(db, 'time.billable_default') === '1',
    labels: listLabels(db),
    daysOff: db.prepare('SELECT day, name FROM days_off ORDER BY day').all(),
    approvals: approvalSettings(db),
    submitters: db
      .prepare(`SELECT s.user_id AS id, ${displayName('')} AS displayName FROM timesheet_submitters s JOIN users u ON u.id = s.user_id
                  LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.status = 'active' ORDER BY displayName COLLATE NOCASE`)
      .all()
      .map((s) => ({ ...s, approverIds: db.prepare('SELECT approver_id AS id FROM timesheet_approvers WHERE user_id = ?').all(s.id).map((r) => r.id) })),
    people: activePeople(db)
  };
}

const TIME_RE = /^([01]?\d|2[0-3]):([0-5]\d)$/;

/** patch: { billableDefault, approvals: { enabled, weekday, time, hoursBefore, hoursAfter } } */
export function updateTimeSettings(db, userId, patch = {}) {
  requireManage(db, userId);
  if ('billableDefault' in patch) saveSetting(db, 'time.billable_default', patch.billableDefault ? '1' : '0');
  if (patch.approvals) {
    const a = { ...approvalSettings(db), ...patch.approvals };
    const hours = (v, field) => {
      const n = Number(v);
      if (!Number.isInteger(n) || n < 0 || n > 168) throw new AuthError('Enter whole hours from 0 to 168.', field);
      return n;
    };
    if (![0, 1, 2, 3, 4, 5, 6].includes(Number(a.weekday))) throw new AuthError('Pick a day.', 'weekday');
    if (!TIME_RE.test(a.time)) throw new AuthError('Enter a time like 17:00.', 'time');
    saveSetting(
      db,
      'time.approvals',
      JSON.stringify({
        enabled: !!a.enabled,
        weekday: Number(a.weekday),
        time: a.time.padStart(5, '0'),
        hoursBefore: hours(a.hoursBefore, 'hoursBefore'),
        hoursAfter: hours(a.hoursAfter, 'hoursAfter')
      })
    );
  }
  return getTimeSettings(db, userId);
}

/** Adds a person who submits timesheets, or changes who approves them. */
export function setSubmitter(db, userId, personId, approverIds = []) {
  requireManage(db, userId);
  const active = new Set(activePeople(db).map((p) => p.id));
  if (!active.has(personId)) throw new AuthError('Pick a person.', 'personId');
  const ids = [...new Set(approverIds)].filter((id) => active.has(id) && id !== personId);
  db.transaction(() => {
    db.prepare('INSERT OR IGNORE INTO timesheet_submitters (user_id) VALUES (?)').run(personId);
    db.prepare('DELETE FROM timesheet_approvers WHERE user_id = ?').run(personId);
    for (const id of ids) db.prepare('INSERT INTO timesheet_approvers (user_id, approver_id) VALUES (?, ?)').run(personId, id);
  })();
  return getTimeSettings(db, userId);
}

export function removeSubmitter(db, userId, personId) {
  requireManage(db, userId);
  db.prepare('DELETE FROM timesheet_submitters WHERE user_id = ?').run(personId);
  return getTimeSettings(db, userId);
}

/** A day nobody is expected to work, such as a public holiday. */
export function addDayOff(db, userId, { day, name } = {}) {
  requireManage(db, userId);
  if (!isIsoDate(day)) throw new AuthError('Pick a date.', 'day');
  const clean = typeof name === 'string' ? name.trim().slice(0, 80) : '';
  if (!clean) throw new AuthError('Enter a name.', 'name');
  db.prepare('INSERT INTO days_off (day, name) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET name = excluded.name').run(day, clean);
  return getTimeSettings(db, userId);
}

export function removeDayOff(db, userId, day) {
  requireManage(db, userId);
  db.prepare('DELETE FROM days_off WHERE day = ?').run(day);
  return getTimeSettings(db, userId);
}

/** A space's own time settings; billableDefault null follows the workspace. */
export function getSpaceTime(db, userId, spaceId) {
  spaceAccess(db, userId, spaceId);
  const s = db.prepare('SELECT billable_default AS b, time_tracking AS t FROM spaces WHERE id = ?').get(spaceId);
  return { billableDefault: s.b === null ? null : !!s.b, workspaceDefault: setting(db, 'time.billable_default') === '1', timeTracking: !!s.t };
}

export function updateSpaceTime(db, userId, spaceId, { billableDefault = null, timeTracking = true } = {}) {
  requireSpaceManage(db, userId, spaceId, 'Only people with full access to the space can change its time settings.');
  db.prepare(`UPDATE spaces SET billable_default = ?, time_tracking = ?, updated_at = ${NOW} WHERE id = ?`).run(
    billableDefault === null ? null : billableDefault ? 1 : 0, timeTracking ? 1 : 0, spaceId
  );
  return getSpaceTime(db, userId, spaceId);
}

/** Whether new time in this space (or without a task) starts as billable. */
export function defaultBillable(db, spaceId = null) {
  const own = spaceId ? db.prepare('SELECT billable_default AS b FROM spaces WHERE id = ?').get(spaceId)?.b : null;
  return own === null || own === undefined ? setting(db, 'time.billable_default') === '1' : !!own;
}

// ---------------------------------------------------------------------------
// Labels
// ---------------------------------------------------------------------------
export function listLabels(db) {
  return db
    .prepare(
      `SELECT l.id, l.name, (SELECT COUNT(*) FROM time_entry_labels e WHERE e.label_id = l.id) AS uses
         FROM time_labels l ORDER BY l.name COLLATE NOCASE`
    )
    .all();
}

function labelName(value) {
  const name = typeof value === 'string' ? value.trim() : '';
  if (!name) throw new AuthError('Enter a label.', 'labels');
  if (name.length > 40) throw new AuthError('Keep labels under 40 characters.', 'labels');
  return name;
}

export function renameLabel(db, userId, labelId, name) {
  requireManage(db, userId);
  const clean = labelName(name);
  if (db.prepare('SELECT 1 FROM time_labels WHERE name = ? AND id <> ?').get(clean, labelId)) throw new AuthError('That label already exists.', 'labels');
  db.prepare('UPDATE time_labels SET name = ? WHERE id = ?').run(clean, labelId);
  return listLabels(db);
}

export function deleteLabel(db, userId, labelId) {
  requireManage(db, userId);
  db.prepare('DELETE FROM time_labels WHERE id = ?').run(labelId);
  return listLabels(db);
}

/** Replaces an entry's labels by name, creating new ones. */
function setLabels(db, entryId, names) {
  const wanted = (Array.isArray(names) ? names : []).map(labelName);
  if (wanted.length > 10) throw new AuthError('Use at most 10 labels.', 'labels');
  db.prepare('DELETE FROM time_entry_labels WHERE entry_id = ?').run(entryId);
  for (const name of wanted) {
    db.prepare('INSERT OR IGNORE INTO time_labels (id, name) VALUES (?, ?)').run(randomUUID(), name);
    db.prepare('INSERT OR IGNORE INTO time_entry_labels (entry_id, label_id) SELECT ?, id FROM time_labels WHERE name = ?').run(entryId, name);
  }
}

const labelsOf = (db, entryId) =>
  db
    .prepare('SELECT l.name FROM time_entry_labels e JOIN time_labels l ON l.id = e.label_id WHERE e.entry_id = ? ORDER BY l.name COLLATE NOCASE')
    .all(entryId)
    .map((r) => r.name);

// ---------------------------------------------------------------------------
// Access
// ---------------------------------------------------------------------------
/** Checks the user may log time on a task (or without one) and returns the task's space id. */
function requireTrack(db, userId, taskId) {
  requirePermission(db, userId, 'time.track', 'Your role cannot track time.');
  if (!taskId) return null;
  const { spaceId } = getTaskRow(db, taskId);
  if (spaceAccess(db, userId, spaceId) === 'view') throw new AuthError('You can only view this space, so you cannot track time in it.');
  if (!spaceTracksTime(db, spaceId)) throw new AuthError('Time tracking is turned off in this space.');
  return spaceId;
}

const spaceTracksTime = (db, spaceId) => !!db.prepare('SELECT time_tracking AS t FROM spaces WHERE id = ?').get(spaceId)?.t;

export const canTrackIn = (db, userId, spaceId, level) =>
  level !== 'view' && hasPermission(db, userId, 'time.track') && spaceTracksTime(db, spaceId);

/** 'pending', 'changes', 'approved', 'withdrawn' or null for the timesheet week a date is in. */
export function sheetStatus(db, personId, date) {
  return db.prepare('SELECT status FROM timesheets WHERE user_id = ? AND week_start = ?').get(personId, mondayOf(date))?.status ?? null;
}

/** Why an entry can't be changed, or null. */
function lockReason(db, userId, entry) {
  if (entry.invoice_line_id) return 'invoiced';
  if (entry.user_id !== userId && !hasPermission(db, userId, 'time.view_all')) return 'other';
  return weekLocked(db, userId, entry.user_id, localDate(entry.started_at)) ? 'submitted' : null;
}

/** Submitted and approved weeks are closed to everyone but the Owner and Admins. */
export function weekLocked(db, userId, personId, date) {
  return approvalSettings(db).enabled && ['pending', 'approved'].includes(sheetStatus(db, personId, date)) && !hasPermission(db, userId, 'time.manage');
}

const LOCKED = {
  invoiced: 'This time is on an invoice, so it can’t be changed.',
  other: 'You can only change your own time entries.',
  submitted: 'The timesheet for that week has been submitted, so its time can’t be changed.'
};

function requireEntryEdit(db, userId, entry) {
  const reason = lockReason(db, userId, entry);
  if (reason) throw new AuthError(LOCKED[reason]);
}

function requireOpenWeek(db, userId, personId, startedAt) {
  if (weekLocked(db, userId, personId, localDate(startedAt))) throw new AuthError(LOCKED.submitted, 'date');
}

function getEntryRow(db, entryId) {
  const e = db.prepare('SELECT * FROM time_entries WHERE id = ?').get(entryId ?? null);
  if (!e) throw notFound('time entry');
  return e;
}

/** Whose time this is: yourself, or someone else with time.view_all. */
function entryOwner(db, userId, personId) {
  if (!personId || personId === userId) return userId;
  if (!hasPermission(db, userId, 'time.view_all')) throw new AuthError('Your role can only add your own time.', 'personId');
  if (!db.prepare("SELECT 1 FROM users WHERE id = ? AND status = 'active'").get(personId)) throw new AuthError('Pick a person.', 'personId');
  return personId;
}

// ---------------------------------------------------------------------------
// Reading what was typed
// ---------------------------------------------------------------------------
const cleanText = (v) => (typeof v === 'string' && v.trim() ? v.trim().slice(0, 500) : null);

/** Seconds from minutes, or text like "1h 30m", "2 hours, 10 minutes, 30 seconds", "1.5h", "1:30" or "2:10:30". */
export function parseDuration(input) {
  if (typeof input === 'number') return Math.round(input * 60);
  const s = String(input ?? '').trim().toLowerCase();
  if (!s) return 0;
  const clock = s.match(/^(\d+):([0-5]?\d)(?::([0-5]?\d))?$/);
  if (clock) return Number(clock[1]) * 3600 + Number(clock[2]) * 60 + Number(clock[3] ?? 0);
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s) * 60);
  const m = s.match(
    /^(?:(\d+(?:\.\d+)?)\s*(?:hours?|hrs?|h)\s*,?\s*)?(?:(\d+(?:\.\d+)?)\s*(?:minutes?|mins?|m)\s*,?\s*)?(?:(\d+)\s*(?:seconds?|secs?|s))?$/
  );
  return m ? Math.round(Number(m[1] ?? 0) * 3600 + Number(m[2] ?? 0) * 60 + Number(m[3] ?? 0)) : NaN;
}

function durationOf(input) {
  const seconds = parseDuration(input);
  if (!Number.isFinite(seconds) || seconds <= 0) throw new AuthError('Enter time like 1h 30m, 45m or 1.5h.', 'duration');
  if (seconds > MAX_ENTRY_SECONDS) throw new AuthError('One entry can be at most 24 hours.', 'duration');
  return seconds;
}

/** Local date and "HH:MM" as a Date. */
function at(date, time, field) {
  const m = String(time ?? '').trim().match(TIME_RE);
  if (!m) throw new AuthError('Enter a time like 09:30.', field);
  const [y, mo, d] = date.split('-').map(Number);
  return new Date(y, mo - 1, d, Number(m[1]), Number(m[2]));
}

function dateOf(value) {
  if (!isIsoDate(value)) throw new AuthError('Use a date like 2026-12-31.', 'date');
  if (value > localToday()) throw new AuthError('You cannot log time in the future.', 'date');
  return value;
}

/** Start to end; an end at or before the start is on the next day. */
function rangeSeconds(date, start, end) {
  const from = at(date, start, 'start');
  let to = at(date, end, 'end');
  if (to.getTime() === from.getTime()) throw new AuthError('The end time must differ from the start time.', 'end');
  if (to < from) to = at(addDays(date, 1), end, 'end');
  return { from, seconds: Math.round((to - from) / 1000) };
}

/** { from: Date, seconds } of a new entry: a range, or a duration that starts at a time or ends now. */
function newSpan(input) {
  const date = dateOf(input.date || localToday());
  if (input.start && input.end) return rangeSeconds(date, input.start, input.end);
  const seconds = durationOf(input.duration);
  if (input.start) return { from: at(date, input.start, 'start'), seconds };
  // Time with no hours given: today's ends now, any other day's starts at 09:00.
  const midnight = at(date, '00:00', 'start').getTime();
  const from = date === localToday() ? new Date(Math.max(midnight, Date.now() - seconds * 1000)) : at(date, '09:00', 'start');
  return { from, seconds };
}

/** A task's time after a change; null without a task, or if the user can no longer open it. */
function timeAfter(db, userId, taskId) {
  try {
    return taskId ? taskTime(db, userId, taskId) : null;
  } catch (err) {
    if (err instanceof AuthError) return null;
    throw err;
  }
}

const insertEntry = (db, e) =>
  db
    .prepare(
      `INSERT INTO time_entries (id, task_id, user_id, started_at, ended_at, duration_seconds, description, is_billable)
       VALUES (@id, @taskId, @userId, @startedAt, @endedAt, @seconds, @description, @billable)`
    )
    .run(e);

// ---------------------------------------------------------------------------
// Timers
// ---------------------------------------------------------------------------
/** The signed-in user's running timer, or null. */
export function currentTimer(db, userId) {
  const e = db
    .prepare(
      `SELECT e.id, e.task_id AS taskId, e.started_at AS startedAt, e.description, e.is_billable AS billable, t.title AS taskTitle,
              t.project_id AS projectId, p.name AS projectName
         FROM time_entries e LEFT JOIN tasks t ON t.id = e.task_id LEFT JOIN projects p ON p.id = t.project_id
        WHERE e.user_id = ? AND e.ended_at IS NULL`
    )
    .get(userId);
  return e ? { ...e, billable: !!e.billable, labels: labelsOf(db, e.id) } : null;
}

export function stopRunning(db, userId) {
  const running = db.prepare('SELECT * FROM time_entries WHERE user_id = ? AND ended_at IS NULL').get(userId);
  if (!running) return null;
  const now = new Date().toISOString();
  const seconds = Math.min(MAX_ENTRY_SECONDS * 7, entrySeconds(running));
  db.prepare(`UPDATE time_entries SET ended_at = ?, duration_seconds = ?, updated_at = ${NOW} WHERE id = ?`).run(now, seconds, running.id);
  if (running.task_id) log(db, userId, 'task', running.task_id, 'time_tracked', { seconds });
  return running.id;
}

/**
 * Starts a timer, stopping any the user already has running. taskId may be
 * null. input: { description, billable, labels }.
 */
export function startTimer(db, userId, taskId, input = {}) {
  const spaceId = requireTrack(db, userId, taskId);
  const startedAt = new Date().toISOString();
  requireOpenWeek(db, userId, userId, startedAt);
  const id = randomUUID();
  db.transaction(() => {
    stopRunning(db, userId);
    insertEntry(db, {
      id, taskId: taskId || null, userId, startedAt, endedAt: null, seconds: null,
      description: cleanText(input?.description),
      billable: (input?.billable ?? defaultBillable(db, spaceId)) ? 1 : 0
    });
    if (input?.labels) setLabels(db, id, input.labels);
  })();
  return currentTimer(db, userId);
}

/** Starts a new timer with the details of an earlier entry. */
export function continueEntry(db, userId, entryId) {
  const e = getEntryRow(db, entryId);
  if (e.user_id !== userId) throw new AuthError('You can only continue your own time entries.');
  return startTimer(db, userId, e.task_id, { description: e.description, billable: !!e.is_billable, labels: labelsOf(db, e.id) });
}

export function stopTimer(db, userId) {
  db.transaction(() => stopRunning(db, userId))();
  return null;
}

// ---------------------------------------------------------------------------
// Entries
// ---------------------------------------------------------------------------
/**
 * Adds time by hand, on a task or without one (taskId null). input: { date,
 * start, end ("HH:MM") and/or duration, description, billable, labels, personId }.
 */
export function addTimeEntry(db, userId, taskId, input = {}) {
  const spaceId = requireTrack(db, userId, taskId);
  const owner = entryOwner(db, userId, input.personId);
  const { from, seconds } = newSpan(input);
  requireOpenWeek(db, userId, owner, from.toISOString());
  const id = randomUUID();
  db.transaction(() => {
    insertEntry(db, {
      id, taskId: taskId || null, userId: owner, startedAt: from.toISOString(),
      endedAt: new Date(from.getTime() + seconds * 1000).toISOString(), seconds,
      description: cleanText(input.description),
      billable: (input.billable ?? defaultBillable(db, spaceId)) ? 1 : 0
    });
    if (input.labels) setLabels(db, id, input.labels);
    if (taskId) log(db, userId, 'task', taskId, 'time_tracked', { seconds });
  })();
  return timeAfter(db, userId, taskId);
}

/** The new { started_at, ended_at, duration_seconds } after a change to any of date, start, end and duration. */
function changedSpan(e, patch) {
  const was = new Date(e.started_at);
  const date = 'date' in patch ? dateOf(patch.date) : localDate(e.started_at);
  let from = was;
  if (patch.start) from = at(date, patch.start, 'start');
  else if ('date' in patch) {
    // Keeps the time of day, to the second.
    const [y, mo, d] = date.split('-').map(Number);
    from = new Date(was);
    from.setFullYear(y, mo - 1, d);
  }
  if (!e.ended_at) {
    if (patch.end || patch.duration) throw new AuthError('Stop the timer before changing its time.');
    if (from.getTime() > Date.now()) throw new AuthError('The timer cannot start in the future.', 'start');
    if (Date.now() - from.getTime() > MAX_ENTRY_SECONDS * 7 * 1000) throw new AuthError('A timer can start at most 7 days ago.', 'date');
    return { started_at: from.toISOString(), ended_at: null, duration_seconds: null };
  }
  let seconds = e.duration_seconds;
  if (patch.start && patch.end) seconds = rangeSeconds(date, patch.start, patch.end).seconds;
  else if ('duration' in patch) seconds = durationOf(patch.duration);
  return { started_at: from.toISOString(), ended_at: new Date(from.getTime() + seconds * 1000).toISOString(), duration_seconds: seconds };
}

/** patch: any of the fields of addTimeEntry, plus taskId (null = no task). Only send what changed. */
export function updateTimeEntry(db, userId, entryId, patch = {}) {
  const e = getEntryRow(db, entryId);
  requireEntryEdit(db, userId, e);
  const next = { ...e };
  if ('taskId' in patch && (patch.taskId || null) !== e.task_id) {
    requireTrack(db, userId, patch.taskId);
    next.task_id = patch.taskId || null;
  }
  if ('personId' in patch && patch.personId !== e.user_id) {
    if (!e.ended_at) throw new AuthError('Stop the timer before giving its time to someone else.', 'personId');
    next.user_id = entryOwner(db, userId, patch.personId);
  }
  if (['date', 'start', 'end', 'duration'].some((k) => k in patch)) Object.assign(next, changedSpan(e, patch));
  requireOpenWeek(db, userId, next.user_id, next.started_at);
  if ('description' in patch) next.description = cleanText(patch.description);
  if ('billable' in patch) next.is_billable = patch.billable ? 1 : 0;
  db.transaction(() => {
    db.prepare(
      `UPDATE time_entries SET task_id = @task_id, user_id = @user_id, started_at = @started_at, ended_at = @ended_at,
              duration_seconds = @duration_seconds, description = @description, is_billable = @is_billable, updated_at = ${NOW} WHERE id = @id`
    ).run(next);
    if ('labels' in patch) setLabels(db, entryId, patch.labels);
  })();
  return timeAfter(db, userId, next.task_id ?? e.task_id);
}

/** Deletes entries; they can be restored for 30 days. All of them, or none if one is locked. */
export function deleteTimeEntries(db, userId, entryIds) {
  const rows = [...new Set(Array.isArray(entryIds) ? entryIds : [])].map((id) => getEntryRow(db, id));
  for (const e of rows) requireEntryEdit(db, userId, e);
  db.transaction(() => {
    purgeBin(db);
    for (const e of rows) {
      const { invoice_line_id, ...data } = e;
      // A running timer goes into the bin as the time it had so far.
      if (!data.ended_at) Object.assign(data, { ended_at: new Date().toISOString(), duration_seconds: entrySeconds(e) });
      db.prepare('INSERT INTO deleted_time_entries (id, user_id, data, deleted_by) VALUES (?, ?, ?, ?)').run(
        e.id, e.user_id, JSON.stringify({ ...data, labels: labelsOf(db, e.id) }), userId
      );
      db.prepare('DELETE FROM time_entries WHERE id = ?').run(e.id);
    }
  })();
  return true;
}

export function deleteTimeEntry(db, userId, entryId) {
  const { task_id: taskId } = getEntryRow(db, entryId);
  deleteTimeEntries(db, userId, [entryId]);
  return timeAfter(db, userId, taskId);
}

const purgeBin = (db) =>
  db.prepare('DELETE FROM deleted_time_entries WHERE deleted_at < ?').run(new Date(Date.now() - BIN_DAYS * 86400000).toISOString());

/** Entries deleted in the last 30 days: your own, or everyone's with time.view_all. */
export function listDeletedTime(db, userId) {
  purgeBin(db);
  return db
    .prepare(
      `SELECT d.id, d.user_id AS userId, d.data, d.deleted_at AS deletedAt, ${displayName('')} AS who
         FROM deleted_time_entries d JOIN users u ON u.id = d.user_id LEFT JOIN user_profiles p ON p.user_id = u.id
        WHERE ? OR d.user_id = ? ORDER BY d.deleted_at DESC, d.rowid DESC LIMIT 200`
    )
    .all(hasPermission(db, userId, 'time.view_all') ? 1 : 0, userId)
    .map(({ data, ...d }) => {
      const e = JSON.parse(data);
      const task = e.task_id ? db.prepare('SELECT title FROM tasks WHERE id = ?').get(e.task_id) : null;
      return { ...d, startedAt: e.started_at, seconds: e.duration_seconds, taskTitle: task?.title ?? null, description: e.description };
    });
}

/** Puts a deleted entry back; without a task if its task is gone. */
export function restoreTimeEntry(db, userId, entryId) {
  const row = db.prepare('SELECT user_id, data FROM deleted_time_entries WHERE id = ?').get(entryId ?? null);
  if (!row) throw notFound('time entry');
  const e = JSON.parse(row.data);
  requireEntryEdit(db, userId, e);
  db.transaction(() => {
    const taskId = e.task_id && db.prepare('SELECT 1 FROM tasks WHERE id = ?').get(e.task_id) ? e.task_id : null;
    insertEntry(db, {
      id: e.id, taskId, userId: e.user_id, startedAt: e.started_at, endedAt: e.ended_at,
      seconds: e.duration_seconds, description: e.description, billable: e.is_billable
    });
    setLabels(db, e.id, e.labels);
    db.prepare('DELETE FROM deleted_time_entries WHERE id = ?').run(entryId);
  })();
  return listDeletedTime(db, userId);
}

const ENTRY_SQL = `SELECT e.*, ${displayName('')} AS who, t.title AS taskTitle, t.project_id AS projectId, t.parent_task_id AS parentTaskId,
    pr.name AS projectName, pr.folder_id AS folderId, f.name AS folderName, s.id AS spaceId, s.name AS spaceName
  FROM time_entries e JOIN users u ON u.id = e.user_id LEFT JOIN user_profiles p ON p.user_id = e.user_id
  LEFT JOIN tasks t ON t.id = e.task_id LEFT JOIN projects pr ON pr.id = t.project_id
  LEFT JOIN folders f ON f.id = pr.folder_id LEFT JOIN spaces s ON s.id = pr.space_id`;

/** Turns rows of ENTRY_SQL into what the UI shows. */
export function shapeEntries(db, userId, rows, now = Date.now()) {
  const labels = new Map();
  const labelRows = db
    .prepare(
      `SELECT e.entry_id AS id, l.name FROM time_entry_labels e JOIN time_labels l ON l.id = e.label_id
        WHERE e.entry_id IN (SELECT value FROM json_each(?)) ORDER BY l.name COLLATE NOCASE`
    )
    .all(JSON.stringify(rows.map((r) => r.id)));
  for (const l of labelRows) labels.set(l.id, [...(labels.get(l.id) ?? []), l.name]);
  // Many entries share a week, so look each one up once.
  const locks = new Map();
  const lockOf = (e) => {
    if (e.invoice_line_id) return 'invoiced';
    const key = `${e.user_id}|${mondayOf(localDate(e.started_at))}`;
    if (!locks.has(key)) locks.set(key, lockReason(db, userId, e));
    return locks.get(key);
  };
  return rows.map((e) => {
    const locked = lockOf(e);
    return {
      id: e.id,
      userId: e.user_id,
      who: e.who,
      taskId: e.task_id,
      taskTitle: e.taskTitle,
      projectId: e.projectId,
      projectName: e.projectName,
      spaceName: e.spaceName,
      startedAt: e.started_at,
      endedAt: e.ended_at,
      date: localDate(e.started_at),
      running: !e.ended_at,
      seconds: entrySeconds(e, now),
      description: e.description,
      billable: !!e.is_billable,
      labels: labels.get(e.id) ?? [],
      invoiced: !!e.invoice_line_id,
      locked,
      canEdit: !locked
    };
  });
}

/** One person's entries between two local dates, newest first. */
export function personEntries(db, userId, personId, from, to) {
  const rows = db
    .prepare(`${ENTRY_SQL} WHERE e.user_id = ? AND e.started_at >= ? AND e.started_at < ? ORDER BY e.started_at DESC`)
    .all(personId, ...wideRange(from, to));
  return shapeEntries(db, userId, rows).filter((e) => e.date >= from && e.date <= to);
}

/**
 * Time on a task: its entries, its subtasks' totals and both together, and
 * the estimate for the task, per assignee and with its subtasks.
 */
export function taskTime(db, userId, taskId) {
  const task = getTaskRow(db, taskId);
  const level = spaceAccess(db, userId, task.spaceId);
  const now = Date.now();
  const entries = shapeEntries(db, userId, db.prepare(`${ENTRY_SQL} WHERE e.task_id = ? ORDER BY e.started_at DESC`).all(taskId), now);
  const subtasks = db
    .prepare(
      `SELECT id AS taskId, title, project_id AS projectId, time_estimate_minutes AS estimateMinutes FROM tasks
        WHERE parent_task_id = ? AND archived_at IS NULL ORDER BY sort_order, created_at`
    )
    .all(taskId)
    .map((s) => ({
      ...s,
      seconds: db.prepare('SELECT started_at, duration_seconds FROM time_entries WHERE task_id = ?').all(s.taskId).reduce((n, e) => n + entrySeconds(e, now), 0)
    }));
  const sum = (list, key) => list.reduce((n, x) => n + (x[key] ?? 0), 0);
  const totalSeconds = sum(entries, 'seconds');
  const estimate = db.prepare('SELECT time_estimate_minutes AS m FROM tasks WHERE id = ?').get(taskId).m;
  return {
    entries,
    totalSeconds,
    mySeconds: sum(entries.filter((e) => e.userId === userId), 'seconds'),
    subtasks,
    withSubtasksSeconds: totalSeconds + sum(subtasks, 'seconds'),
    estimateMinutes: estimate,
    withSubtasksEstimate: (estimate ?? 0) + sum(subtasks, 'estimateMinutes'),
    assigneeEstimates: assigneeEstimates(db, taskId),
    billableDefault: defaultBillable(db, task.spaceId),
    canTrack: canTrackIn(db, userId, task.spaceId, level)
  };
}

// ---------------------------------------------------------------------------
// Estimates per assignee
// ---------------------------------------------------------------------------
/** Each assignee's share: as set, or the task's estimate split evenly. */
export function assigneeEstimates(db, taskId) {
  const people = db
    .prepare(
      `SELECT a.user_id AS userId, ${displayName('')} AS name, te.minutes FROM task_assignees a JOIN users u ON u.id = a.user_id
         LEFT JOIN user_profiles p ON p.user_id = u.id LEFT JOIN task_estimates te ON te.task_id = a.task_id AND te.user_id = a.user_id
        WHERE a.task_id = ? ORDER BY a.assigned_at, a.rowid`
    )
    .all(taskId);
  if (people.some((p) => p.minutes !== null)) return people.map((p) => ({ ...p, minutes: p.minutes ?? 0 }));
  const total = db.prepare('SELECT time_estimate_minutes AS m FROM tasks WHERE id = ?').get(taskId)?.m ?? 0;
  const each = Math.floor(total / (people.length || 1));
  return people.map((p, i) => ({ ...p, minutes: each + (i < total - each * people.length ? 1 : 0) }));
}

/** Sets one assignee's estimate; the task's estimate becomes the sum. */
export function setAssigneeEstimate(db, userId, taskId, personId, minutes) {
  requireTaskEdit(db, userId, getTaskRow(db, taskId));
  const n = Math.round(Number(minutes ?? 0));
  if (!Number.isFinite(n) || n < 0 || n > 100000) throw new AuthError('Enter an estimate like 2h 30m.', 'timeEstimateMinutes');
  const shares = assigneeEstimates(db, taskId).map((s) => (s.userId === personId ? { ...s, minutes: n } : s));
  if (!shares.some((s) => s.userId === personId)) throw new AuthError('That person is not assigned to this task.');
  db.transaction(() => {
    clearAssigneeEstimates(db, taskId);
    for (const s of shares) db.prepare('INSERT INTO task_estimates (task_id, user_id, minutes) VALUES (?, ?, ?)').run(taskId, s.userId, s.minutes);
    const total = shares.reduce((sum, s) => sum + s.minutes, 0);
    db.prepare(`UPDATE tasks SET time_estimate_minutes = ?, updated_at = ${NOW} WHERE id = ?`).run(total || null, taskId);
  })();
  return taskTime(db, userId, taskId);
}

/** Back to an even split: after a new task estimate, or when the assignees change. */
export function clearAssigneeEstimates(db, taskId) {
  db.prepare('DELETE FROM task_estimates WHERE task_id = ?').run(taskId);
}

// ---------------------------------------------------------------------------
// Capacity
// ---------------------------------------------------------------------------
/** Minutes a person is expected to work, Monday to Sunday. */
export function getCapacity(db, personId) {
  const own = db.prepare('SELECT minutes FROM user_capacity WHERE user_id = ?').get(personId)?.minutes;
  if (own) return JSON.parse(own);
  const day = Math.round(((Number(setting(db, 'workload.capacity_hours')) || 40) * 60) / 5);
  return [day, day, day, day, day, 0, 0];
}

export function setCapacity(db, userId, personId, minutes) {
  if (personId !== userId) requireManage(db, userId);
  if (!db.prepare('SELECT 1 FROM users WHERE id = ?').get(personId)) throw notFound('person');
  const clean = DAY_NAMES.map((day, i) => {
    const n = Math.round(Number(minutes?.[i] ?? 0));
    if (!Number.isFinite(n) || n < 0 || n > 1440) throw new AuthError(`Enter from 0 to 24 hours for ${day}.`, `day${i}`);
    return n;
  });
  db.prepare('INSERT INTO user_capacity (user_id, minutes) VALUES (?, ?) ON CONFLICT(user_id) DO UPDATE SET minutes = excluded.minutes').run(
    personId, JSON.stringify(clean)
  );
  return clean;
}

/** Capacity in seconds on each date; none on days off. */
export function capacityOn(db, personId, dates) {
  const week = getCapacity(db, personId);
  const off = db.prepare('SELECT 1 FROM days_off WHERE day = ?');
  return dates.map((d) => (off.get(d) ? 0 : week[daysBetween(mondayOf(d), d)] * 60));
}

// ---------------------------------------------------------------------------
// The Track time dialog
// ---------------------------------------------------------------------------
/** Today's time against capacity, recent entries, and the choices the dialogs offer. taskId: the task they are for, if any. */
export function trackPanel(db, userId, taskId = null) {
  const today = localToday();
  const recent = personEntries(db, userId, userId, addDays(today, -13), today);
  return {
    canTrack: hasPermission(db, userId, 'time.track'),
    todaySeconds: recent.filter((e) => e.date === today).reduce((n, e) => n + e.seconds, 0),
    capacitySeconds: capacityOn(db, userId, [today])[0],
    recent: recent.filter((e) => !e.running).slice(0, 10),
    labels: listLabels(db).map((l) => l.name),
    people: hasPermission(db, userId, 'time.view_all') ? activePeople(db) : [],
    billableDefault: defaultBillable(db, taskId ? getTaskRow(db, taskId).spaceId : null)
  };
}

/** Tasks the user can log time on, matching the text; newest changes first. */
export function timeTaskChoices(db, userId, query = '') {
  const spaces = visibleSpaces(db, userId).map((s) => s.id).filter((id) => canTrackIn(db, userId, id, spaceAccess(db, userId, id)));
  const q = typeof query === 'string' ? query.trim().slice(0, 100) : '';
  return db
    .prepare(
      `SELECT t.id, t.title, t.project_id AS projectId, p.name AS projectName, s.id AS spaceId, s.name AS spaceName
         FROM tasks t JOIN projects p ON p.id = t.project_id JOIN spaces s ON s.id = p.space_id
        WHERE t.archived_at IS NULL AND p.archived_at IS NULL AND s.id IN (${marksOf(spaces)}) AND t.title LIKE ? ESCAPE '\\'
        ORDER BY t.updated_at DESC LIMIT 50`
    )
    .all(...spaces, `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`)
    .map(({ spaceId, ...t }) => ({ ...t, billableDefault: defaultBillable(db, spaceId) }));
}

// ---------------------------------------------------------------------------
// Time report
// ---------------------------------------------------------------------------
const NO_SHEET = 'not_submitted';

/**
 * Entries for reports and exports: your own, plus everyone's with
 * time.view_all, on tasks in spaces you can see and without a task.
 * filters: { from, to, spaceId, billable: 'all' | 'billable' | 'nonbillable',
 * personIds, labels, statuses (timesheet status) }.
 */
export function reportEntries(db, userId, filters = {}) {
  const to = isIsoDate(filters.to) ? filters.to : localToday();
  const from = isIsoDate(filters.from) ? filters.from : addDays(to, -29);
  if (from > to) throw new AuthError('The start date must be on or before the end date.', 'from');
  const spaces = visibleSpaces(db, userId).map((s) => s.id).filter((id) => !filters.spaceId || id === filters.spaceId);
  const rows = db
    .prepare(
      `${ENTRY_SQL} WHERE e.ended_at IS NOT NULL AND e.started_at >= ? AND e.started_at < ? AND (? OR e.user_id = ?)
          AND (s.id IN (${marksOf(spaces)}) OR (e.task_id IS NULL AND ?)) ORDER BY e.started_at`
    )
    .all(...wideRange(from, to), hasPermission(db, userId, 'time.view_all') ? 1 : 0, userId, ...spaces, filters.spaceId ? 0 : 1);
  const shaped = shapeEntries(db, userId, rows);
  const statusOf = new Map(
    db.prepare("SELECT user_id, week_start, status FROM timesheets WHERE status <> 'withdrawn'").all().map((t) => [`${t.user_id}|${t.week_start}`, t.status])
  );
  const any = (list) => Array.isArray(list) && list.length > 0;
  const entries = shaped
    .map((e, i) => ({
      ...e,
      spaceId: rows[i].spaceId,
      folderId: rows[i].folderId,
      folderName: rows[i].folderName,
      sheetStatus: statusOf.get(`${e.userId}|${mondayOf(e.date)}`) ?? NO_SHEET
    }))
    .filter(
      (e) =>
        e.date >= from &&
        e.date <= to &&
        (filters.billable === 'billable' ? e.billable : filters.billable === 'nonbillable' ? !e.billable : true) &&
        (!any(filters.personIds) || filters.personIds.includes(e.userId)) &&
        (!any(filters.labels) || e.labels.some((l) => filters.labels.includes(l))) &&
        (!any(filters.statuses) || filters.statuses.includes(e.sheetStatus))
    );
  return { from, to, entries };
}

// Each group: the [id, name] pairs an entry counts under.
const NO_TASK = ['', 'No task'];
export const GROUPS = {
  space: (e) => [e.taskId ? [e.spaceId, e.spaceName] : NO_TASK],
  folder: (e) => [!e.taskId ? NO_TASK : e.folderId ? [e.folderId, e.folderName] : ['none', 'No folder']],
  project: (e) => [e.taskId ? [e.projectId, e.projectName] : NO_TASK],
  person: (e) => [[e.userId, e.who]],
  label: (e) => (e.labels.length ? e.labels.map((l) => [l, l]) : [['', 'No label']]),
  day: (e) => [[e.date, e.date]],
  task: (e) => [e.taskId ? [e.taskId, e.taskTitle] : NO_TASK]
};

/**
 * Tracked, billable and estimated time in groups. An entry with two labels
 * counts under both, so label groups can add up to more than the total.
 */
export function timeReport(db, userId, { groupBy = 'person', groupBy2 = null, ...filters } = {}) {
  if (!GROUPS[groupBy] || (groupBy2 && !GROUPS[groupBy2])) throw new AuthError('Pick how to group the report.', 'groupBy');
  const { from, to, entries } = reportEntries(db, userId, filters);
  const estimates = new Map();
  const estimateOf = (taskId, personId) => {
    if (!estimates.has(taskId)) {
      estimates.set(taskId, {
        total: db.prepare('SELECT time_estimate_minutes AS m FROM tasks WHERE id = ?').get(taskId)?.m ?? 0,
        shares: new Map(assigneeEstimates(db, taskId).map((s) => [s.userId, s.minutes]))
      });
    }
    const t = estimates.get(taskId);
    return personId ? (t.shares.get(personId) ?? 0) : t.total;
  };
  // person: set inside a person's group, where only their share of an estimate counts.
  const summary = (list, person) => {
    const taskIds = [...new Set(list.map((e) => e.taskId).filter(Boolean))];
    return {
      tasks: taskIds.length,
      estimateMinutes: taskIds.reduce((n, id) => n + estimateOf(id, person), 0),
      seconds: list.reduce((n, e) => n + e.seconds, 0),
      billableSeconds: list.reduce((n, e) => n + (e.billable ? e.seconds : 0), 0)
    };
  };
  const group = (list, by, next, person = null) => {
    const groups = new Map();
    for (const e of list) {
      for (const [id, name] of GROUPS[by](e)) {
        if (!groups.has(id)) groups.set(id, { id, name, entries: [] });
        groups.get(id).entries.push(e);
      }
    }
    const rows = [...groups.values()].map(({ entries: own, ...g }) => {
      const who = by === 'person' ? g.id : person;
      return { ...g, ...summary(own, who), rows: next ? group(own, next, null, who) : [] };
    });
    return rows.sort((a, b) => (by === 'day' ? a.id.localeCompare(b.id) : b.seconds - a.seconds || a.name.localeCompare(b.name)));
  };
  return { from, to, groupBy, groupBy2, rows: group(entries, groupBy, groupBy2), total: summary(entries, null) };
}

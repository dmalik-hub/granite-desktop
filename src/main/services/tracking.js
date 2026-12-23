// Tracking (step 3, part 3): goals with targets, and dashboards.
// Time tracking is in time.js and timesheets in timesheets.js.
// Like work.js, every function takes the signed-in user's id and checks access.
import { randomUUID } from 'node:crypto';
import { AuthError, hasPermission } from './auth.js';
import { getTaskRow, log, notFound, requirePermission, spaceAccess, text } from './work.js';
import { visibleSpaces } from './workspace.js';
import { addDays, isIsoDate, localToday } from './recurrence.js';
import { GROUPS, assigneeEstimates, displayName, entrySeconds, localDate, mondayOf, timeReport } from './time.js';

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

// ===========================================================================
// Goals
// ===========================================================================
const TARGET_KINDS = ['number', 'currency', 'true_false', 'tasks'];

function targetProgress(db, t) {
  if (t.kind === 'true_false') return { percent: t.current_value >= 1 ? 100 : 0, done: t.current_value >= 1 };
  if (t.kind === 'tasks') {
    const r = db
      .prepare(
        `SELECT COUNT(*) AS total, COALESCE(SUM(CASE WHEN s.category IN ('done', 'closed') THEN 1 ELSE 0 END), 0) AS done
           FROM goal_target_tasks g JOIN tasks k ON k.id = g.task_id JOIN statuses s ON s.id = k.status_id
          WHERE g.target_id = ? AND k.archived_at IS NULL`
      )
      .get(t.id);
    return { percent: r.total ? Math.round((r.done / r.total) * 100) : 0, done: r.total > 0 && r.done === r.total, taskDone: r.done, taskTotal: r.total };
  }
  const span = (t.target_value ?? 0) - t.start_value;
  const pct = span === 0 ? (t.current_value >= (t.target_value ?? 0) ? 100 : 0) : ((t.current_value - t.start_value) / span) * 100;
  const percent = Math.max(0, Math.min(100, Math.round(pct)));
  return { percent, done: percent >= 100 };
}

function shapeGoal(db, g) {
  const targets = db
    .prepare('SELECT * FROM goal_targets WHERE goal_id = ? ORDER BY sort_order, created_at')
    .all(g.id)
    .map((t) => {
      const prog = targetProgress(db, t);
      return {
        id: t.id,
        name: t.name,
        kind: t.kind,
        startValue: t.start_value,
        targetValue: t.target_value,
        currentValue: t.current_value,
        unit: t.unit,
        currency: t.currency,
        tasks:
          t.kind === 'tasks'
            ? db
                .prepare(
                  `SELECT k.id, k.title, k.project_id AS projectId, s.category IN ('done', 'closed') AS done
                     FROM goal_target_tasks g JOIN tasks k ON k.id = g.task_id JOIN statuses s ON s.id = k.status_id
                    WHERE g.target_id = ? AND k.archived_at IS NULL ORDER BY k.title COLLATE NOCASE`
                )
                .all(t.id)
                .map((k) => ({ ...k, done: !!k.done }))
            : [],
        ...prog
      };
    });
  const percent = targets.length ? Math.round(targets.reduce((s, t) => s + t.percent, 0) / targets.length) : 0;
  // On track if progress keeps up with time elapsed between start and due date.
  let health = 'none';
  const today = localToday();
  if (targets.length && percent >= 100) health = 'done';
  else if (g.dueDate && today > g.dueDate) health = 'late';
  else if (g.dueDate && g.startDate && targets.length) {
    const total = Date.parse(g.dueDate) - Date.parse(g.startDate);
    const elapsed = Date.parse(today) - Date.parse(g.startDate);
    const expected = total > 0 ? Math.max(0, Math.min(100, (elapsed / total) * 100)) : 100;
    health = percent + 15 >= expected ? 'on_track' : 'at_risk';
  }
  return { ...g, isPrivate: !!g.isPrivate, targets, percent, health };
}

const GOAL_COLUMNS = `g.id, g.name, g.description, g.color, g.owner_id AS ownerId, ${displayName('o')} AS ownerName,
  g.start_date AS startDate, g.due_date AS dueDate, g.is_private AS isPrivate, g.space_id AS spaceId,
  g.created_at AS createdAt, g.updated_at AS updatedAt`;

export function listGoals(db, userId) {
  return db
    .prepare(
      `SELECT ${GOAL_COLUMNS} FROM goals g LEFT JOIN users ou ON ou.id = g.owner_id LEFT JOIN user_profiles op ON op.user_id = g.owner_id
        WHERE g.archived_at IS NULL AND (g.is_private = 0 OR g.owner_id = ?)
        ORDER BY COALESCE(g.due_date, '9999') , g.name COLLATE NOCASE`
    )
    .all(userId)
    .map((g) => shapeGoal(db, g));
}

function getGoalRow(db, userId, goalId) {
  const g = db
    .prepare(
      `SELECT ${GOAL_COLUMNS} FROM goals g LEFT JOIN users ou ON ou.id = g.owner_id LEFT JOIN user_profiles op ON op.user_id = g.owner_id
        WHERE g.id = ? AND g.archived_at IS NULL`
    )
    .get(goalId);
  if (!g || (g.isPrivate && g.ownerId !== userId)) throw notFound('goal');
  return g;
}

export function getGoal(db, userId, goalId) {
  return shapeGoal(db, getGoalRow(db, userId, goalId));
}

/** Managers edit any goal; the owner can edit their own. */
function requireGoalEdit(db, userId, goal) {
  if (!hasPermission(db, userId, 'goals.manage') && goal.ownerId !== userId) {
    throw new AuthError('Only the goal’s owner or a manager can change it.');
  }
}

function goalDates(input) {
  const start = input.startDate || null;
  const due = input.dueDate || null;
  if (start && !isIsoDate(start)) throw new AuthError('Use a date like 2026-12-31.', 'startDate');
  if (due && !isIsoDate(due)) throw new AuthError('Use a date like 2026-12-31.', 'dueDate');
  if (start && due && start > due) throw new AuthError('The start date must be on or before the due date.', 'startDate');
  return { start, due };
}

export function createGoal(db, userId, input = {}) {
  requirePermission(db, userId, 'goals.manage', 'Your role cannot create goals.');
  const name = text(input.name, 'name', 'goal name', 120);
  const { start, due } = goalDates(input);
  const ownerId = input.ownerId && db.prepare("SELECT 1 FROM users WHERE id = ? AND status = 'active'").get(input.ownerId) ? input.ownerId : userId;
  const id = randomUUID();
  db.prepare(
    'INSERT INTO goals (id, name, description, owner_id, start_date, due_date, is_private) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(id, name, input.description?.trim() || null, ownerId, start, due, input.isPrivate ? 1 : 0);
  log(db, userId, 'goal', id, 'created', { name });
  return getGoal(db, userId, id);
}

export function updateGoal(db, userId, goalId, patch = {}) {
  const goal = getGoalRow(db, userId, goalId);
  requireGoalEdit(db, userId, goal);
  const merged = { startDate: goal.startDate, dueDate: goal.dueDate, ...patch };
  const { start, due } = goalDates(merged);
  db.transaction(() => {
    if ('name' in patch) db.prepare('UPDATE goals SET name = ? WHERE id = ?').run(text(patch.name, 'name', 'goal name', 120), goalId);
    if ('description' in patch) db.prepare('UPDATE goals SET description = ? WHERE id = ?').run(patch.description?.trim() || null, goalId);
    if ('ownerId' in patch && db.prepare("SELECT 1 FROM users WHERE id = ? AND status = 'active'").get(patch.ownerId)) {
      db.prepare('UPDATE goals SET owner_id = ? WHERE id = ?').run(patch.ownerId, goalId);
    }
    if ('isPrivate' in patch) db.prepare('UPDATE goals SET is_private = ? WHERE id = ?').run(patch.isPrivate ? 1 : 0, goalId);
    db.prepare(`UPDATE goals SET start_date = ?, due_date = ?, updated_at = ${NOW} WHERE id = ?`).run(start, due, goalId);
  })();
  return getGoal(db, userId, goalId);
}

export function deleteGoal(db, userId, goalId) {
  const goal = getGoalRow(db, userId, goalId);
  requireGoalEdit(db, userId, goal);
  db.prepare('DELETE FROM goals WHERE id = ?').run(goalId);
  log(db, userId, 'goal', goalId, 'deleted', { name: goal.name });
  return true;
}

function cleanTarget(db, userId, input, kind) {
  const num = (v, field, fallback) => {
    if (v === null || v === undefined || v === '') return fallback;
    const n = Number(v);
    if (!Number.isFinite(n)) throw new AuthError('Enter a number.', field);
    return n;
  };
  const out = { kind };
  if (kind === 'number' || kind === 'currency') {
    out.start = num(input.startValue, 'startValue', 0);
    out.target = num(input.targetValue, 'targetValue', null);
    if (out.target === null) throw new AuthError('Enter the target to reach.', 'targetValue');
    if (out.target === out.start) throw new AuthError('The target must differ from the starting value.', 'targetValue');
    out.current = num(input.currentValue, 'currentValue', out.start);
    out.unit = kind === 'number' && typeof input.unit === 'string' ? input.unit.trim().slice(0, 20) || null : null;
    out.currency = kind === 'currency' ? (String(input.currency || 'USD').toUpperCase().match(/^[A-Z]{3}$/)?.[0] ?? null) : null;
    if (kind === 'currency' && !out.currency) throw new AuthError('Use a 3-letter currency code like USD.', 'currency');
  } else if (kind === 'true_false') {
    out.start = 0;
    out.target = 1;
    out.current = input.currentValue ? 1 : 0;
  } else {
    out.start = 0;
    out.target = null;
    out.current = 0;
    out.taskIds = Array.isArray(input.taskIds) ? [...new Set(input.taskIds.filter((x) => typeof x === 'string'))] : [];
    for (const id of out.taskIds) spaceAccess(db, userId, getTaskRow(db, id).spaceId);
  }
  return out;
}

/** input: { name, kind: number|currency|true_false|tasks, startValue, targetValue, currentValue, unit, currency, taskIds } */
export function addTarget(db, userId, goalId, input = {}) {
  const goal = getGoalRow(db, userId, goalId);
  requireGoalEdit(db, userId, goal);
  const name = text(input.name, 'name', 'target name', 120);
  if (!TARGET_KINDS.includes(input.kind)) throw new AuthError('Pick how the target is measured.', 'kind');
  const t = cleanTarget(db, userId, input, input.kind);
  const id = randomUUID();
  const order = db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM goal_targets WHERE goal_id = ?').get(goalId).n;
  db.transaction(() => {
    db.prepare(
      `INSERT INTO goal_targets (id, goal_id, name, kind, start_value, target_value, current_value, unit, currency, owner_id, sort_order)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, goalId, name, t.kind, t.start, t.target, t.current, t.unit ?? null, t.currency ?? null, userId, order);
    for (const taskId of t.taskIds ?? []) db.prepare('INSERT INTO goal_target_tasks (target_id, task_id) VALUES (?, ?)').run(id, taskId);
    db.prepare(`UPDATE goals SET updated_at = ${NOW} WHERE id = ?`).run(goalId);
  })();
  return getGoal(db, userId, goalId);
}

function getTargetGoal(db, userId, targetId) {
  const t = db.prepare('SELECT * FROM goal_targets WHERE id = ?').get(targetId);
  if (!t) throw notFound('target');
  return { target: t, goal: getGoalRow(db, userId, t.goal_id) };
}

/** Change a target: name, its values, or (for task targets) the linked tasks. */
export function updateTarget(db, userId, targetId, patch = {}) {
  const { target, goal } = getTargetGoal(db, userId, targetId);
  requireGoalEdit(db, userId, goal);
  const merged = {
    startValue: target.start_value,
    targetValue: target.target_value,
    currentValue: target.current_value,
    unit: target.unit,
    currency: target.currency,
    ...patch
  };
  if (target.kind === 'tasks' && !('taskIds' in patch)) {
    merged.taskIds = db.prepare('SELECT task_id AS id FROM goal_target_tasks WHERE target_id = ?').all(targetId).map((r) => r.id);
  }
  const t = cleanTarget(db, userId, merged, target.kind);
  db.transaction(() => {
    if ('name' in patch) db.prepare('UPDATE goal_targets SET name = ? WHERE id = ?').run(text(patch.name, 'name', 'target name', 120), targetId);
    db.prepare(
      `UPDATE goal_targets SET start_value = ?, target_value = ?, current_value = ?, unit = ?, currency = ?, updated_at = ${NOW} WHERE id = ?`
    ).run(t.start, t.target, t.current, t.unit ?? null, t.currency ?? null, targetId);
    if (target.kind === 'tasks') {
      db.prepare('DELETE FROM goal_target_tasks WHERE target_id = ?').run(targetId);
      for (const taskId of t.taskIds) db.prepare('INSERT INTO goal_target_tasks (target_id, task_id) VALUES (?, ?)').run(targetId, taskId);
    }
    db.prepare(`UPDATE goals SET updated_at = ${NOW} WHERE id = ?`).run(goal.id);
  })();
  return getGoal(db, userId, goal.id);
}

export function deleteTarget(db, userId, targetId) {
  const { goal } = getTargetGoal(db, userId, targetId);
  requireGoalEdit(db, userId, goal);
  db.prepare('DELETE FROM goal_targets WHERE id = ?').run(targetId);
  return getGoal(db, userId, goal.id);
}

/** Tasks a target can link to: in spaces the user can see, matching the text, plus any ids already linked. */
export function goalTaskChoices(db, userId, query = '', includeIds = []) {
  const spaces = visibleSpaces(db, userId).map((s) => s.id);
  if (!spaces.length) return [];
  const q = typeof query === 'string' ? query.trim().slice(0, 100) : '';
  const base = `SELECT t.id, t.title, p.name AS projectName, s.name AS spaceName FROM tasks t
         JOIN projects p ON p.id = t.project_id JOIN spaces s ON s.id = p.space_id
        WHERE t.archived_at IS NULL AND p.archived_at IS NULL AND p.space_id IN (${spaces.map(() => '?').join(',')})`;
  const found = db
    .prepare(`${base} AND t.title LIKE ? ESCAPE '\\' ORDER BY t.updated_at DESC LIMIT 100`)
    .all(...spaces, `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`);
  const missing = (Array.isArray(includeIds) ? includeIds : []).filter((id) => typeof id === 'string' && !found.some((t) => t.id === id)).slice(0, 200);
  if (!missing.length) return found;
  const linked = db.prepare(`${base} AND t.id IN (${missing.map(() => '?').join(',')})`).all(...spaces, ...missing);
  return [...linked, ...found];
}

// ===========================================================================
// Dashboards
// ===========================================================================
/** Widgets of the default "Agency overview" dashboard (the approved mockup). */
const DEFAULT_WIDGETS = [
  ['number', 'Open tasks', { metric: 'open' }, 3, 1],
  ['number', 'Overdue', { metric: 'overdue' }, 3, 1],
  ['number', 'Completed', { metric: 'completed' }, 3, 1],
  ['number', 'Time tracked', { metric: 'time' }, 3, 1],
  ['pie_chart', 'Tasks by status', {}, 3, 4],
  ['time_tracked', 'Time tracked', {}, 6, 4],
  ['workload', 'Workload', {}, 3, 4],
  ['task_list', 'Overdue tasks', {}, 6, 4],
  ['goal_progress', 'Goals', {}, 3, 4],
  ['activity', 'Recent activity', {}, 3, 4]
];
export const WIDGET_TYPES = ['number', 'pie_chart', 'time_tracked', 'workload', 'task_list', 'goal_progress', 'activity', 'time_report'];

function addWidgets(db, dashboardId, widgets) {
  const start = db.prepare('SELECT COALESCE(MAX(pos_y), -1) + 1 AS n FROM dashboard_widgets WHERE dashboard_id = ?').get(dashboardId).n;
  const insert = db.prepare(
    'INSERT INTO dashboard_widgets (id, dashboard_id, type, title, config, pos_x, pos_y, width, height) VALUES (?, ?, ?, ?, ?, 0, ?, ?, ?)'
  );
  widgets.forEach(([type, title, config, width, height], i) =>
    insert.run(randomUUID(), dashboardId, type, title, JSON.stringify(config), start + i, width, height)
  );
}

function visibleDashboards(db, userId) {
  return db
    .prepare(
      `SELECT d.id, d.name, d.is_private AS isPrivate, d.created_by AS createdBy, d.updated_at AS updatedAt,
              (SELECT COUNT(*) FROM dashboard_widgets w WHERE w.dashboard_id = d.id) AS widgetCount
         FROM dashboards d WHERE d.is_private = 0 OR d.created_by = ? ORDER BY d.created_at`
    )
    .all(userId)
    .map((d) => ({ ...d, isPrivate: !!d.isPrivate }));
}

/** Lists dashboards; makes the default "Agency overview" the first time. */
export function listDashboards(db, userId) {
  let list = visibleDashboards(db, userId);
  if (!list.length) {
    db.transaction(() => {
      const id = randomUUID();
      db.prepare('INSERT INTO dashboards (id, name, is_private, created_by) VALUES (?, ?, 1, ?)').run(id, 'Agency overview', userId);
      addWidgets(db, id, DEFAULT_WIDGETS);
    })();
    list = visibleDashboards(db, userId);
  }
  return list;
}

function getDashboardRow(db, userId, id) {
  const d = db.prepare('SELECT * FROM dashboards WHERE id = ?').get(id);
  if (!d || (d.is_private && d.created_by !== userId)) throw notFound('dashboard');
  return d;
}

function requireDashboardEdit(db, userId, d) {
  if (d.created_by !== userId && !hasPermission(db, userId, 'dashboards.manage')) {
    throw new AuthError('Only the person who made this dashboard, or a manager, can change it.');
  }
}

export function createDashboard(db, userId, input = {}) {
  const name = text(input.name, 'name', 'dashboard name', 80);
  const shared = !!input.shared;
  if (shared) requirePermission(db, userId, 'dashboards.manage', 'Your role can only make private dashboards.');
  const id = randomUUID();
  db.transaction(() => {
    db.prepare('INSERT INTO dashboards (id, name, is_private, created_by) VALUES (?, ?, ?, ?)').run(id, name, shared ? 0 : 1, userId);
    if (input.withDefaults !== false) addWidgets(db, id, DEFAULT_WIDGETS);
  })();
  return { id, name };
}

export function updateDashboard(db, userId, id, patch = {}) {
  const d = getDashboardRow(db, userId, id);
  requireDashboardEdit(db, userId, d);
  if ('name' in patch) db.prepare(`UPDATE dashboards SET name = ?, updated_at = ${NOW} WHERE id = ?`).run(text(patch.name, 'name', 'dashboard name', 80), id);
  if ('shared' in patch) {
    if (patch.shared) requirePermission(db, userId, 'dashboards.manage', 'Your role can only make private dashboards.');
    db.prepare(`UPDATE dashboards SET is_private = ?, updated_at = ${NOW} WHERE id = ?`).run(patch.shared ? 0 : 1, id);
  }
  return { id };
}

export function deleteDashboard(db, userId, id) {
  const d = getDashboardRow(db, userId, id);
  requireDashboardEdit(db, userId, d);
  db.prepare('DELETE FROM dashboards WHERE id = ?').run(id);
  return true;
}

export function addWidget(db, userId, dashboardId, input = {}) {
  const d = getDashboardRow(db, userId, dashboardId);
  requireDashboardEdit(db, userId, d);
  if (!WIDGET_TYPES.includes(input.type)) throw new AuthError('Pick a kind of widget.', 'type');
  const metric = input.type === 'number' ? input.config?.metric : undefined;
  if (input.type === 'number' && !['open', 'overdue', 'completed', 'time'].includes(metric)) throw new AuthError('Pick a number to show.', 'metric');
  const title = text(input.title, 'title', 'widget title', 60);
  const config = metric ? { metric } : {};
  if (input.type === 'time_report') {
    const { groupBy, groupBy2, billable } = input.config ?? {};
    if (!GROUPS[groupBy]) throw new AuthError('Pick how to group the report.', 'groupBy');
    Object.assign(config, {
      groupBy,
      groupBy2: GROUPS[groupBy2] && groupBy2 !== groupBy ? groupBy2 : null,
      billable: ['billable', 'nonbillable'].includes(billable) ? billable : 'all'
    });
  }
  const width = { number: 3, time_tracked: 6, task_list: 6, time_report: 6 }[input.type] ?? 3;
  const height = input.type === 'number' ? 1 : 4;
  db.transaction(() => {
    addWidgets(db, dashboardId, [[input.type, title, config, width, height]]);
    db.prepare(`UPDATE dashboards SET updated_at = ${NOW} WHERE id = ?`).run(dashboardId);
  })();
  return getDashboard(db, userId, dashboardId, input.filters);
}

export function removeWidget(db, userId, widgetId) {
  const w = db.prepare('SELECT dashboard_id FROM dashboard_widgets WHERE id = ?').get(widgetId);
  if (!w) throw notFound('widget');
  const d = getDashboardRow(db, userId, w.dashboard_id);
  requireDashboardEdit(db, userId, d);
  db.prepare('DELETE FROM dashboard_widgets WHERE id = ?').run(widgetId);
  return true;
}

/** Moves a widget one place earlier (-1) or later (+1). */
export function moveWidget(db, userId, widgetId, step) {
  const w = db.prepare('SELECT id, dashboard_id, pos_y FROM dashboard_widgets WHERE id = ?').get(widgetId);
  if (!w) throw notFound('widget');
  const d = getDashboardRow(db, userId, w.dashboard_id);
  requireDashboardEdit(db, userId, d);
  const all = db.prepare('SELECT id FROM dashboard_widgets WHERE dashboard_id = ? ORDER BY pos_y, created_at').all(w.dashboard_id).map((r) => r.id);
  const i = all.indexOf(widgetId);
  const j = i + (step < 0 ? -1 : 1);
  if (j < 0 || j >= all.length) return true;
  [all[i], all[j]] = [all[j], all[i]];
  db.transaction(() => all.forEach((id, k) => db.prepare('UPDATE dashboard_widgets SET pos_y = ? WHERE id = ?').run(k, id)))();
  return true;
}

/** Start and end (inclusive, YYYY-MM-DD) of a reporting period, and the one before it. */
export function periodRange(range, today = localToday()) {
  let start;
  let end = today;
  if (range === 'week') {
    start = mondayOf(today);
    end = addDays(start, 6);
  } else if (range === 'last30') {
    start = addDays(today, -29);
  } else if (range === 'quarter') {
    const m = Number(today.slice(5, 7));
    const qm = String(Math.floor((m - 1) / 3) * 3 + 1).padStart(2, '0');
    start = `${today.slice(0, 4)}-${qm}-01`;
    const next = new Date(Date.UTC(Number(today.slice(0, 4)), Number(qm) + 2, 1));
    end = addDays(next.toISOString().slice(0, 10), -1);
  } else {
    start = `${today.slice(0, 7)}-01`;
    const next = new Date(Date.UTC(Number(today.slice(0, 4)), Number(today.slice(5, 7)), 1));
    end = addDays(next.toISOString().slice(0, 10), -1);
  }
  const length = Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
  return { start, end, prevStart: addDays(start, -length), prevEnd: addDays(start, -1) };
}

const ACTIVITY_TEXT = {
  created: 'created',
  status_changed: 'moved',
  commented: 'commented on',
  attached: 'attached a file to',
  time_tracked: 'logged time on',
  updated: 'updated',
  dependency_added: 'linked',
  field_changed: 'updated',
  recurred: 'repeated'
};

/**
 * Everything the dashboard widgets show, for the spaces the user can see.
 * filters: { range: 'week'|'month'|'last30'|'quarter', spaceId? }
 */
export function getDashboard(db, userId, dashboardId, filters = {}) {
  const d = getDashboardRow(db, userId, dashboardId);
  const widgets = db
    .prepare('SELECT id, type, title, config, width, height FROM dashboard_widgets WHERE dashboard_id = ? ORDER BY pos_y, created_at')
    .all(dashboardId)
    .map((w) => ({ ...w, config: JSON.parse(w.config || '{}') }));

  let spaces = visibleSpaces(db, userId).map((s) => s.id);
  if (filters.spaceId) spaces = spaces.filter((id) => id === filters.spaceId);
  const range = ['week', 'month', 'last30', 'quarter'].includes(filters.range) ? filters.range : 'month';
  const p = periodRange(range);
  const today = localToday();
  const marks = spaces.length ? spaces.map(() => '?').join(',') : "''";
  const inSpaces = `p.space_id IN (${marks})`;

  const tasks = db
    .prepare(
      `SELECT t.id, t.title, t.priority, t.due_date AS dueDate, t.start_date AS startDate, t.created_at AS createdAt,
              t.completed_at AS completedAt, t.time_estimate_minutes AS estimate, t.project_id AS projectId,
              p.name AS projectName, s.name AS statusName, s.color AS statusColor, s.category, s.sort_order AS statusOrder
         FROM tasks t JOIN projects p ON p.id = t.project_id JOIN statuses s ON s.id = t.status_id
        WHERE t.archived_at IS NULL AND p.archived_at IS NULL AND ${inSpaces}`
    )
    .all(...spaces);
  const isDone = (t) => t.category === 'done' || t.category === 'closed';
  const day = (iso) => (iso ? localDate(iso) : null);
  const openAt = (date) =>
    tasks.filter((t) => day(t.createdAt) <= date && (!t.completedAt || day(t.completedAt) > date)).length;
  const overdueAt = (date) =>
    tasks.filter((t) => t.dueDate && t.dueDate < date && day(t.createdAt) <= date && (!t.completedAt || day(t.completedAt) > date)).length;
  const completedIn = (a, b) => tasks.filter((t) => t.completedAt && isDone(t) && day(t.completedAt) >= a && day(t.completedAt) <= b).length;

  const openNow = tasks.filter((t) => !isDone(t)).length;
  const overdueNow = tasks.filter((t) => !isDone(t) && t.dueDate && t.dueDate < today).length;
  const doneNow = completedIn(p.start, p.end);
  const donePrev = completedIn(p.prevStart, p.prevEnd);

  // Time entries in the period and the 14 days chart.
  const from = new Date(`${addDays(p.prevStart, -1)}T00:00:00Z`).toISOString();
  const entries = db
    .prepare(
      `SELECT e.user_id, e.started_at, e.duration_seconds, e.is_billable FROM time_entries e
         JOIN tasks t ON t.id = e.task_id JOIN projects p ON p.id = t.project_id
        WHERE e.started_at >= ? AND ${inSpaces}`
    )
    .all(from, ...spaces);
  const now = Date.now();
  const secsIn = (a, b, billableOnly = false) =>
    entries
      .filter((e) => (!billableOnly || e.is_billable) && localDate(e.started_at) >= a && localDate(e.started_at) <= b)
      .reduce((s, e) => s + entrySeconds(e, now), 0);
  const timeNow = secsIn(p.start, p.end);
  const billableNow = secsIn(p.start, p.end, true);
  const chartDays = Array.from({ length: 14 }, (_, i) => addDays(today, i - 13));
  const timeByDay = chartDays.map((d0) => {
    const billable = secsIn(d0, d0, true);
    return { date: d0, billable, nonBillable: secsIn(d0, d0) - billable };
  });

  // Tasks by status, merged across spaces by name.
  const statusMap = new Map();
  for (const t of tasks) {
    const key = t.statusName;
    if (!statusMap.has(key)) statusMap.set(key, { name: key, color: t.statusColor, category: t.category, order: t.statusOrder, count: 0 });
    statusMap.get(key).count++;
  }
  const byStatus = [...statusMap.values()].sort((a, b) => a.order - b.order || a.name.localeCompare(b.name));

  // Workload: estimated hours of open tasks due this week, shared between assignees.
  const weekStart = mondayOf(today);
  const weekEnd = addDays(weekStart, 6);
  const capacityHours = Number(db.prepare("SELECT value FROM app_settings WHERE key = 'workload.capacity_hours'").get()?.value) || 40;
  const people = db
    .prepare(`SELECT u.id, ${displayName('')} AS name FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.status = 'active'`)
    .all();
  const load = new Map(people.map((u) => [u.id, { id: u.id, name: u.name, minutes: 0, tasks: 0 }]));
  for (const t of tasks) {
    if (isDone(t)) continue;
    const s = t.startDate ?? t.dueDate;
    const e = t.dueDate ?? t.startDate;
    if (!s || e < weekStart || s > weekEnd) continue;
    for (const share of assigneeEstimates(db, t.id)) {
      const row = load.get(share.userId);
      if (!row) continue;
      row.minutes += share.minutes;
      row.tasks++;
    }
  }
  const workload = [...load.values()]
    .filter((r) => r.tasks > 0)
    .map((r) => ({ ...r, hours: Math.round((r.minutes / 60) * 10) / 10 }))
    .sort((a, b) => b.hours - a.hours || a.name.localeCompare(b.name));

  // Overdue tasks: most urgent first.
  const overdueList = tasks
    .filter((t) => !isDone(t) && t.dueDate && t.dueDate < today)
    .sort((a, b) => (a.priority ?? 9) - (b.priority ?? 9) || a.dueDate.localeCompare(b.dueDate));
  const firstAssignee = db.prepare(
    `SELECT ${displayName('')} AS name FROM task_assignees a JOIN users u ON u.id = a.user_id LEFT JOIN user_profiles p ON p.user_id = u.id
      WHERE a.task_id = ? ORDER BY a.assigned_at LIMIT 1`
  );
  const overdue = overdueList.slice(0, 6).map((t) => ({
    id: t.id,
    title: t.title,
    projectId: t.projectId,
    projectName: t.projectName,
    assignee: firstAssignee.get(t.id)?.name ?? null,
    dueDate: t.dueDate,
    priority: t.priority
  }));

  // Recent activity on tasks in these spaces.
  const activity = db
    .prepare(
      `SELECT l.id, l.action, l.details, l.created_at AS createdAt, l.user_id AS userId,
              COALESCE(up.display_name, u.username) AS who, t.id AS taskId, t.title, t.project_id AS projectId
         FROM activity_log l JOIN tasks t ON t.id = l.entity_id AND l.entity_type = 'task'
         JOIN projects p ON p.id = t.project_id
         LEFT JOIN users u ON u.id = l.user_id LEFT JOIN user_profiles up ON up.user_id = l.user_id
        WHERE ${inSpaces} AND l.action IN (${Object.keys(ACTIVITY_TEXT).map(() => '?').join(',')})
        ORDER BY l.id DESC LIMIT 6`
    )
    .all(...spaces, ...Object.keys(ACTIVITY_TEXT))
    .map((a) => {
      const details = a.details ? JSON.parse(a.details) : {};
      let verb = ACTIVITY_TEXT[a.action];
      let suffix = '';
      if (a.action === 'status_changed' && details.name) suffix = ` to ${details.name}`;
      if (a.action === 'time_tracked' && details.seconds) verb = `logged ${formatHours(details.seconds)} on`;
      if (a.action === 'status_changed' && ['done', 'closed'].includes(db.prepare('SELECT category FROM statuses WHERE id = ?').get(details.statusId)?.category)) {
        verb = 'completed';
        suffix = '';
      }
      return { id: a.id, who: a.who ?? 'Someone', verb, title: a.title, suffix, taskId: a.taskId, projectId: a.projectId, createdAt: a.createdAt };
    });

  const goals = listGoals(db, userId).slice(0, 4);

  return {
    id: d.id,
    name: d.name,
    isPrivate: !!d.is_private,
    canEdit: d.created_by === userId || hasPermission(db, userId, 'dashboards.manage'),
    filters: { range, spaceId: filters.spaceId ?? null },
    period: p,
    widgets: widgets.map((w) =>
      w.type === 'time_report' ? { ...w, report: timeReport(db, userId, { ...w.config, from: p.start, to: p.end, spaceId: filters.spaceId }) } : w
    ),
    spaces: visibleSpaces(db, userId).map((s) => ({ id: s.id, name: s.name })),
    data: {
      stats: {
        open: { value: openNow, delta: openNow - openAt(addDays(p.start, -1)) },
        overdue: { value: overdueNow, delta: overdueNow - overdueAt(p.start) },
        completed: { value: doneNow, previous: donePrev },
        time: { seconds: timeNow, billableSeconds: billableNow }
      },
      byStatus,
      totalTasks: tasks.length,
      timeByDay,
      workload,
      capacityHours,
      overdue,
      overdueCount: overdueList.length,
      goals,
      activity
    }
  };
}

function formatHours(seconds) {
  const h = Math.floor(seconds / 3600);
  const m = Math.round((seconds % 3600) / 60);
  return h ? `${h}h${m ? ` ${m}m` : ''}` : `${m}m`;
}

export { formatHours };

// Automations (step 3, part 4): "when this happens to a task, do that".
// Rules live on a space, folder or project and apply to every task inside.
// Actions run as the person who made the rule, through the same service
// functions as the UI, so access checks and activity logging still apply.
import { randomUUID } from 'node:crypto';
import { AuthError, hasPermission } from './auth.js';
import {
  addComment,
  getFolderRow,
  getProjectRow,
  getTaskRow,
  notFound,
  notify,
  requireEdit,
  requirePermission,
  spaceAccess,
  text,
  updateTask
} from './work.js';
import { addDays, localToday } from './recurrence.js';

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

export const TRIGGERS = {
  task_created: 'A task is created',
  status_changed: 'Status changes',
  priority_changed: 'Priority changes',
  assignee_added: 'Someone is assigned',
  comment_added: 'A comment is added',
  all_subtasks_done: 'All subtasks are done',
  due_date_arrives: 'The due date arrives',
  task_overdue: 'A task becomes overdue'
};

export const ACTIONS = {
  set_status: 'Change status',
  set_priority: 'Set priority',
  assign: 'Assign someone',
  unassign_all: 'Remove all assignees',
  add_tag: 'Add a tag',
  add_comment: 'Post a comment',
  notify: 'Send a notification',
  set_due_in: 'Set the due date'
};

// Automations can start other automations, but only a few levels deep.
let depth = 0;
const MAX_DEPTH = 3;

// ---------------------------------------------------------------------------
// Where a rule lives
// ---------------------------------------------------------------------------
function locate(db, userId, location) {
  if (location?.type === 'space') {
    spaceAccess(db, userId, location.id);
    return { spaceId: location.id, cols: { space_id: location.id } };
  }
  if (location?.type === 'folder') {
    const f = getFolderRow(db, location.id);
    spaceAccess(db, userId, f.spaceId);
    return { spaceId: f.spaceId, cols: { folder_id: f.id } };
  }
  if (location?.type === 'project') {
    const p = getProjectRow(db, location.id);
    spaceAccess(db, userId, p.spaceId);
    return { spaceId: p.spaceId, cols: { project_id: p.id } };
  }
  throw new AuthError('Pick a space, folder or project.');
}

function shape(db, a) {
  const where = a.project_id
    ? { type: 'project', id: a.project_id, name: db.prepare('SELECT name FROM projects WHERE id = ?').get(a.project_id)?.name }
    : a.folder_id
      ? { type: 'folder', id: a.folder_id, name: db.prepare('SELECT name FROM folders WHERE id = ?').get(a.folder_id)?.name }
      : { type: 'space', id: a.space_id, name: db.prepare('SELECT name FROM spaces WHERE id = ?').get(a.space_id)?.name };
  const last = db.prepare('SELECT status, message, ran_at AS ranAt FROM automation_runs WHERE automation_id = ? ORDER BY id DESC LIMIT 1').get(a.id);
  return {
    id: a.id,
    name: a.name,
    enabled: !!a.is_enabled,
    trigger: a.trigger_type,
    triggerConfig: JSON.parse(a.trigger_config || '{}'),
    actions: JSON.parse(a.actions || '[]'),
    location: where,
    runCount: a.run_count,
    lastRunAt: a.last_run_at,
    lastRun: last ?? null
  };
}

/**
 * Rules for a space, folder or project, including the ones it inherits from
 * its folder and space (marked inherited: true).
 */
export function listAutomations(db, userId, location) {
  const { spaceId } = locate(db, userId, location);
  let rows = [];
  if (location.type === 'project') {
    const p = getProjectRow(db, location.id);
    rows = db
      .prepare('SELECT * FROM automations WHERE project_id = ? OR folder_id IS ? OR space_id = ? ORDER BY created_at')
      .all(p.id, p.folderId ?? null, p.spaceId);
    rows = rows.filter((a) => a.project_id || (a.folder_id && a.folder_id === p.folderId) || a.space_id);
  } else if (location.type === 'folder') {
    rows = db.prepare('SELECT * FROM automations WHERE folder_id = ? OR space_id = ? ORDER BY created_at').all(location.id, spaceId);
  } else {
    rows = db.prepare('SELECT * FROM automations WHERE space_id = ? ORDER BY created_at').all(location.id);
  }
  const here = { space: 'space_id', folder: 'folder_id', project: 'project_id' }[location.type];
  const canManage = hasPermission(db, userId, 'automations.manage');
  return {
    automations: rows.map((a) => ({ ...shape(db, a), inherited: a[here] !== location.id })),
    canManage,
    options: {
      statuses: db.prepare('SELECT id, name, color FROM statuses WHERE space_id = ? ORDER BY sort_order').all(spaceId),
      users: db
        .prepare(
          `SELECT u.id, COALESCE(p.display_name, u.username) AS displayName FROM users u
             LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.status = 'active' ORDER BY displayName COLLATE NOCASE`
        )
        .all()
    }
  };
}

function cleanRule(db, spaceId, input) {
  const name = text(input.name, 'name', 'name', 120);
  if (!TRIGGERS[input.trigger]) throw new AuthError('Pick when the automation runs.', 'trigger');
  const statusOk = (id) => !!db.prepare('SELECT 1 FROM statuses WHERE id = ? AND space_id = ?').get(id, spaceId);
  const userOk = (id) => !!db.prepare("SELECT 1 FROM users WHERE id = ? AND status = 'active'").get(id);
  const tc = {};
  const cfg = input.triggerConfig ?? {};
  if (input.trigger === 'status_changed' && cfg.toStatusId) {
    if (!statusOk(cfg.toStatusId)) throw new AuthError('Pick one of this space’s statuses.', 'trigger');
    tc.toStatusId = cfg.toStatusId;
  }
  if (input.trigger === 'priority_changed' && cfg.to) {
    if (![1, 2, 3, 4].includes(Number(cfg.to))) throw new AuthError('Pick a priority.', 'trigger');
    tc.to = Number(cfg.to);
  }
  const actions = Array.isArray(input.actions) ? input.actions : [];
  if (!actions.length) throw new AuthError('Add at least one action.', 'actions');
  if (actions.length > 10) throw new AuthError('Use at most 10 actions.', 'actions');
  const clean = actions.map((a) => {
    if (!ACTIONS[a?.type]) throw new AuthError('Pick what each action does.', 'actions');
    if (a.type === 'set_status') {
      if (!statusOk(a.statusId)) throw new AuthError('Pick the status to change to.', 'actions');
      return { type: a.type, statusId: a.statusId };
    }
    if (a.type === 'set_priority') {
      const p = a.priority === null || a.priority === '' ? null : Number(a.priority);
      if (p !== null && ![1, 2, 3, 4].includes(p)) throw new AuthError('Pick a priority.', 'actions');
      return { type: a.type, priority: p };
    }
    if (a.type === 'assign') {
      if (!userOk(a.userId)) throw new AuthError('Pick who to assign.', 'actions');
      return { type: a.type, userId: a.userId };
    }
    if (a.type === 'add_tag') {
      const tag = typeof a.tag === 'string' ? a.tag.trim() : '';
      if (!tag || tag.length > 40) throw new AuthError('Enter a tag (up to 40 characters).', 'actions');
      return { type: a.type, tag };
    }
    if (a.type === 'add_comment') {
      const body = typeof a.text === 'string' ? a.text.trim() : '';
      if (!body || body.length > 2000) throw new AuthError('Enter the comment to post.', 'actions');
      return { type: a.type, text: body };
    }
    if (a.type === 'notify') {
      const to = a.to === 'assignees' || a.to === 'creator' ? a.to : userOk(a.to) ? a.to : null;
      if (!to) throw new AuthError('Pick who to notify.', 'actions');
      const message = typeof a.message === 'string' ? a.message.trim().slice(0, 200) : '';
      return { type: a.type, to, message };
    }
    if (a.type === 'set_due_in') {
      const days = Number(a.days);
      if (!Number.isInteger(days) || days < 0 || days > 365) throw new AuthError('Use 0 to 365 days.', 'actions');
      return { type: a.type, days };
    }
    return { type: a.type };
  });
  return { name, trigger: input.trigger, triggerConfig: tc, actions: clean };
}

/** input: { location: {type,id}, name, trigger, triggerConfig, actions: [...] } */
export function createAutomation(db, userId, input = {}) {
  requirePermission(db, userId, 'automations.manage', 'Your role cannot set up automations.');
  const { spaceId, cols } = locate(db, userId, input.location);
  requireEdit(db, userId, spaceId);
  const r = cleanRule(db, spaceId, input);
  const id = randomUUID();
  const [col, val] = Object.entries(cols)[0];
  db.prepare(
    `INSERT INTO automations (id, ${col}, name, trigger_type, trigger_config, actions, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, val, r.name, r.trigger, JSON.stringify(r.triggerConfig), JSON.stringify(r.actions), userId);
  return shape(db, db.prepare('SELECT * FROM automations WHERE id = ?').get(id));
}

function getRule(db, userId, id) {
  const a = db.prepare('SELECT * FROM automations WHERE id = ?').get(id);
  if (!a) throw notFound('automation');
  const spaceId = a.space_id ?? (a.folder_id ? getFolderRow(db, a.folder_id).spaceId : getProjectRow(db, a.project_id).spaceId);
  requirePermission(db, userId, 'automations.manage', 'Your role cannot change automations.');
  requireEdit(db, userId, spaceId);
  return { a, spaceId };
}

/** patch: { enabled } or a full rule { name, trigger, triggerConfig, actions }. */
export function updateAutomation(db, userId, id, patch = {}) {
  const { a, spaceId } = getRule(db, userId, id);
  if ('enabled' in patch && Object.keys(patch).length === 1) {
    db.prepare(`UPDATE automations SET is_enabled = ?, updated_at = ${NOW} WHERE id = ?`).run(patch.enabled ? 1 : 0, id);
  } else {
    const r = cleanRule(db, spaceId, {
      name: a.name,
      trigger: a.trigger_type,
      triggerConfig: JSON.parse(a.trigger_config),
      actions: JSON.parse(a.actions),
      ...patch
    });
    db.prepare(`UPDATE automations SET name = ?, trigger_type = ?, trigger_config = ?, actions = ?, updated_at = ${NOW} WHERE id = ?`).run(
      r.name, r.trigger, JSON.stringify(r.triggerConfig), JSON.stringify(r.actions), id
    );
  }
  return shape(db, db.prepare('SELECT * FROM automations WHERE id = ?').get(id));
}

export function deleteAutomation(db, userId, id) {
  getRule(db, userId, id);
  db.prepare('DELETE FROM automations WHERE id = ?').run(id);
  return true;
}

// ---------------------------------------------------------------------------
// Running rules
// ---------------------------------------------------------------------------
function rulesFor(db, taskId, trigger) {
  const t = db
    .prepare('SELECT t.id, p.id AS projectId, p.folder_id AS folderId, p.space_id AS spaceId FROM tasks t JOIN projects p ON p.id = t.project_id WHERE t.id = ?')
    .get(taskId);
  if (!t) return [];
  return db
    .prepare(
      `SELECT * FROM automations WHERE is_enabled = 1 AND trigger_type = ?
          AND (project_id = ? OR (folder_id IS NOT NULL AND folder_id = ?) OR space_id = ?)
        ORDER BY created_at`
    )
    .all(trigger, t.projectId, t.folderId ?? null, t.spaceId);
}

function matches(rule, event) {
  const cfg = JSON.parse(rule.trigger_config || '{}');
  if (rule.trigger_type === 'status_changed' && cfg.toStatusId) return event.statusId === cfg.toStatusId;
  if (rule.trigger_type === 'priority_changed' && cfg.to) return event.priority === cfg.to;
  return true;
}

function record(db, rule, taskId, status, message) {
  db.prepare('INSERT INTO automation_runs (automation_id, task_id, status, message) VALUES (?, ?, ?, ?)').run(rule.id, taskId, status, message ?? null);
  if (status === 'success') {
    db.prepare(`UPDATE automations SET run_count = run_count + 1, last_run_at = ${NOW} WHERE id = ?`).run(rule.id);
  }
}

function runActions(db, rule, taskId) {
  const actor = rule.created_by;
  if (!actor) throw new AuthError('The person who made this automation no longer exists.');
  const actions = JSON.parse(rule.actions || '[]');
  for (const a of actions) {
    const current = getTaskRow(db, taskId);
    if (a.type === 'set_status') updateTask(db, actor, taskId, { statusId: a.statusId });
    if (a.type === 'set_priority') updateTask(db, actor, taskId, { priority: a.priority });
    if (a.type === 'assign') {
      const ids = db.prepare('SELECT user_id AS id FROM task_assignees WHERE task_id = ?').all(taskId).map((r) => r.id);
      if (!ids.includes(a.userId)) updateTask(db, actor, taskId, { assigneeIds: [...ids, a.userId] });
    }
    if (a.type === 'unassign_all') updateTask(db, actor, taskId, { assigneeIds: [] });
    if (a.type === 'add_tag') {
      const names = db
        .prepare('SELECT g.name FROM task_tags tt JOIN tags g ON g.id = tt.tag_id WHERE tt.task_id = ?')
        .all(taskId)
        .map((r) => r.name);
      if (!names.some((n) => n.toLowerCase() === a.tag.toLowerCase())) updateTask(db, actor, taskId, { tags: [...names, a.tag] });
    }
    if (a.type === 'add_comment') addComment(db, actor, taskId, a.text);
    if (a.type === 'set_due_in') updateTask(db, actor, taskId, { dueDate: addDays(localToday(), a.days) });
    if (a.type === 'notify') {
      const people =
        a.to === 'assignees'
          ? db.prepare('SELECT user_id AS id FROM task_assignees WHERE task_id = ?').all(taskId).map((r) => r.id)
          : a.to === 'creator'
            ? [current.createdBy]
            : [a.to];
      const title = a.message ? `${current.title}: ${a.message}` : `Automation “${rule.name}” ran on ${current.title}`;
      for (const id of people) notify(db, id, null, 'automation', taskId, title);
    }
  }
}

/**
 * Runs the rules that match an event. event: { type, taskId, statusId?, priority? }.
 * Never throws: a failed rule is recorded in automation_runs.
 */
export function runAutomations(db, event) {
  if (!event?.taskId || !TRIGGERS[event.type]) return 0;
  // Comments posted by an automation do not start comment rules again.
  if (event.type === 'comment_added' && depth > 0) return 0;
  let ran = 0;
  for (const rule of rulesFor(db, event.taskId, event.type)) {
    if (!matches(rule, event)) continue;
    if (depth >= MAX_DEPTH) {
      record(db, rule, event.taskId, 'skipped', 'Stopped: automations were starting each other in a loop.');
      continue;
    }
    depth++;
    try {
      db.transaction(() => runActions(db, rule, event.taskId))();
      record(db, rule, event.taskId, 'success');
      ran++;
    } catch (err) {
      record(db, rule, event.taskId, 'failed', err instanceof AuthError ? err.message : 'Something went wrong.');
      if (!(err instanceof AuthError)) console.error(err);
    } finally {
      depth--;
    }
  }
  return ran;
}

/** Daily: "due date arrives" and "task becomes overdue" rules, once per task per day. */
export function runDateAutomations(db, now = new Date()) {
  const today = localToday(now);
  const key = 'automations.dates_checked_on';
  if (db.prepare('SELECT value FROM app_settings WHERE key = ?').get(key)?.value === today) return 0;
  db.prepare('INSERT INTO app_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, today);
  const open = (cmp) =>
    db
      .prepare(
        `SELECT t.id FROM tasks t JOIN statuses s ON s.id = t.status_id JOIN projects p ON p.id = t.project_id
          WHERE t.archived_at IS NULL AND p.archived_at IS NULL AND s.category NOT IN ('done', 'closed') AND t.due_date ${cmp} ?`
      )
      .all(today)
      .map((r) => r.id);
  let ran = 0;
  for (const id of open('=')) ran += runAutomations(db, { type: 'due_date_arrives', taskId: id });
  // Overdue: tasks due yesterday became overdue today.
  for (const id of open('<').filter((tid) => db.prepare('SELECT due_date AS d FROM tasks WHERE id = ?').get(tid).d === addDays(today, -1))) {
    ran += runAutomations(db, { type: 'task_overdue', taskId: id });
  }
  return ran;
}

// Core work (step 3, part 1): folders, projects, tasks and subtasks, task
// details, comments with @mentions, checklists and attachments.
// Pure functions over a database handle so they can be tested in plain Node.
// Every function takes the signed-in user's id first and checks access.
import { randomUUID } from 'node:crypto';
import { AuthError, hasPermission } from './auth.js';
import { afterStatusChange, taskExtras, viewExtras } from './planning.js';
import { canTrackIn, clearAssigneeEstimates, taskTime } from './time.js';
import { runAutomations } from './automations.js';
import { clientOf } from './clients.js';

const MAX_NAME = 120;
const MAX_TITLE = 500;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
export function text(value, field, label, max = MAX_NAME) {
  const v = typeof value === 'string' ? value.trim() : '';
  if (!v) throw new AuthError(`Enter a ${label}.`, field);
  if (v.length > max) throw new AuthError(`Keep the ${label} under ${max} characters.`, field);
  return v;
}

export function optionalDate(value, field) {
  if (value === null || value === undefined || value === '') return null;
  if (typeof value !== 'string' || !DATE_RE.test(value) || Number.isNaN(Date.parse(value))) {
    throw new AuthError('Use a date like 2026-12-31.', field);
  }
  return value;
}

export function log(db, userId, type, id, action, details) {
  db.prepare(
    'INSERT INTO activity_log (user_id, entity_type, entity_id, action, details) VALUES (?, ?, ?, ?, ?)'
  ).run(userId, type, id, action, details ? JSON.stringify(details) : null);
}

export function notFound(what) {
  return new AuthError(`That ${what} no longer exists. It may have been deleted.`);
}

/**
 * Throws unless the user can see the space; returns the user's access level
 * there: 'full' with spaces.manage or spaces.view_all, otherwise their
 * membership level, or 'edit' for a public space they are not a member of.
 */
export function spaceAccess(db, userId, spaceId) {
  const space = db.prepare('SELECT id, is_private FROM spaces WHERE id = ? AND archived_at IS NULL').get(spaceId);
  if (!space) throw notFound('space');
  if (hasPermission(db, userId, 'spaces.manage') || hasPermission(db, userId, 'spaces.view_all')) return 'full';
  const member = db.prepare('SELECT access_level FROM space_members WHERE space_id = ? AND user_id = ?').get(spaceId, userId);
  if (member) return member.access_level;
  if (space.is_private) throw notFound('space');
  // Guests only see spaces they were invited to.
  const role = db.prepare('SELECT role_id FROM users WHERE id = ?').get(userId)?.role_id;
  if (role === 'role_guest') throw notFound('space');
  return 'edit';
}

export const canEdit = (level) => level === 'edit' || level === 'full';
export const canComment = (level) => level !== 'view';

export function requireEdit(db, userId, spaceId) {
  if (!canEdit(spaceAccess(db, userId, spaceId))) {
    throw new AuthError('You can only view this space. Ask its owner for edit access.');
  }
}

export function requirePermission(db, userId, key, message) {
  if (!hasPermission(db, userId, key)) throw new AuthError(message);
}

export function nextOrder(db, sql, ...args) {
  return db.prepare(sql).get(...args).n;
}

export function getFolderRow(db, folderId) {
  const row = db.prepare('SELECT id, space_id AS spaceId, name FROM folders WHERE id = ? AND archived_at IS NULL').get(folderId);
  if (!row) throw notFound('folder');
  return row;
}

export function getProjectRow(db, projectId) {
  const row = db
    .prepare(
      `SELECT id, space_id AS spaceId, folder_id AS folderId, name, created_by AS createdBy
         FROM projects WHERE id = ? AND archived_at IS NULL`
    )
    .get(projectId);
  if (!row) throw notFound('project');
  return row;
}

export function getTaskRow(db, taskId) {
  const row = db
    .prepare(
      `SELECT t.id, t.project_id AS projectId, t.parent_task_id AS parentTaskId, t.title,
              t.status_id AS statusId, t.created_by AS createdBy, p.space_id AS spaceId
         FROM tasks t JOIN projects p ON p.id = t.project_id
        WHERE t.id = ? AND t.archived_at IS NULL`
    )
    .get(taskId);
  if (!row) throw notFound('task');
  return row;
}

/** Can the user change this task? Needs edit access to the space and either
 *  tasks.edit_any, or to have created it, or to be assigned to it. */
export function requireTaskEdit(db, userId, task) {
  requireEdit(db, userId, task.spaceId);
  if (hasPermission(db, userId, 'tasks.edit_any') || task.createdBy === userId) return;
  const assigned = db.prepare('SELECT 1 FROM task_assignees WHERE task_id = ? AND user_id = ?').get(task.id, userId);
  if (!assigned) throw new AuthError('Your role can only change tasks you created or are assigned to.');
}

// ---------------------------------------------------------------------------
// Spaces (rename and delete; creating is in workspace.js)
// ---------------------------------------------------------------------------
/** Renaming a space or changing its client needs full access to it. */
export function requireSpaceManage(db, userId, spaceId, message = 'Only people with full access to the space can change it.') {
  const level = spaceAccess(db, userId, spaceId);
  if (level !== 'full' && !hasPermission(db, userId, 'spaces.manage')) throw new AuthError(message);
}

export function renameSpace(db, userId, spaceId, name) {
  requireSpaceManage(db, userId, spaceId, 'Only people with full access to the space can rename it.');
  const clean = text(name, 'name', 'name', 80);
  db.prepare("UPDATE spaces SET name = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?").run(clean, spaceId);
  log(db, userId, 'space', spaceId, 'renamed', { name: clean });
  return { id: spaceId, name: clean };
}

export function deleteSpace(db, userId, spaceId) {
  requireSpaceManage(db, userId, spaceId, 'Only people with full access to the space can delete it.');
  db.transaction(() => {
    db.prepare('DELETE FROM user_favorites WHERE entity_id = ? OR entity_id IN (SELECT id FROM folders WHERE space_id = ?) OR entity_id IN (SELECT id FROM projects WHERE space_id = ?)').run(spaceId, spaceId, spaceId);
    db.prepare('DELETE FROM spaces WHERE id = ?').run(spaceId);
    log(db, userId, 'space', spaceId, 'deleted');
  })();
  return true;
}

// ---------------------------------------------------------------------------
// Folders
// ---------------------------------------------------------------------------
export function createFolder(db, userId, input) {
  requirePermission(db, userId, 'folders.manage', 'Your role cannot create folders.');
  requireEdit(db, userId, input?.spaceId);
  const name = text(input?.name, 'name', 'name');
  const id = randomUUID();
  const order = nextOrder(db, 'SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM folders WHERE space_id = ?', input.spaceId);
  db.prepare('INSERT INTO folders (id, space_id, name, sort_order, created_by) VALUES (?, ?, ?, ?, ?)').run(
    id, input.spaceId, name, order, userId
  );
  log(db, userId, 'folder', id, 'created', { name });
  return { id, spaceId: input.spaceId, name };
}

export function renameFolder(db, userId, folderId, name) {
  const folder = getFolderRow(db, folderId);
  requirePermission(db, userId, 'folders.manage', 'Your role cannot rename folders.');
  requireEdit(db, userId, folder.spaceId);
  const clean = text(name, 'name', 'name');
  db.prepare("UPDATE folders SET name = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?").run(clean, folderId);
  log(db, userId, 'folder', folderId, 'renamed', { name: clean });
  return { ...folder, name: clean };
}

/** Deletes the folder and, like ClickUp, every project and task inside it. */
export function deleteFolder(db, userId, folderId) {
  const folder = getFolderRow(db, folderId);
  requirePermission(db, userId, 'folders.manage', 'Your role cannot delete folders.');
  requireEdit(db, userId, folder.spaceId);
  db.transaction(() => {
    db.prepare("DELETE FROM user_favorites WHERE (entity_type = 'folder' AND entity_id = ?) OR (entity_type = 'project' AND entity_id IN (SELECT id FROM projects WHERE folder_id = ?))").run(folderId, folderId);
    db.prepare('DELETE FROM folders WHERE id = ?').run(folderId);
    log(db, userId, 'folder', folderId, 'deleted', { name: folder.name });
  })();
  return true;
}

// ---------------------------------------------------------------------------
// Projects
// ---------------------------------------------------------------------------
export function createProject(db, userId, input) {
  requirePermission(db, userId, 'projects.create', 'Your role cannot create projects.');
  let spaceId = input?.spaceId;
  const folderId = input?.folderId || null;
  if (folderId) spaceId = getFolderRow(db, folderId).spaceId;
  requireEdit(db, userId, spaceId);
  const name = text(input?.name, 'name', 'name');
  const id = randomUUID();
  const order = nextOrder(db, 'SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM projects WHERE space_id = ?', spaceId);
  db.prepare(
    'INSERT INTO projects (id, space_id, folder_id, name, sort_order, owner_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)'
  ).run(id, spaceId, folderId, name, order, userId, userId);
  log(db, userId, 'project', id, 'created', { name });
  return { id, spaceId, folderId, name };
}

export function requireProjectManage(db, userId, project) {
  requireEdit(db, userId, project.spaceId);
  if (!hasPermission(db, userId, 'projects.manage') && project.createdBy !== userId) {
    throw new AuthError('Your role can only change projects you created.');
  }
}

export function renameProject(db, userId, projectId, name) {
  const project = getProjectRow(db, projectId);
  requireProjectManage(db, userId, project);
  const clean = text(name, 'name', 'name');
  db.prepare("UPDATE projects SET name = ?, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?").run(clean, projectId);
  log(db, userId, 'project', projectId, 'renamed', { name: clean });
  return { id: projectId, name: clean };
}

export function deleteProject(db, userId, projectId) {
  const project = getProjectRow(db, projectId);
  requireProjectManage(db, userId, project);
  db.transaction(() => {
    db.prepare("DELETE FROM user_favorites WHERE entity_type = 'project' AND entity_id = ?").run(projectId);
    db.prepare('DELETE FROM projects WHERE id = ?').run(projectId);
    log(db, userId, 'project', projectId, 'deleted', { name: project.name });
  })();
  return true;
}

// ---------------------------------------------------------------------------
// Reading work: a scope is a space, folder or project
// ---------------------------------------------------------------------------
function scopeInfo(db, userId, scope) {
  if (scope?.type === 'space') {
    const level = spaceAccess(db, userId, scope.id);
    const s = db.prepare('SELECT id, name, kind FROM spaces WHERE id = ?').get(scope.id);
    return { level, spaceId: s.id, space: s, folder: null, project: null, where: 'p.space_id = ?', arg: s.id };
  }
  if (scope?.type === 'folder') {
    const f = getFolderRow(db, scope.id);
    const level = spaceAccess(db, userId, f.spaceId);
    const s = db.prepare('SELECT id, name, kind FROM spaces WHERE id = ?').get(f.spaceId);
    return { level, spaceId: s.id, space: s, folder: f, project: null, where: 'p.folder_id = ?', arg: f.id };
  }
  if (scope?.type === 'project') {
    const p = getProjectRow(db, scope.id);
    const level = spaceAccess(db, userId, p.spaceId);
    const s = db.prepare('SELECT id, name, kind FROM spaces WHERE id = ?').get(p.spaceId);
    const f = p.folderId ? getFolderRow(db, p.folderId) : null;
    return { level, spaceId: s.id, space: s, folder: f, project: p, where: 'p.id = ?', arg: p.id };
  }
  throw new AuthError('Pick a space, folder or project.');
}

/** Statuses, tags and people that the pickers of a space offer. */
// SQL test: can user u open space @spaceId? Same rules as spaceAccess: a
// member, anyone with spaces.manage or spaces.view_all, or anyone but a
// guest when the space is not private.
export const CAN_SEE_SPACE = `(
  EXISTS (SELECT 1 FROM space_members m WHERE m.space_id = @spaceId AND m.user_id = u.id)
  OR EXISTS (SELECT 1 FROM role_permissions rp WHERE rp.role_id = u.role_id
              AND rp.permission_key IN ('spaces.manage', 'spaces.view_all'))
  OR ((SELECT is_private FROM spaces WHERE id = @spaceId) = 0 AND u.role_id <> 'role_guest'))`;

export function getSpaceOptions(db, spaceId) {
  return {
    statuses: db
      .prepare('SELECT id, name, color, category FROM statuses WHERE space_id = ? ORDER BY sort_order')
      .all(spaceId),
    tags: db.prepare('SELECT id, name, color FROM tags WHERE space_id = ? ORDER BY name COLLATE NOCASE').all(spaceId),
    users: db
      .prepare(
        `SELECT u.id, u.username, COALESCE(p.display_name, u.username) AS displayName
           FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id
          WHERE u.status = 'active' AND ${CAN_SEE_SPACE}
          ORDER BY displayName COLLATE NOCASE`
      )
      .all({ spaceId })
  };
}

export function attachTaskExtras(db, tasks) {
  if (!tasks.length) return tasks;
  const ids = tasks.map((t) => t.id);
  const marks = ids.map(() => '?').join(',');
  const assignees = db
    .prepare(
      `SELECT a.task_id AS taskId, u.id, COALESCE(p.display_name, u.username) AS displayName
         FROM task_assignees a JOIN users u ON u.id = a.user_id
         LEFT JOIN user_profiles p ON p.user_id = u.id
        WHERE a.task_id IN (${marks}) ORDER BY a.assigned_at`
    )
    .all(...ids);
  const tags = db
    .prepare(
      `SELECT tt.task_id AS taskId, g.id, g.name, g.color FROM task_tags tt JOIN tags g ON g.id = tt.tag_id
        WHERE tt.task_id IN (${marks}) ORDER BY g.name COLLATE NOCASE`
    )
    .all(...ids);
  const checklist = db
    .prepare(
      `SELECT c.task_id AS taskId, COUNT(i.id) AS total, COALESCE(SUM(i.is_done), 0) AS done
         FROM checklists c LEFT JOIN checklist_items i ON i.checklist_id = c.id
        WHERE c.task_id IN (${marks}) GROUP BY c.task_id`
    )
    .all(...ids);
  const comments = db
    .prepare(`SELECT task_id AS taskId, COUNT(*) AS n FROM task_comments WHERE task_id IN (${marks}) GROUP BY task_id`)
    .all(...ids);
  const attachments = db
    .prepare(`SELECT task_id AS taskId, COUNT(*) AS n FROM attachments WHERE task_id IN (${marks}) GROUP BY task_id`)
    .all(...ids);
  const group = (rows) => {
    const m = new Map();
    for (const r of rows) {
      const { taskId, ...rest } = r;
      if (!m.has(taskId)) m.set(taskId, []);
      m.get(taskId).push(rest);
    }
    return m;
  };
  const a = group(assignees);
  const g = group(tags);
  const c = new Map(checklist.map((r) => [r.taskId, { total: r.total, done: r.done }]));
  const n = new Map(comments.map((r) => [r.taskId, r.n]));
  const f = new Map(attachments.map((r) => [r.taskId, r.n]));
  return tasks.map((t) => ({
    ...t,
    assignees: a.get(t.id) ?? [],
    tags: g.get(t.id) ?? [],
    checklist: c.get(t.id) ?? { total: 0, done: 0 },
    commentCount: n.get(t.id) ?? 0,
    attachmentCount: f.get(t.id) ?? 0
  }));
}

const TASK_COLUMNS = `t.id, t.project_id AS projectId, p.name AS projectName, t.parent_task_id AS parentTaskId,
  t.title, t.status_id AS statusId, t.priority, t.start_date AS startDate, t.due_date AS dueDate,
  t.sort_order AS sortOrder, t.completed_at AS completedAt, t.created_at AS createdAt,
  t.time_estimate_minutes AS timeEstimateMinutes,
  (SELECT COALESCE(SUM(COALESCE(e.duration_seconds, CAST((julianday('now') - julianday(e.started_at)) * 86400 AS INTEGER))), 0)
     FROM time_entries e WHERE e.task_id = t.id) AS trackedSeconds,
  (SELECT COALESCE(SUM(e.duration_seconds), 0) FROM time_entries e WHERE e.task_id = t.id AND e.is_billable = 1) AS billableSeconds,
  (SELECT COUNT(*) FROM tasks st WHERE st.parent_task_id = t.id AND st.archived_at IS NULL) AS subtaskCount`;

/**
 * Everything the list and board views of a space, folder or project need:
 * where it sits, its projects, the space's statuses/tags/people and all
 * tasks (top-level and subtasks) with assignees, tags and counts.
 */
export function getWork(db, userId, scope) {
  const info = scopeInfo(db, userId, scope);
  const projects = db
    .prepare(
      `SELECT p.id, p.name, p.folder_id AS folderId FROM projects p
        WHERE ${info.where} AND p.archived_at IS NULL ORDER BY p.sort_order, p.name COLLATE NOCASE`
    )
    .all(info.arg);
  const folders =
    scope.type === 'space'
      ? db
          .prepare('SELECT id, name FROM folders WHERE space_id = ? AND archived_at IS NULL ORDER BY sort_order, name COLLATE NOCASE')
          .all(info.spaceId)
      : [];
  const tasks = db
    .prepare(
      `SELECT ${TASK_COLUMNS} FROM tasks t JOIN projects p ON p.id = t.project_id
        WHERE ${info.where} AND t.archived_at IS NULL AND p.archived_at IS NULL
        ORDER BY t.sort_order, t.created_at`
    )
    .all(info.arg);
  return {
    scope: { type: scope.type, id: scope.id },
    space: info.space,
    folder: info.folder ? { id: info.folder.id, name: info.folder.name } : null,
    project: info.project ? { id: info.project.id, name: info.project.name } : null,
    access: info.level,
    canTrack: canTrackIn(db, userId, info.spaceId, info.level),
    client: clientOf(db, userId, { spaceId: info.spaceId, projectId: info.project?.id }),
    folders,
    projects,
    ...getSpaceOptions(db, info.spaceId),
    // Part 2: custom field values, dependencies and repeat flags.
    ...viewExtras(db, scope, info.spaceId, attachTaskExtras(db, tasks))
  };
}

// ---------------------------------------------------------------------------
// Tasks
// ---------------------------------------------------------------------------
export function statusIsDone(db, statusId) {
  const s = db.prepare('SELECT category FROM statuses WHERE id = ?').get(statusId);
  return s && (s.category === 'done' || s.category === 'closed');
}

function checkStatus(db, spaceId, statusId) {
  const ok = db.prepare('SELECT 1 FROM statuses WHERE id = ? AND space_id = ?').get(statusId, spaceId);
  if (!ok) throw new AuthError('Pick one of this space’s statuses.', 'statusId');
}

export function createTask(db, userId, input) {
  requirePermission(db, userId, 'tasks.create', 'Your role cannot create tasks.');
  let projectId = input?.projectId;
  const parentTaskId = input?.parentTaskId || null;
  if (parentTaskId) {
    const parent = getTaskRow(db, parentTaskId);
    if (parent.parentTaskId) throw new AuthError('Subtasks cannot have their own subtasks yet.');
    projectId = parent.projectId;
  }
  const project = getProjectRow(db, projectId);
  requireEdit(db, userId, project.spaceId);
  const title = text(input?.title, 'title', 'task name', MAX_TITLE);
  let statusId = input?.statusId;
  if (statusId) checkStatus(db, project.spaceId, statusId);
  else {
    statusId = db.prepare('SELECT id FROM statuses WHERE space_id = ? ORDER BY sort_order LIMIT 1').get(project.spaceId)?.id;
    if (!statusId) throw new AuthError('This space has no statuses.');
  }
  const priority = normalisePriority(input?.priority);
  const dueDate = optionalDate(input?.dueDate, 'dueDate');
  const id = randomUUID();
  const order = nextOrder(db, 'SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM tasks WHERE project_id = ?', projectId);
  db.transaction(() => {
    db.prepare(
      `INSERT INTO tasks (id, project_id, parent_task_id, status_id, title, priority, due_date, sort_order, created_by, completed_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now') END)`
    ).run(id, projectId, parentTaskId, statusId, title, priority, dueDate, order, userId, statusIsDone(db, statusId) ? 1 : 0);
    log(db, userId, 'task', id, 'created', { title });
  })();
  runAutomations(db, { type: 'task_created', taskId: id });
  return { id, projectId, parentTaskId, title, statusId };
}

export function normalisePriority(value) {
  if (value === null || value === undefined || value === '' || value === 0) return null;
  const n = Number(value);
  if (![1, 2, 3, 4].includes(n)) throw new AuthError('Pick a priority from the list.', 'priority');
  return n;
}

export function notify(db, recipientId, actorId, type, taskId, title, body) {
  if (!recipientId || recipientId === actorId) return;
  db.prepare(
    `INSERT INTO notifications (id, user_id, actor_id, type, entity_type, entity_id, title, body)
     VALUES (?, ?, ?, ?, 'task', ?, ?, ?)`
  ).run(randomUUID(), recipientId, actorId, type, taskId, title, body ?? null);
}

/**
 * Changes any of: title, description, statusId, priority, startDate,
 * dueDate, assigneeIds (replaces the list) and tags (names; replaces the
 * list, creating new tags in the space as needed).
 */
export function updateTask(db, userId, taskId, patch = {}) {
  const task = getTaskRow(db, taskId);
  requireTaskEdit(db, userId, task);
  const sets = [];
  const args = [];
  const changed = {};
  const put = (col, val, key) => {
    sets.push(`${col} = ?`);
    args.push(val);
    changed[key] = val;
  };

  if ('title' in patch) put('title', text(patch.title, 'title', 'task name', MAX_TITLE), 'title');
  if ('description' in patch) {
    const d = typeof patch.description === 'string' ? patch.description : '';
    if (d.length > 20000) throw new AuthError('Keep the description under 20,000 characters.', 'description');
    put('description', d.trim() ? d : null, 'description');
  }
  if ('priority' in patch) put('priority', normalisePriority(patch.priority), 'priority');
  if ('startDate' in patch) put('start_date', optionalDate(patch.startDate, 'startDate'), 'startDate');
  if ('dueDate' in patch) put('due_date', optionalDate(patch.dueDate, 'dueDate'), 'dueDate');
  if ('timeEstimateMinutes' in patch) {
    const v = patch.timeEstimateMinutes;
    const n = v === null || v === '' || v === undefined ? null : Math.round(Number(v));
    if (n !== null && (!Number.isFinite(n) || n < 0 || n > 100000)) throw new AuthError('Enter an estimate like 2h 30m.', 'timeEstimateMinutes');
    put('time_estimate_minutes', n, 'timeEstimateMinutes');
  }
  if ('sortOrder' in patch) {
    const n = Number(patch.sortOrder);
    if (!Number.isFinite(n)) throw new AuthError('Invalid position.');
    put('sort_order', n, 'sortOrder');
  }
  let statusChanged = false;
  const wasDone = statusIsDone(db, task.statusId);
  const priorityBefore = db.prepare('SELECT priority FROM tasks WHERE id = ?').get(taskId).priority;
  let added = [];
  if ('statusId' in patch && patch.statusId !== task.statusId) {
    checkStatus(db, task.spaceId, patch.statusId);
    put('status_id', patch.statusId, 'statusId');
    sets.push(`completed_at = CASE WHEN ? THEN COALESCE(completed_at, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) END`);
    args.push(statusIsDone(db, patch.statusId) ? 1 : 0);
    statusChanged = true;
  }

  const start = 'startDate' in patch ? changed.startDate : db.prepare('SELECT start_date AS d FROM tasks WHERE id = ?').get(taskId).d;
  const due = 'dueDate' in patch ? changed.dueDate : db.prepare('SELECT due_date AS d FROM tasks WHERE id = ?').get(taskId).d;
  if (start && due && start > due) throw new AuthError('The start date must be on or before the due date.', 'startDate');

  db.transaction(() => {
    if (sets.length) {
      db.prepare(
        `UPDATE tasks SET ${sets.join(', ')}, updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
      ).run(...args, taskId);
    }
    if ('timeEstimateMinutes' in changed) clearAssigneeEstimates(db, taskId);
    if (Array.isArray(patch.assigneeIds)) added = setAssignees(db, userId, task, patch.assigneeIds);
    if (Array.isArray(patch.tags)) setTags(db, task, patch.tags);
    if (statusChanged) {
      const name = db.prepare('SELECT name FROM statuses WHERE id = ?').get(patch.statusId).name;
      log(db, userId, 'task', taskId, 'status_changed', { statusId: patch.statusId, name });
      const people = db.prepare('SELECT user_id AS id FROM task_assignees WHERE task_id = ?').all(taskId);
      for (const p of people) notify(db, p.id, userId, 'status_changed', taskId, `${task.title} moved to ${name}`);
      // Unblock waiting tasks and create the next copy of a repeating task.
      afterStatusChange(db, userId, taskId, wasDone, statusIsDone(db, patch.statusId));
    } else if (sets.length) {
      log(db, userId, 'task', taskId, 'updated', changed);
    }
  })();

  // Part 4: automations that react to this change.
  if (statusChanged) {
    runAutomations(db, { type: 'status_changed', taskId, statusId: patch.statusId });
    if (task.parentTaskId && statusIsDone(db, patch.statusId)) {
      const open = db
        .prepare(
          `SELECT COUNT(*) AS n FROM tasks t JOIN statuses s ON s.id = t.status_id
            WHERE t.parent_task_id = ? AND t.archived_at IS NULL AND s.category NOT IN ('done', 'closed')`
        )
        .get(task.parentTaskId).n;
      if (!open) runAutomations(db, { type: 'all_subtasks_done', taskId: task.parentTaskId });
    }
  }
  if ('priority' in patch && changed.priority !== priorityBefore) {
    runAutomations(db, { type: 'priority_changed', taskId, priority: changed.priority });
  }
  if (added.length) runAutomations(db, { type: 'assignee_added', taskId, userIds: added });
  return getTask(db, userId, taskId);
}

export function setAssignees(db, userId, task, ids) {
  const wanted = [...new Set(ids.filter((x) => typeof x === 'string'))];
  const valid = wanted.filter((id) => db.prepare("SELECT 1 FROM users WHERE id = ? AND status = 'active'").get(id));
  const before = new Set(db.prepare('SELECT user_id AS id FROM task_assignees WHERE task_id = ?').all(task.id).map((r) => r.id));
  if (valid.length !== before.size || valid.some((id) => !before.has(id))) clearAssigneeEstimates(db, task.id);
  db.prepare(`DELETE FROM task_assignees WHERE task_id = ?`).run(task.id);
  const add = db.prepare('INSERT INTO task_assignees (task_id, user_id) VALUES (?, ?)');
  for (const id of valid) {
    add.run(task.id, id);
    if (!before.has(id)) notify(db, id, userId, 'assigned', task.id, `You were assigned to ${task.title}`);
  }
  return valid.filter((id) => !before.has(id));
}

export function setTags(db, task, names) {
  const clean = [...new Set(names.map((n) => (typeof n === 'string' ? n.trim() : '')).filter(Boolean))];
  if (clean.some((n) => n.length > 40)) throw new AuthError('Keep tags under 40 characters.', 'tags');
  db.prepare('DELETE FROM task_tags WHERE task_id = ?').run(task.id);
  const find = db.prepare('SELECT id FROM tags WHERE space_id = ? AND name = ? COLLATE NOCASE');
  const create = db.prepare('INSERT INTO tags (id, space_id, name) VALUES (?, ?, ?)');
  const link = db.prepare('INSERT OR IGNORE INTO task_tags (task_id, tag_id) VALUES (?, ?)');
  for (const name of clean) {
    let tagId = find.get(task.spaceId, name)?.id;
    if (!tagId) {
      tagId = randomUUID();
      create.run(tagId, task.spaceId, name);
    }
    link.run(task.id, tagId);
  }
}

export function deleteTask(db, userId, taskId) {
  const task = getTaskRow(db, taskId);
  requireEdit(db, userId, task.spaceId);
  if (!hasPermission(db, userId, 'tasks.delete') && task.createdBy !== userId) {
    throw new AuthError('Your role can only delete tasks you created.');
  }
  const files = db
    .prepare(
      `SELECT stored_path AS path FROM attachments
        WHERE task_id = ? OR task_id IN (SELECT id FROM tasks WHERE parent_task_id = ?)`
    )
    .all(taskId, taskId)
    .map((r) => r.path);
  db.transaction(() => {
    db.prepare("DELETE FROM user_favorites WHERE entity_type = 'task' AND entity_id = ?").run(taskId);
    db.prepare("DELETE FROM notifications WHERE entity_type = 'task' AND entity_id = ?").run(taskId);
    db.prepare('DELETE FROM tasks WHERE id = ?').run(taskId);
    log(db, userId, 'task', taskId, 'deleted', { title: task.title });
  })();
  return { files };
}

/** One task with everything the task page shows. */
export function getTask(db, userId, taskId) {
  const row = getTaskRow(db, taskId);
  const level = spaceAccess(db, userId, row.spaceId);
  const task = db
    .prepare(
      `SELECT ${TASK_COLUMNS}, t.description, t.created_by AS createdBy,
              COALESCE(cp.display_name, cu.username) AS createdByName,
              p.space_id AS spaceId, p.folder_id AS folderId,
              (SELECT title FROM tasks pt WHERE pt.id = t.parent_task_id) AS parentTitle
         FROM tasks t JOIN projects p ON p.id = t.project_id
         LEFT JOIN users cu ON cu.id = t.created_by
         LEFT JOIN user_profiles cp ON cp.user_id = t.created_by
        WHERE t.id = ?`
    )
    .get(taskId);
  const [withExtras] = attachTaskExtras(db, [task]);
  const subtasks = attachTaskExtras(
    db,
    db
      .prepare(
        `SELECT ${TASK_COLUMNS} FROM tasks t JOIN projects p ON p.id = t.project_id
          WHERE t.parent_task_id = ? AND t.archived_at IS NULL ORDER BY t.sort_order, t.created_at`
      )
      .all(taskId)
  );
  const space = db.prepare('SELECT id, name FROM spaces WHERE id = ?').get(task.spaceId);
  const folder = task.folderId ? db.prepare('SELECT id, name FROM folders WHERE id = ?').get(task.folderId) : null;
  return {
    ...withExtras,
    access: level,
    canEdit: canEdit(level),
    canComment: canComment(level) && hasPermission(db, userId, 'comments.create'),
    space,
    folder,
    client: clientOf(db, userId, { spaceId: task.spaceId, projectId: task.projectId }),
    subtasks,
    checklists: getChecklists(db, taskId),
    comments: getComments(db, taskId),
    attachments: db
      .prepare(
        `SELECT a.id, a.file_name AS fileName, a.mime_type AS mimeType, a.size_bytes AS size,
                a.created_at AS createdAt, COALESCE(p.display_name, u.username) AS uploadedBy
           FROM attachments a LEFT JOIN users u ON u.id = a.uploaded_by
           LEFT JOIN user_profiles p ON p.user_id = a.uploaded_by
          WHERE a.task_id = ? ORDER BY a.created_at`
      )
      .all(taskId),
    activity: db
      .prepare(
        `SELECT l.id, l.action, l.details, l.created_at AS createdAt, COALESCE(p.display_name, u.username) AS who
           FROM activity_log l LEFT JOIN users u ON u.id = l.user_id
           LEFT JOIN user_profiles p ON p.user_id = l.user_id
          WHERE l.entity_type = 'task' AND l.entity_id = ? ORDER BY l.id DESC LIMIT 30`
      )
      .all(taskId)
      .map((r) => ({ ...r, details: r.details ? JSON.parse(r.details) : null })),
    // Choices for the pickers (statuses, every tag in the space, people).
    options: getSpaceOptions(db, task.spaceId),
    // Part 2: custom fields, dependencies, repeat settings.
    ...taskExtras(db, userId, { id: taskId, projectId: task.projectId, access: level }),
    // Part 3: time tracked and the estimate.
    time: taskTime(db, userId, taskId)
  };
}

// ---------------------------------------------------------------------------
// Comments and @mentions
// ---------------------------------------------------------------------------
function getComments(db, taskId) {
  return db
    .prepare(
      `SELECT c.id, c.body, c.user_id AS userId, COALESCE(p.display_name, u.username) AS author,
              c.created_at AS createdAt, c.edited_at AS editedAt
         FROM task_comments c LEFT JOIN users u ON u.id = c.user_id
         LEFT JOIN user_profiles p ON p.user_id = c.user_id
        WHERE c.task_id = ? ORDER BY c.created_at`
    )
    .all(taskId);
}

/** Usernames written as @name in a comment, matched to active users. */
export function findMentions(db, body) {
  const names = new Set([...body.matchAll(/(^|[^\w.@-])@([a-zA-Z0-9._-]{3,32})/g)].map((m) => m[2].replace(/[.]+$/, '')));
  if (!names.size) return [];
  const find = db.prepare("SELECT id, username FROM users WHERE username = ? COLLATE NOCASE AND status = 'active'");
  return [...names].map((n) => find.get(n)).filter(Boolean);
}

export function addComment(db, userId, taskId, body) {
  const task = getTaskRow(db, taskId);
  const level = spaceAccess(db, userId, task.spaceId);
  if (!canComment(level) || !hasPermission(db, userId, 'comments.create')) {
    throw new AuthError('You cannot comment in this space.');
  }
  const clean = text(body, 'body', 'comment', 10000);
  const id = randomUUID();
  const author = db.prepare('SELECT COALESCE(p.display_name, u.username) AS n FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.id = ?').get(userId).n;
  db.transaction(() => {
    db.prepare('INSERT INTO task_comments (id, task_id, user_id, body) VALUES (?, ?, ?, ?)').run(id, taskId, userId, clean);
    for (const m of findMentions(db, clean)) {
      db.prepare('INSERT INTO mentions (id, user_id, author_id, comment_id) VALUES (?, ?, ?, ?)').run(randomUUID(), m.id, userId, id);
      notify(db, m.id, userId, 'mentioned', taskId, `${author} mentioned you on ${task.title}`, clean.slice(0, 200));
    }
    log(db, userId, 'task', taskId, 'commented');
  })();
  runAutomations(db, { type: 'comment_added', taskId, commentId: id });
  return getComments(db, taskId);
}

export function editComment(db, userId, commentId, body) {
  const c = db.prepare('SELECT id, task_id AS taskId, user_id AS userId FROM task_comments WHERE id = ?').get(commentId);
  if (!c) throw notFound('comment');
  if (c.userId !== userId) throw new AuthError('You can only edit your own comments.');
  const clean = text(body, 'body', 'comment', 10000);
  db.transaction(() => {
    db.prepare("UPDATE task_comments SET body = ?, edited_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?").run(clean, commentId);
    const had = new Set(db.prepare('SELECT user_id AS id FROM mentions WHERE comment_id = ?').all(commentId).map((r) => r.id));
    for (const m of findMentions(db, clean)) {
      if (had.has(m.id)) continue;
      db.prepare('INSERT INTO mentions (id, user_id, author_id, comment_id) VALUES (?, ?, ?, ?)').run(randomUUID(), m.id, userId, commentId);
      const title = db.prepare('SELECT title FROM tasks WHERE id = ?').get(c.taskId).title;
      notify(db, m.id, userId, 'mentioned', c.taskId, `You were mentioned on ${title}`, clean.slice(0, 200));
    }
  })();
  return getComments(db, c.taskId);
}

export function deleteComment(db, userId, commentId) {
  const c = db.prepare('SELECT id, task_id AS taskId, user_id AS userId FROM task_comments WHERE id = ?').get(commentId);
  if (!c) throw notFound('comment');
  const task = getTaskRow(db, c.taskId);
  if (c.userId !== userId && !(hasPermission(db, userId, 'tasks.edit_any') && canEdit(spaceAccess(db, userId, task.spaceId)))) {
    throw new AuthError('You can only delete your own comments.');
  }
  db.prepare('DELETE FROM task_comments WHERE id = ?').run(commentId);
  return getComments(db, c.taskId);
}

// ---------------------------------------------------------------------------
// Checklists
// ---------------------------------------------------------------------------
export function getChecklists(db, taskId) {
  const lists = db.prepare('SELECT id, name FROM checklists WHERE task_id = ? ORDER BY sort_order, created_at').all(taskId);
  const items = db.prepare(
    'SELECT id, text, is_done AS isDone FROM checklist_items WHERE checklist_id = ? ORDER BY sort_order, created_at'
  );
  return lists.map((l) => ({ ...l, items: items.all(l.id).map((i) => ({ ...i, isDone: !!i.isDone })) }));
}

function checklistTask(db, checklistId) {
  const row = db.prepare('SELECT task_id AS taskId FROM checklists WHERE id = ?').get(checklistId);
  if (!row) throw notFound('checklist');
  return getTaskRow(db, row.taskId);
}

function itemChecklist(db, itemId) {
  const row = db.prepare('SELECT checklist_id AS checklistId FROM checklist_items WHERE id = ?').get(itemId);
  if (!row) throw notFound('checklist item');
  return row.checklistId;
}

export function createChecklist(db, userId, taskId, name) {
  const task = getTaskRow(db, taskId);
  requireTaskEdit(db, userId, task);
  const clean = text(name || 'Checklist', 'name', 'checklist name');
  const order = nextOrder(db, 'SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM checklists WHERE task_id = ?', taskId);
  db.prepare('INSERT INTO checklists (id, task_id, name, sort_order) VALUES (?, ?, ?, ?)').run(randomUUID(), taskId, clean, order);
  return getChecklists(db, taskId);
}

export function renameChecklist(db, userId, checklistId, name) {
  const task = checklistTask(db, checklistId);
  requireTaskEdit(db, userId, task);
  db.prepare('UPDATE checklists SET name = ? WHERE id = ?').run(text(name, 'name', 'checklist name'), checklistId);
  return getChecklists(db, task.id);
}

export function deleteChecklist(db, userId, checklistId) {
  const task = checklistTask(db, checklistId);
  requireTaskEdit(db, userId, task);
  db.prepare('DELETE FROM checklists WHERE id = ?').run(checklistId);
  return getChecklists(db, task.id);
}

export function addChecklistItem(db, userId, checklistId, itemText) {
  const task = checklistTask(db, checklistId);
  requireTaskEdit(db, userId, task);
  const clean = text(itemText, 'text', 'item', 500);
  const order = nextOrder(db, 'SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM checklist_items WHERE checklist_id = ?', checklistId);
  db.prepare('INSERT INTO checklist_items (id, checklist_id, text, sort_order) VALUES (?, ?, ?, ?)').run(randomUUID(), checklistId, clean, order);
  return getChecklists(db, task.id);
}

export function updateChecklistItem(db, userId, itemId, patch = {}) {
  const task = checklistTask(db, itemChecklist(db, itemId));
  requireTaskEdit(db, userId, task);
  if ('text' in patch) db.prepare('UPDATE checklist_items SET text = ? WHERE id = ?').run(text(patch.text, 'text', 'item', 500), itemId);
  if ('isDone' in patch) {
    db.prepare(
      `UPDATE checklist_items SET is_done = ?, done_at = CASE WHEN ? THEN strftime('%Y-%m-%dT%H:%M:%fZ', 'now') END WHERE id = ?`
    ).run(patch.isDone ? 1 : 0, patch.isDone ? 1 : 0, itemId);
  }
  return getChecklists(db, task.id);
}

export function deleteChecklistItem(db, userId, itemId) {
  const task = checklistTask(db, itemChecklist(db, itemId));
  requireTaskEdit(db, userId, task);
  db.prepare('DELETE FROM checklist_items WHERE id = ?').run(itemId);
  return getChecklists(db, task.id);
}

// ---------------------------------------------------------------------------
// Attachments (the file copy itself happens in main/attachments.js)
// ---------------------------------------------------------------------------
export function canAttach(db, userId, taskId) {
  requireTaskEdit(db, userId, getTaskRow(db, taskId));
  return true;
}

export function recordAttachment(db, userId, taskId, file) {
  canAttach(db, userId, taskId);
  const id = file.id ?? randomUUID();
  db.prepare(
    `INSERT INTO attachments (id, task_id, file_name, stored_path, mime_type, size_bytes, uploaded_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)`
  ).run(id, taskId, file.fileName, file.storedPath, file.mimeType ?? null, file.size ?? 0, userId);
  log(db, userId, 'task', taskId, 'attached', { fileName: file.fileName });
  return id;
}

/** Path (relative to the attachments folder) of a file the user can see. */
export function getAttachment(db, userId, attachmentId) {
  const a = db
    .prepare('SELECT id, task_id AS taskId, file_name AS fileName, stored_path AS storedPath FROM attachments WHERE id = ?')
    .get(attachmentId);
  if (!a || !a.taskId) throw notFound('file');
  spaceAccess(db, userId, getTaskRow(db, a.taskId).spaceId);
  return a;
}

export function deleteAttachment(db, userId, attachmentId) {
  const a = getAttachment(db, userId, attachmentId);
  requireTaskEdit(db, userId, getTaskRow(db, a.taskId));
  db.prepare('DELETE FROM attachments WHERE id = ?').run(attachmentId);
  log(db, userId, 'task', a.taskId, 'attachment_removed', { fileName: a.fileName });
  return a;
}

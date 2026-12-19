// Planning (step 3, part 2): dependencies, custom fields, recurring tasks
// and templates. Calendar and timeline views read the same task data as
// the list and board (see getWork in work.js).
// Like work.js, every function takes the signed-in user's id and checks access.
import { randomUUID } from 'node:crypto';
import { AuthError, hasPermission } from './auth.js';
import {
  canEdit,
  getFolderRow,
  getProjectRow,
  getTaskRow,
  log,
  notFound,
  notify,
  requireEdit,
  requirePermission,
  requireTaskEdit,
  setTags,
  spaceAccess,
  statusIsDone,
  text
} from './work.js';
import { addDays, buildRule, daysBetween, isIsoDate, localToday, nextDate, parseRule } from './recurrence.js';

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

// ===========================================================================
// Dependencies
// ===========================================================================
// task_dependencies row: blocker_task_id blocks blocked_task_id.
// From the blocked task's side the blocker is something it is "waiting on".

const BRIEF = `t.id, t.title, t.status_id AS statusId, s.name AS statusName, s.color AS statusColor,
  s.category AS statusCategory, t.project_id AS projectId, p.name AS projectName,
  t.start_date AS startDate, t.due_date AS dueDate`;

function briefTasks(db, sql, ...args) {
  return db
    .prepare(
      `SELECT ${BRIEF} FROM tasks t JOIN projects p ON p.id = t.project_id JOIN statuses s ON s.id = t.status_id
        WHERE t.archived_at IS NULL AND ${sql} ORDER BY t.title COLLATE NOCASE`
    )
    .all(...args)
    .map((t) => ({ ...t, done: t.statusCategory === 'done' || t.statusCategory === 'closed' }));
}

export function getDependencies(db, taskId) {
  return {
    waitingOn: briefTasks(
      db,
      "t.id IN (SELECT blocker_task_id FROM task_dependencies WHERE blocked_task_id = ? AND type = 'blocks')",
      taskId
    ),
    blocking: briefTasks(
      db,
      "t.id IN (SELECT blocked_task_id FROM task_dependencies WHERE blocker_task_id = ? AND type = 'blocks')",
      taskId
    ),
    related: briefTasks(
      db,
      `t.id IN (SELECT blocked_task_id FROM task_dependencies WHERE blocker_task_id = ? AND type = 'relates_to'
                UNION SELECT blocker_task_id FROM task_dependencies WHERE blocked_task_id = ? AND type = 'relates_to')`,
      taskId,
      taskId
    )
  };
}

/** True if `from` already blocks `to`, directly or through other tasks. */
function blocksTransitively(db, from, to) {
  const next = db.prepare("SELECT blocked_task_id AS id FROM task_dependencies WHERE blocker_task_id = ? AND type = 'blocks'");
  const seen = new Set([from]);
  const stack = [from];
  while (stack.length) {
    const id = stack.pop();
    for (const { id: n } of next.all(id)) {
      if (n === to) return true;
      if (!seen.has(n)) {
        seen.add(n);
        stack.push(n);
      }
    }
  }
  return false;
}

/**
 * Links two tasks. relation, seen from taskId:
 *  'waiting_on' - taskId cannot finish until otherId is done
 *  'blocking'   - otherId is waiting on taskId
 *  'relates_to' - a plain link
 */
export function addDependency(db, userId, taskId, otherId, relation) {
  const task = getTaskRow(db, taskId);
  requireTaskEdit(db, userId, task);
  const other = getTaskRow(db, otherId);
  spaceAccess(db, userId, other.spaceId);
  if (taskId === otherId) throw new AuthError('A task cannot depend on itself.');
  if (!['waiting_on', 'blocking', 'relates_to'].includes(relation)) throw new AuthError('Pick a type of dependency.');
  const existing = db
    .prepare(
      `SELECT 1 FROM task_dependencies WHERE (blocker_task_id = ? AND blocked_task_id = ?)
          OR (blocker_task_id = ? AND blocked_task_id = ?)`
    )
    .get(taskId, otherId, otherId, taskId);
  if (existing) throw new AuthError(`These tasks are already linked. Remove the link first to change it.`);
  const [blocker, blocked] = relation === 'waiting_on' ? [otherId, taskId] : [taskId, otherId];
  if (relation !== 'relates_to' && blocksTransitively(db, blocked, blocker)) {
    throw new AuthError('That would make the tasks wait on each other in a loop.');
  }
  db.transaction(() => {
    db.prepare('INSERT INTO task_dependencies (blocker_task_id, blocked_task_id, type, created_by) VALUES (?, ?, ?, ?)').run(
      blocker,
      blocked,
      relation === 'relates_to' ? 'relates_to' : 'blocks',
      userId
    );
    log(db, userId, 'task', taskId, 'dependency_added', { relation, taskId: otherId, title: other.title });
  })();
  return getDependencies(db, taskId);
}

export function removeDependency(db, userId, taskId, otherId) {
  const task = getTaskRow(db, taskId);
  requireTaskEdit(db, userId, task);
  db.transaction(() => {
    const { changes } = db
      .prepare(
        `DELETE FROM task_dependencies WHERE (blocker_task_id = ? AND blocked_task_id = ?)
            OR (blocker_task_id = ? AND blocked_task_id = ?)`
      )
      .run(taskId, otherId, otherId, taskId);
    if (changes) log(db, userId, 'task', taskId, 'dependency_removed', { taskId: otherId });
  })();
  return getDependencies(db, taskId);
}

/** Tasks in the same space that the dependency picker offers. */
export function dependencyChoices(db, userId, taskId, query = '') {
  const task = getTaskRow(db, taskId);
  spaceAccess(db, userId, task.spaceId);
  const q = typeof query === 'string' ? query.trim().slice(0, 100) : '';
  return briefTasks(
    db,
    `p.space_id = ? AND p.archived_at IS NULL AND t.id <> ? AND t.title LIKE ? ESCAPE '\\'`,
    task.spaceId,
    taskId,
    `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
  ).slice(0, 50);
}

/** Dependencies among a set of tasks plus each task's count of unfinished blockers (for views). */
export function dependencyMap(db, taskIds) {
  if (!taskIds.length) return { links: [], openBlockers: new Map() };
  const marks = taskIds.map(() => '?').join(',');
  const links = db
    .prepare(
      `SELECT blocker_task_id AS blockerId, blocked_task_id AS blockedId FROM task_dependencies
        WHERE type = 'blocks' AND (blocker_task_id IN (${marks}) OR blocked_task_id IN (${marks}))`
    )
    .all(...taskIds, ...taskIds);
  const open = db
    .prepare(
      `SELECT d.blocked_task_id AS id, COUNT(*) AS n FROM task_dependencies d
         JOIN tasks b ON b.id = d.blocker_task_id JOIN statuses s ON s.id = b.status_id
        WHERE d.type = 'blocks' AND d.blocked_task_id IN (${marks}) AND b.archived_at IS NULL
          AND s.category NOT IN ('done', 'closed')
        GROUP BY d.blocked_task_id`
    )
    .all(...taskIds);
  return { links, openBlockers: new Map(open.map((r) => [r.id, r.n])) };
}

/** When a task is finished, tell the people on tasks that were only waiting on it. */
function notifyUnblocked(db, userId, taskId) {
  const blocked = db
    .prepare("SELECT blocked_task_id AS id FROM task_dependencies WHERE blocker_task_id = ? AND type = 'blocks'")
    .all(taskId);
  const finished = db.prepare('SELECT title FROM tasks WHERE id = ?').get(taskId).title;
  for (const { id } of blocked) {
    const { openBlockers } = dependencyMap(db, [id]);
    if (openBlockers.get(id)) continue;
    const t = db.prepare('SELECT title FROM tasks WHERE id = ? AND archived_at IS NULL').get(id);
    if (!t) continue;
    const people = db.prepare('SELECT user_id AS id FROM task_assignees WHERE task_id = ?').all(id);
    for (const p of people) {
      notify(db, p.id, userId, 'dependency_unblocked', id, `${t.title} is ready to start`, `${finished} is done.`);
    }
  }
}

// ===========================================================================
// Custom fields
// ===========================================================================
export const FIELD_TYPES = [
  'text', 'long_text', 'number', 'money', 'date', 'checkbox', 'dropdown',
  'labels', 'email', 'phone', 'url', 'rating', 'progress', 'user'
];
/** Option colours are Carbon Tag types, so text on them always meets contrast rules. */
export const OPTION_COLORS = ['gray', 'cool-gray', 'warm-gray', 'red', 'magenta', 'purple', 'blue', 'cyan', 'teal', 'green'];
const WITH_OPTIONS = new Set(['dropdown', 'labels']);

const FIELD_COLUMNS = `f.id, f.name, f.type, f.settings, f.description, f.is_required AS isRequired,
  f.space_id AS spaceId, f.folder_id AS folderId, f.project_id AS projectId, f.sort_order AS sortOrder`;

function shapeFields(db, rows) {
  const opts = db.prepare('SELECT id, label, color FROM custom_field_options WHERE field_id = ? ORDER BY sort_order, rowid');
  return rows.map((f) => ({
    ...f,
    isRequired: !!f.isRequired,
    settings: JSON.parse(f.settings || '{}'),
    location: f.projectId ? 'project' : f.folderId ? 'folder' : f.spaceId ? 'space' : 'workspace',
    options: WITH_OPTIONS.has(f.type) ? opts.all(f.id) : []
  }));
}

/** Fields that apply to tasks in a project: the project's own, its folder's, its space's and workspace-wide ones. */
export function fieldsForProject(db, projectId) {
  const p = getProjectRow(db, projectId);
  return shapeFields(
    db,
    db
      .prepare(
        `SELECT ${FIELD_COLUMNS} FROM custom_fields f
          WHERE f.archived_at IS NULL
            AND ((f.space_id IS NULL AND f.folder_id IS NULL AND f.project_id IS NULL)
                 OR f.space_id = ? OR f.folder_id = ? OR f.project_id = ?)
          ORDER BY f.sort_order, f.created_at`
      )
      .all(p.spaceId, p.folderId ?? '', p.id)
  );
}

/**
 * Fields shown as columns for a space, folder or project view: everything
 * that applies there plus fields of the folders and projects inside it.
 */
export function fieldsForScope(db, scope, spaceId) {
  let where;
  let args;
  if (scope.type === 'project') return fieldsForProject(db, scope.id);
  if (scope.type === 'folder') {
    where = `f.space_id = ? OR f.folder_id = ? OR f.project_id IN (SELECT id FROM projects WHERE folder_id = ?)`;
    args = [spaceId, scope.id, scope.id];
  } else {
    where = `f.space_id = ? OR f.folder_id IN (SELECT id FROM folders WHERE space_id = ?)
             OR f.project_id IN (SELECT id FROM projects WHERE space_id = ?)`;
    args = [spaceId, spaceId, spaceId];
  }
  return shapeFields(
    db,
    db
      .prepare(
        `SELECT ${FIELD_COLUMNS} FROM custom_fields f
          WHERE f.archived_at IS NULL
            AND ((f.space_id IS NULL AND f.folder_id IS NULL AND f.project_id IS NULL) OR ${where})
          ORDER BY f.sort_order, f.created_at`
      )
      .all(...args)
  );
}

/** Space id of a field location ({ type, id }), checking it exists. null = workspace-wide. */
function locationSpace(db, location) {
  if (!location || !location.type || location.type === 'workspace') return null;
  if (location.type === 'space') {
    const s = db.prepare('SELECT id FROM spaces WHERE id = ? AND archived_at IS NULL').get(location.id);
    if (!s) throw notFound('space');
    return s.id;
  }
  if (location.type === 'folder') return getFolderRow(db, location.id).spaceId;
  if (location.type === 'project') return getProjectRow(db, location.id).spaceId;
  throw new AuthError('Pick where the field applies.');
}

function getFieldRow(db, fieldId) {
  const row = db.prepare(`SELECT ${FIELD_COLUMNS}, f.created_by AS createdBy FROM custom_fields f WHERE f.id = ? AND f.archived_at IS NULL`).get(fieldId);
  if (!row) throw notFound('field');
  return row;
}

function fieldSpace(db, field) {
  if (field.projectId) return locationSpace(db, { type: 'project', id: field.projectId });
  if (field.folderId) return locationSpace(db, { type: 'folder', id: field.folderId });
  return field.spaceId ?? null;
}

function requireFieldManage(db, userId, spaceId) {
  requirePermission(db, userId, 'custom_fields.manage', 'Your role cannot create or change custom fields.');
  if (spaceId) requireEdit(db, userId, spaceId);
  else if (!hasPermission(db, userId, 'spaces.manage')) {
    throw new AuthError('Only admins can create fields for the whole workspace.');
  }
}

function cleanSettings(type, settings = {}) {
  const out = {};
  if (type === 'money') {
    const c = typeof settings.currency === 'string' ? settings.currency.trim().toUpperCase() : 'USD';
    if (!/^[A-Z]{3}$/.test(c)) throw new AuthError('Use a 3-letter currency code like USD.', 'currency');
    out.currency = c;
  }
  if (type === 'number') {
    const p = Number(settings.precision ?? 0);
    if (!Number.isInteger(p) || p < 0 || p > 4) throw new AuthError('Pick 0 to 4 decimal places.', 'precision');
    out.precision = p;
  }
  if (type === 'rating') {
    const m = Number(settings.max ?? 5);
    if (!Number.isInteger(m) || m < 1 || m > 10) throw new AuthError('A rating goes up to between 1 and 10.', 'max');
    out.max = m;
  }
  return out;
}

function saveOptions(db, fieldId, options) {
  if (!Array.isArray(options)) return;
  const clean = options
    .map((o) => ({
      id: typeof o?.id === 'string' ? o.id : null,
      label: typeof o?.label === 'string' ? o.label.trim() : '',
      color: OPTION_COLORS.includes(o?.color) ? o.color : 'gray'
    }))
    .filter((o) => o.label);
  if (clean.some((o) => o.label.length > 60)) throw new AuthError('Keep each option under 60 characters.', 'options');
  const labels = clean.map((o) => o.label.toLowerCase());
  if (new Set(labels).size !== labels.length) throw new AuthError('Each option needs a different name.', 'options');
  const existing = new Set(db.prepare('SELECT id FROM custom_field_options WHERE field_id = ?').all(fieldId).map((r) => r.id));
  const keep = new Set(clean.filter((o) => o.id && existing.has(o.id)).map((o) => o.id));
  for (const id of existing) {
    if (!keep.has(id)) {
      db.prepare('DELETE FROM custom_field_options WHERE id = ?').run(id);
      // 'labels' values are JSON arrays of option ids; drop the deleted one.
      for (const row of db.prepare('SELECT task_id, value_json FROM task_custom_values WHERE field_id = ? AND value_json IS NOT NULL').all(fieldId)) {
        const ids = JSON.parse(row.value_json).filter((x) => x !== id);
        db.prepare('UPDATE task_custom_values SET value_json = ? WHERE task_id = ? AND field_id = ?').run(JSON.stringify(ids), row.task_id, fieldId);
      }
    }
  }
  clean.forEach((o, i) => {
    if (o.id && keep.has(o.id)) {
      db.prepare('UPDATE custom_field_options SET label = ?, color = ?, sort_order = ? WHERE id = ?').run(o.label, o.color, i, o.id);
    } else {
      db.prepare('INSERT INTO custom_field_options (id, field_id, label, color, sort_order) VALUES (?, ?, ?, ?, ?)').run(randomUUID(), fieldId, o.label, o.color, i);
    }
  });
}

/** input: { location: { type: 'workspace'|'space'|'folder'|'project', id }, name, type, settings, description, options } */
export function createField(db, userId, input = {}) {
  const spaceId = locationSpace(db, input.location);
  requireFieldManage(db, userId, spaceId);
  const name = text(input.name, 'name', 'field name', 60);
  if (!FIELD_TYPES.includes(input.type)) throw new AuthError('Pick a field type.', 'type');
  const settings = cleanSettings(input.type, input.settings);
  const description = typeof input.description === 'string' && input.description.trim() ? input.description.trim().slice(0, 500) : null;
  const loc = input.location?.type;
  const id = randomUUID();
  const order = db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM custom_fields').get().n;
  db.transaction(() => {
    db.prepare(
      `INSERT INTO custom_fields (id, space_id, folder_id, project_id, name, type, settings, description, sort_order, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(
      id,
      loc === 'space' ? input.location.id : null,
      loc === 'folder' ? input.location.id : null,
      loc === 'project' ? input.location.id : null,
      name,
      input.type,
      JSON.stringify(settings),
      description,
      order,
      userId
    );
    if (WITH_OPTIONS.has(input.type)) {
      saveOptions(db, id, input.options ?? []);
      if (!db.prepare('SELECT 1 FROM custom_field_options WHERE field_id = ?').get(id)) {
        throw new AuthError('Add at least one option.', 'options');
      }
    }
    log(db, userId, 'custom_field', id, 'created', { name, type: input.type });
  })();
  return shapeFields(db, [getFieldRow(db, id)])[0];
}

/** Changes name, description, settings or options. The type cannot change (values would not fit). */
export function updateField(db, userId, fieldId, patch = {}) {
  const field = getFieldRow(db, fieldId);
  requireFieldManage(db, userId, fieldSpace(db, field));
  db.transaction(() => {
    if ('name' in patch) db.prepare('UPDATE custom_fields SET name = ? WHERE id = ?').run(text(patch.name, 'name', 'field name', 60), fieldId);
    if ('description' in patch) {
      const d = typeof patch.description === 'string' && patch.description.trim() ? patch.description.trim().slice(0, 500) : null;
      db.prepare('UPDATE custom_fields SET description = ? WHERE id = ?').run(d, fieldId);
    }
    if ('settings' in patch) {
      db.prepare('UPDATE custom_fields SET settings = ? WHERE id = ?').run(JSON.stringify(cleanSettings(field.type, patch.settings)), fieldId);
    }
    if (WITH_OPTIONS.has(field.type) && 'options' in patch) {
      saveOptions(db, fieldId, patch.options);
      if (!db.prepare('SELECT 1 FROM custom_field_options WHERE field_id = ?').get(fieldId)) {
        throw new AuthError('Keep at least one option.', 'options');
      }
    }
    log(db, userId, 'custom_field', fieldId, 'updated');
  })();
  return shapeFields(db, [getFieldRow(db, fieldId)])[0];
}

/** Deletes the field and every value stored in it. */
export function deleteField(db, userId, fieldId) {
  const field = getFieldRow(db, fieldId);
  requireFieldManage(db, userId, fieldSpace(db, field));
  db.transaction(() => {
    db.prepare('DELETE FROM custom_fields WHERE id = ?').run(fieldId);
    log(db, userId, 'custom_field', fieldId, 'deleted', { name: field.name });
  })();
  return true;
}

/** Turns a stored row into the value the UI works with. */
export function readValue(type, row) {
  if (!row) return null;
  switch (type) {
    case 'number':
    case 'money':
    case 'rating':
    case 'progress':
      return row.value_number;
    case 'checkbox':
      return row.value_number === 1;
    case 'dropdown':
      return row.option_id;
    case 'labels':
    case 'user':
      return row.value_json ? JSON.parse(row.value_json) : [];
    default:
      return row.value_text;
  }
}

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const PHONE_RE = /^[+()\d\s.-]{3,30}$/;

/** Validates a value for a field; returns the columns to store, or null to clear it. */
function toColumns(db, field, value) {
  const blank = value === null || value === undefined || value === '' || (Array.isArray(value) && !value.length);
  if (blank) return null;
  const cols = { value_text: null, value_number: null, value_json: null, option_id: null };
  const num = (v) => {
    const n = typeof v === 'number' ? v : Number(String(v).replace(/,/g, ''));
    if (!Number.isFinite(n)) throw new AuthError(`${field.name} needs a number.`, field.id);
    return n;
  };
  const settings = JSON.parse(field.settings || '{}');
  switch (field.type) {
    case 'text':
    case 'long_text': {
      const max = field.type === 'text' ? 500 : 5000;
      const v = String(value);
      if (!v.trim()) return null;
      if (v.length > max) throw new AuthError(`Keep ${field.name} under ${max} characters.`, field.id);
      cols.value_text = v;
      break;
    }
    case 'email':
      if (!EMAIL_RE.test(String(value).trim())) throw new AuthError(`Enter an email address like name@example.com.`, field.id);
      cols.value_text = String(value).trim();
      break;
    case 'phone':
      if (!PHONE_RE.test(String(value).trim())) throw new AuthError('Enter a phone number using digits, spaces, + ( ) - or dots.', field.id);
      cols.value_text = String(value).trim();
      break;
    case 'url': {
      const v = String(value).trim();
      let url;
      try {
        url = new URL(/^[a-z][a-z\d+.-]*:/i.test(v) ? v : `https://${v}`);
      } catch {
        throw new AuthError('Enter a web address like example.com.', field.id);
      }
      if (!['http:', 'https:'].includes(url.protocol)) throw new AuthError('Only http and https links are allowed.', field.id);
      cols.value_text = url.href;
      break;
    }
    case 'date':
      if (!isIsoDate(value)) throw new AuthError('Use a date like 2026-12-31.', field.id);
      cols.value_text = value;
      break;
    case 'number':
    case 'money':
      cols.value_number = num(value);
      break;
    case 'rating': {
      const n = num(value);
      const max = settings.max ?? 5;
      if (!Number.isInteger(n) || n < 0 || n > max) throw new AuthError(`Rate from 0 to ${max}.`, field.id);
      if (n === 0) return null;
      cols.value_number = n;
      break;
    }
    case 'progress': {
      const n = num(value);
      if (n < 0 || n > 100) throw new AuthError('Progress goes from 0 to 100.', field.id);
      cols.value_number = Math.round(n);
      break;
    }
    case 'checkbox':
      if (!value) return null;
      cols.value_number = 1;
      break;
    case 'dropdown': {
      const ok = db.prepare('SELECT 1 FROM custom_field_options WHERE id = ? AND field_id = ?').get(value, field.id);
      if (!ok) throw new AuthError(`Pick one of the ${field.name} options.`, field.id);
      cols.option_id = value;
      break;
    }
    case 'labels': {
      if (!Array.isArray(value)) throw new AuthError(`Pick ${field.name} labels from the list.`, field.id);
      const ids = [...new Set(value)];
      const check = db.prepare('SELECT 1 FROM custom_field_options WHERE id = ? AND field_id = ?');
      if (ids.some((id) => !check.get(id, field.id))) throw new AuthError(`Pick ${field.name} labels from the list.`, field.id);
      cols.value_json = JSON.stringify(ids);
      break;
    }
    case 'user': {
      if (!Array.isArray(value)) throw new AuthError('Pick people from the list.', field.id);
      const ids = [...new Set(value)];
      const check = db.prepare("SELECT 1 FROM users WHERE id = ? AND status = 'active'");
      if (ids.some((id) => !check.get(id))) throw new AuthError('Pick people from the list.', field.id);
      cols.value_json = JSON.stringify(ids);
      break;
    }
    default:
      throw new AuthError('Unknown field type.');
  }
  return cols;
}

function writeColumns(db, userId, taskId, fieldId, cols) {
  if (!cols) {
    db.prepare('DELETE FROM task_custom_values WHERE task_id = ? AND field_id = ?').run(taskId, fieldId);
    return;
  }
  db.prepare(
    `INSERT INTO task_custom_values (task_id, field_id, value_text, value_number, value_json, option_id, updated_by)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT (task_id, field_id) DO UPDATE SET value_text = excluded.value_text, value_number = excluded.value_number,
       value_json = excluded.value_json, option_id = excluded.option_id, updated_by = excluded.updated_by,
       updated_at = ${NOW}`
  ).run(taskId, fieldId, cols.value_text, cols.value_number, cols.value_json, cols.option_id, userId);
}

/** Sets (or clears, with null/empty) one custom field value on a task. */
export function setFieldValue(db, userId, taskId, fieldId, value) {
  const task = getTaskRow(db, taskId);
  requireTaskEdit(db, userId, task);
  const applies = fieldsForProject(db, task.projectId).some((f) => f.id === fieldId);
  if (!applies) throw new AuthError('That field is not used in this task’s project.');
  const field = getFieldRow(db, fieldId);
  const cols = toColumns(db, field, value);
  db.transaction(() => {
    writeColumns(db, userId, taskId, fieldId, cols);
    log(db, userId, 'task', taskId, 'field_changed', { field: field.name });
  })();
  return taskFields(db, task.projectId, taskId);
}

/** Fields that apply to a task, each with its current value. */
export function taskFields(db, projectId, taskId) {
  const rows = new Map(
    db.prepare('SELECT * FROM task_custom_values WHERE task_id = ?').all(taskId).map((r) => [r.field_id, r])
  );
  return fieldsForProject(db, projectId).map((f) => ({ ...f, value: readValue(f.type, rows.get(f.id)) }));
}

/** { taskId: { fieldId: value } } for many tasks, for the list view columns. */
export function valuesForTasks(db, taskIds) {
  const out = new Map();
  if (!taskIds.length) return out;
  const marks = taskIds.map(() => '?').join(',');
  const rows = db
    .prepare(
      `SELECT v.*, f.type FROM task_custom_values v JOIN custom_fields f ON f.id = v.field_id
        WHERE f.archived_at IS NULL AND v.task_id IN (${marks})`
    )
    .all(...taskIds);
  for (const r of rows) {
    if (!out.has(r.task_id)) out.set(r.task_id, {});
    out.get(r.task_id)[r.field_id] = readValue(r.type, r);
  }
  return out;
}

// ===========================================================================
// Task snapshots: shared by recurring tasks and templates
// ===========================================================================
function snapshotTask(db, taskId, { withSubtasks = true } = {}) {
  const t = db
    .prepare(
      `SELECT t.id, t.title, t.description, t.priority, t.time_estimate_minutes AS estimate,
              t.start_date AS startDate, t.due_date AS dueDate, s.name AS statusName
         FROM tasks t JOIN statuses s ON s.id = t.status_id WHERE t.id = ?`
    )
    .get(taskId);
  const snap = {
    title: t.title,
    description: t.description,
    priority: t.priority,
    estimate: t.estimate,
    statusName: t.statusName,
    durationDays: t.startDate && t.dueDate ? daysBetween(t.startDate, t.dueDate) : null,
    tags: db.prepare('SELECT g.name FROM task_tags tt JOIN tags g ON g.id = tt.tag_id WHERE tt.task_id = ?').all(taskId).map((r) => r.name),
    assigneeIds: db.prepare('SELECT user_id AS id FROM task_assignees WHERE task_id = ? ORDER BY assigned_at').all(taskId).map((r) => r.id),
    checklists: db
      .prepare('SELECT id, name FROM checklists WHERE task_id = ? ORDER BY sort_order, created_at')
      .all(taskId)
      .map((c) => ({
        name: c.name,
        items: db.prepare('SELECT text FROM checklist_items WHERE checklist_id = ? ORDER BY sort_order, created_at').all(c.id).map((i) => i.text)
      })),
    customValues: db
      .prepare('SELECT field_id AS fieldId, value_text, value_number, value_json, option_id FROM task_custom_values WHERE task_id = ?')
      .all(taskId),
    subtasks: []
  };
  if (withSubtasks) {
    snap.subtasks = db
      .prepare('SELECT id FROM tasks WHERE parent_task_id = ? AND archived_at IS NULL ORDER BY sort_order, created_at')
      .all(taskId)
      .map((s) => snapshotTask(db, s.id, { withSubtasks: false }));
  }
  return snap;
}

/**
 * Creates a task (and its subtasks) from a snapshot. Statuses are matched by
 * name in the target space, falling back to its first status. Custom values
 * are kept only for fields that apply in the target project.
 */
function instantiateTask(db, userId, snap, { projectId, parentTaskId = null, statusId = null, title, dueDate = null, startDate = null }) {
  const project = getProjectRow(db, projectId);
  const statuses = db.prepare('SELECT id, name FROM statuses WHERE space_id = ? ORDER BY sort_order').all(project.spaceId);
  const status = statusId ?? statuses.find((s) => s.name === snap.statusName)?.id ?? statuses[0]?.id;
  if (!status) throw new AuthError('This space has no statuses.');
  const id = randomUUID();
  const order = db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM tasks WHERE project_id = ?').get(projectId).n;
  const priority = [1, 2, 3, 4].includes(snap.priority) ? snap.priority : null;
  db.prepare(
    `INSERT INTO tasks (id, project_id, parent_task_id, status_id, title, description, priority, start_date, due_date,
                        time_estimate_minutes, sort_order, created_by, completed_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CASE WHEN ? THEN ${NOW} END)`
  ).run(
    id, projectId, parentTaskId, status, (title ?? snap.title).slice(0, 500), snap.description ?? null, priority,
    startDate, dueDate, Number.isInteger(snap.estimate) ? snap.estimate : null, order, userId, statusIsDone(db, status) ? 1 : 0
  );
  if (snap.tags?.length) setTags(db, { id, spaceId: project.spaceId }, snap.tags);
  const addUser = db.prepare("INSERT OR IGNORE INTO task_assignees (task_id, user_id) SELECT ?, id FROM users WHERE id = ? AND status = 'active'");
  for (const uid of snap.assigneeIds ?? []) addUser.run(id, uid);
  (snap.checklists ?? []).forEach((c, ci) => {
    const listId = randomUUID();
    db.prepare('INSERT INTO checklists (id, task_id, name, sort_order) VALUES (?, ?, ?, ?)').run(listId, id, c.name, ci + 1);
    c.items.forEach((itemText, ii) =>
      db.prepare('INSERT INTO checklist_items (id, checklist_id, text, sort_order) VALUES (?, ?, ?, ?)').run(randomUUID(), listId, itemText, ii + 1)
    );
  });
  if (snap.customValues?.length) {
    const fields = new Set(fieldsForProject(db, projectId).map((f) => f.id));
    for (const v of snap.customValues) {
      if (!fields.has(v.fieldId)) continue;
      const optionOk = !v.option_id || db.prepare('SELECT 1 FROM custom_field_options WHERE id = ?').get(v.option_id);
      writeColumns(db, userId, id, v.fieldId, { ...v, option_id: optionOk ? v.option_id : null });
    }
  }
  for (const sub of snap.subtasks ?? []) {
    instantiateTask(db, userId, sub, { projectId, parentTaskId: id, statusId: statuses[0]?.id });
  }
  return id;
}

// ===========================================================================
// Recurring tasks
// ===========================================================================
export function getRecurrence(db, taskId) {
  const r = db
    .prepare(
      `SELECT rule, mode, create_new_task AS createNewTask, ends_on AS endsOn, occurrences_left AS occurrencesLeft,
              last_generated_at AS lastGeneratedAt
         FROM task_recurrences WHERE task_id = ?`
    )
    .get(taskId);
  if (!r) return null;
  return { ...r, ...parseRule(r.rule), createNewTask: !!r.createNewTask };
}

/**
 * input: { freq, interval, byDay, mode: 'on_schedule'|'on_complete', createNewTask, endsOn, count }
 * Pass null to stop the task repeating.
 */
export function setRecurrence(db, userId, taskId, input) {
  const task = getTaskRow(db, taskId);
  requireTaskEdit(db, userId, task);
  if (task.parentTaskId) throw new AuthError('Only tasks can repeat, not subtasks.');
  if (!input) {
    db.prepare('DELETE FROM task_recurrences WHERE task_id = ?').run(taskId);
    log(db, userId, 'task', taskId, 'recurrence_removed');
    return null;
  }
  let rule;
  try {
    rule = buildRule(input);
  } catch {
    throw new AuthError('Pick how often the task repeats.', 'freq');
  }
  const mode = input.mode === 'on_complete' ? 'on_complete' : 'on_schedule';
  const endsOn = input.endsOn ? input.endsOn : null;
  if (endsOn && !isIsoDate(endsOn)) throw new AuthError('Use a date like 2026-12-31.', 'endsOn');
  let count = null;
  if (input.count !== null && input.count !== undefined && input.count !== '') {
    count = Number(input.count);
    if (!Number.isInteger(count) || count < 1 || count > 999) throw new AuthError('Repeat between 1 and 999 more times.', 'count');
  }
  db.transaction(() => {
    db.prepare(
      `INSERT INTO task_recurrences (task_id, rule, mode, create_new_task, ends_on, occurrences_left)
       VALUES (?, ?, ?, ?, ?, ?)
       ON CONFLICT (task_id) DO UPDATE SET rule = excluded.rule, mode = excluded.mode,
         create_new_task = excluded.create_new_task, ends_on = excluded.ends_on, occurrences_left = excluded.occurrences_left`
    ).run(taskId, rule, mode, input.createNewTask === false ? 0 : 1, endsOn, count);
    log(db, userId, 'task', taskId, 'recurrence_set', { rule, mode });
  })();
  return getRecurrence(db, taskId);
}

/**
 * Called when a repeating task is finished. Works out the next due date
 * (from the old due date "on schedule", or from today "on complete"), then
 * either creates the next task or reopens this one with the new dates.
 * Returns the id of the task that carries the series on, or null.
 */
function repeatTask(db, userId, taskId) {
  const rec = db.prepare('SELECT * FROM task_recurrences WHERE task_id = ?').get(taskId);
  if (!rec) return null;
  const t = db.prepare('SELECT id, project_id, title, start_date, due_date FROM tasks WHERE id = ?').get(taskId);
  const today = localToday();
  const base = rec.mode === 'on_schedule' && t.due_date ? t.due_date : today;
  const anchor = t.due_date ? Number(t.due_date.slice(8, 10)) : undefined;
  let next = nextDate(rec.rule, base, anchor);
  // "On schedule" never schedules into the past: skip missed dates.
  for (let i = 0; rec.mode === 'on_schedule' && next < today && i < 1000; i++) next = nextDate(rec.rule, next, anchor);

  if ((rec.ends_on && next > rec.ends_on) || rec.occurrences_left === 0) {
    db.prepare('DELETE FROM task_recurrences WHERE task_id = ?').run(taskId);
    log(db, userId, 'task', taskId, 'recurrence_ended');
    return null;
  }
  const length = t.start_date && t.due_date ? daysBetween(t.start_date, t.due_date) : null;
  const start = length !== null ? addDays(next, -length) : null;
  const project = getProjectRow(db, t.project_id);
  const resetStatus =
    rec.reset_status_id ??
    db.prepare("SELECT id FROM statuses WHERE space_id = ? ORDER BY category <> 'todo', sort_order LIMIT 1").get(project.spaceId).id;
  const left = rec.occurrences_left === null ? null : rec.occurrences_left - 1;

  let carrier = taskId;
  if (rec.create_new_task) {
    carrier = instantiateTask(db, userId, snapshotTask(db, taskId), {
      projectId: t.project_id,
      statusId: resetStatus,
      dueDate: next,
      startDate: start
    });
    db.prepare(
      `UPDATE task_recurrences SET task_id = ?, occurrences_left = ?, next_due_date = ?, last_generated_at = ${NOW} WHERE task_id = ?`
    ).run(carrier, left, next, taskId);
    log(db, userId, 'task', carrier, 'created', { title: t.title, repeatOf: taskId });
  } else {
    db.prepare(`UPDATE tasks SET status_id = ?, due_date = ?, start_date = ?, completed_at = NULL, updated_at = ${NOW} WHERE id = ?`).run(
      resetStatus, next, start, taskId
    );
    db.prepare('UPDATE checklist_items SET is_done = 0, done_at = NULL WHERE checklist_id IN (SELECT id FROM checklists WHERE task_id = ?)').run(taskId);
    db.prepare(`UPDATE task_recurrences SET occurrences_left = ?, next_due_date = ?, last_generated_at = ${NOW} WHERE task_id = ?`).run(left, next, taskId);
  }
  log(db, userId, 'task', taskId, 'recurred', { nextDueDate: next, taskId: carrier });
  return carrier;
}

/** Hook from work.updateTask: runs when a task's status moves into or out of done. */
export function afterStatusChange(db, userId, taskId, wasDone, isDone) {
  if (!isDone || wasDone) return null;
  notifyUnblocked(db, userId, taskId);
  return repeatTask(db, userId, taskId);
}

// ===========================================================================
// Templates
// ===========================================================================
function getTemplateRow(db, userId, templateId) {
  const t = db.prepare('SELECT * FROM templates WHERE id = ?').get(templateId);
  if (!t || (!t.is_shared && t.created_by !== userId)) throw notFound('template');
  return t;
}

export function listTemplates(db, userId, kind) {
  return db
    .prepare(
      `SELECT t.id, t.kind, t.name, t.description, t.created_at AS createdAt, t.created_by AS createdBy,
              COALESCE(p.display_name, u.username) AS createdByName
         FROM templates t LEFT JOIN users u ON u.id = t.created_by LEFT JOIN user_profiles p ON p.user_id = t.created_by
        WHERE (t.is_shared = 1 OR t.created_by = ?) AND (? IS NULL OR t.kind = ?)
        ORDER BY t.name COLLATE NOCASE`
    )
    .all(userId, kind ?? null, kind ?? null)
    .map((t) => {
      const payload = JSON.parse(db.prepare('SELECT payload FROM templates WHERE id = ?').get(t.id).payload);
      const taskCount = t.kind === 'project' ? payload.tasks.length : 1 + (payload.subtasks?.length ?? 0);
      return { ...t, taskCount };
    });
}

function saveTemplate(db, userId, kind, input, payload, sourceId) {
  requirePermission(db, userId, 'templates.manage', 'Your role cannot create templates.');
  const name = text(input?.name, 'name', 'template name', 80);
  const description = typeof input?.description === 'string' && input.description.trim() ? input.description.trim().slice(0, 500) : null;
  const id = randomUUID();
  db.prepare('INSERT INTO templates (id, kind, name, description, payload, created_by) VALUES (?, ?, ?, ?, ?, ?)').run(
    id, kind, name, description, JSON.stringify(payload), userId
  );
  log(db, userId, kind, sourceId, 'saved_as_template', { templateId: id, name });
  return { id, kind, name };
}

export function saveTaskTemplate(db, userId, taskId, input) {
  const task = getTaskRow(db, taskId);
  spaceAccess(db, userId, task.spaceId);
  return saveTemplate(db, userId, 'task', input, snapshotTask(db, taskId), taskId);
}

export function saveProjectTemplate(db, userId, projectId, input) {
  const project = getProjectRow(db, projectId);
  spaceAccess(db, userId, project.spaceId);
  const tasks = db
    .prepare('SELECT id FROM tasks WHERE project_id = ? AND parent_task_id IS NULL AND archived_at IS NULL ORDER BY sort_order, created_at')
    .all(projectId)
    .map((t) => snapshotTask(db, t.id));
  return saveTemplate(db, userId, 'project', input, { name: project.name, tasks }, projectId);
}

/** Templates carry no fixed dates; a task made from one starts unscheduled unless dueDate is given. */
export function createTaskFromTemplate(db, userId, templateId, input = {}) {
  const tpl = getTemplateRow(db, userId, templateId);
  if (tpl.kind !== 'task') throw new AuthError('Pick a task template.');
  requirePermission(db, userId, 'tasks.create', 'Your role cannot create tasks.');
  let projectId = input.projectId;
  if (input.parentTaskId) projectId = getTaskRow(db, input.parentTaskId).projectId;
  const project = getProjectRow(db, projectId);
  requireEdit(db, userId, project.spaceId);
  const snap = JSON.parse(tpl.payload);
  if (input.parentTaskId) snap.subtasks = [];
  const title = typeof input.title === 'string' && input.title.trim() ? text(input.title, 'title', 'task name', 500) : undefined;
  let statusId = input.statusId ?? null;
  if (statusId && !db.prepare('SELECT 1 FROM statuses WHERE id = ? AND space_id = ?').get(statusId, project.spaceId)) statusId = null;
  const dueDate = input.dueDate && isIsoDate(input.dueDate) ? input.dueDate : null;
  const startDate = dueDate && snap.durationDays ? addDays(dueDate, -snap.durationDays) : null;
  let id;
  db.transaction(() => {
    id = instantiateTask(db, userId, snap, { projectId, parentTaskId: input.parentTaskId ?? null, statusId, title, dueDate, startDate });
    log(db, userId, 'task', id, 'created', { title: title ?? snap.title, templateId });
  })();
  return { id, projectId, title: title ?? snap.title };
}

export function createProjectFromTemplate(db, userId, templateId, input = {}) {
  const tpl = getTemplateRow(db, userId, templateId);
  if (tpl.kind !== 'project') throw new AuthError('Pick a project template.');
  requirePermission(db, userId, 'projects.create', 'Your role cannot create projects.');
  let spaceId = input.spaceId;
  const folderId = input.folderId || null;
  if (folderId) spaceId = getFolderRow(db, folderId).spaceId;
  requireEdit(db, userId, spaceId);
  const payload = JSON.parse(tpl.payload);
  const name = text(input.name || payload.name, 'name', 'name');
  const id = randomUUID();
  db.transaction(() => {
    const order = db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM projects WHERE space_id = ?').get(spaceId).n;
    db.prepare(
      'INSERT INTO projects (id, space_id, folder_id, name, sort_order, owner_id, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)'
    ).run(id, spaceId, folderId, name, order, userId, userId);
    for (const snap of payload.tasks) instantiateTask(db, userId, snap, { projectId: id });
    log(db, userId, 'project', id, 'created', { name, templateId });
  })();
  return { id, spaceId, folderId, name };
}

function requireTemplateOwner(db, userId, tpl) {
  if (tpl.created_by !== userId && !hasPermission(db, userId, 'templates.manage')) {
    throw new AuthError('You can only change templates you made.');
  }
}

export function renameTemplate(db, userId, templateId, name) {
  const tpl = getTemplateRow(db, userId, templateId);
  requireTemplateOwner(db, userId, tpl);
  const clean = text(name, 'name', 'template name', 80);
  db.prepare(`UPDATE templates SET name = ?, updated_at = ${NOW} WHERE id = ?`).run(clean, templateId);
  return { id: templateId, name: clean };
}

export function deleteTemplate(db, userId, templateId) {
  const tpl = getTemplateRow(db, userId, templateId);
  requireTemplateOwner(db, userId, tpl);
  db.prepare('DELETE FROM templates WHERE id = ?').run(templateId);
  return true;
}

// ===========================================================================
// Extras merged into getWork / getTask
// ===========================================================================
/** Adds custom field values, open-blocker counts and repeat flags to tasks in a view. */
export function viewExtras(db, scope, spaceId, tasks) {
  const ids = tasks.map((t) => t.id);
  const values = valuesForTasks(db, ids);
  const { links, openBlockers } = dependencyMap(db, ids);
  const repeating = new Set(
    ids.length
      ? db.prepare(`SELECT task_id AS id FROM task_recurrences WHERE task_id IN (${ids.map(() => '?').join(',')})`).all(...ids).map((r) => r.id)
      : []
  );
  const inView = new Set(ids);
  return {
    fields: fieldsForScope(db, scope, spaceId),
    dependencies: links.filter((l) => inView.has(l.blockerId) && inView.has(l.blockedId)),
    tasks: tasks.map((t) => ({
      ...t,
      customValues: values.get(t.id) ?? {},
      waitingOn: openBlockers.get(t.id) ?? 0,
      repeats: repeating.has(t.id)
    }))
  };
}

export function taskExtras(db, userId, task) {
  return {
    fields: taskFields(db, task.projectId, task.id),
    dependencies: getDependencies(db, task.id),
    recurrence: getRecurrence(db, task.id),
    canManageFields: hasPermission(db, userId, 'custom_fields.manage') && canEdit(task.access),
    canSaveTemplate: hasPermission(db, userId, 'templates.manage')
  };
}


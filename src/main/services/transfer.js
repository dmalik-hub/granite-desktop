// CSV import and export (step 3, part 4).
// Export: tasks of a space, folder or project, or time entries for a period.
// Import: tasks into a project, with a column mapping the user confirms.
// Every run is recorded in data_transfers.
import { randomUUID } from 'node:crypto';
import { AuthError, hasPermission } from './auth.js';
import { createTask, getFolderRow, getProjectRow, requireEdit, requirePermission, spaceAccess, updateTask } from './work.js';
import { visibleSpaces } from './workspace.js';
import { addDays, isIsoDate, localToday } from './recurrence.js';
import { localDate } from './tracking.js';

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";
export const MAX_IMPORT_ROWS = 5000;
const PRIORITY_NAMES = { 1: 'Urgent', 2: 'High', 3: 'Normal', 4: 'Low' };

// ---------------------------------------------------------------------------
// CSV reading and writing (RFC 4180: quotes, doubled quotes, newlines in cells)
// ---------------------------------------------------------------------------
export function parseCsv(input, { keepBlank = false } = {}) {
  let s = String(input ?? '');
  if (s.charCodeAt(0) === 0xfeff) s = s.slice(1);
  // Excel in some regions saves with semicolons; pick the likelier separator.
  const firstLine = s.slice(0, s.indexOf('\n') === -1 ? s.length : s.indexOf('\n'));
  const sep = (firstLine.match(/;/g)?.length ?? 0) > (firstLine.match(/,/g)?.length ?? 0) ? ';' : ',';
  const rows = [];
  let row = [];
  let cell = '';
  let quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c === '"') {
        if (s[i + 1] === '"') {
          cell += '"';
          i++;
        } else quoted = false;
      } else cell += c;
    } else if (c === '"' && cell === '') quoted = true;
    else if (c === sep) {
      row.push(cell);
      cell = '';
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && s[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else cell += c;
  }
  if (cell !== '' || row.length) {
    row.push(cell);
    rows.push(row);
  }
  return keepBlank ? rows : rows.filter((r) => r.some((c) => c.trim() !== ''));
}

const quote = (v) => {
  if (v === null || v === undefined) return '';
  let s = String(v);
  // Stop spreadsheet apps from running cell text as a formula.
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function toCsv(headers, rows) {
  // BOM so Excel opens UTF-8 correctly.
  return `\ufeff${[headers, ...rows].map((r) => r.map(quote).join(',')).join('\r\n')}\r\n`;
}

function record(db, userId, input) {
  db.prepare(
    `INSERT INTO data_transfers (id, direction, entity, file_name, target_project_id, column_map, status, row_count, error_count, errors, created_by, finished_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ${NOW})`
  ).run(
    randomUUID(), input.direction, input.entity, input.fileName, input.projectId ?? null,
    input.columnMap ? JSON.stringify(input.columnMap) : null, input.status ?? 'done', input.rowCount ?? 0,
    input.errors?.length ?? 0, input.errors?.length ? JSON.stringify(input.errors.slice(0, 200)) : null, userId
  );
}

// ---------------------------------------------------------------------------
// Export
// ---------------------------------------------------------------------------
function scopeWhere(db, userId, scope) {
  if (!scope || scope.type === 'all') {
    const spaces = visibleSpaces(db, userId).map((s) => s.id);
    return { where: `p.space_id IN (${spaces.length ? spaces.map(() => '?').join(',') : "''"})`, args: spaces, name: 'all-tasks' };
  }
  if (scope.type === 'space') {
    spaceAccess(db, userId, scope.id);
    return { where: 'p.space_id = ?', args: [scope.id], name: db.prepare('SELECT name FROM spaces WHERE id = ?').get(scope.id).name };
  }
  if (scope.type === 'folder') {
    const f = getFolderRow(db, scope.id);
    spaceAccess(db, userId, f.spaceId);
    return { where: 'p.folder_id = ?', args: [f.id], name: f.name };
  }
  if (scope.type === 'project') {
    const p = getProjectRow(db, scope.id);
    spaceAccess(db, userId, p.spaceId);
    return { where: 'p.id = ?', args: [p.id], name: p.name };
  }
  throw new AuthError('Pick what to export.');
}

/** Tasks (and subtasks) as CSV. Returns { fileName, csv, rowCount }. */
export function exportTasks(db, userId, scope) {
  requirePermission(db, userId, 'data.export', 'Your role cannot export data.');
  const { where, args, name } = scopeWhere(db, userId, scope);
  const tasks = db
    .prepare(
      `SELECT t.id, t.title, t.description, s.name AS status, t.priority, t.start_date, t.due_date, t.time_estimate_minutes,
              t.created_at, t.completed_at, p.name AS project, sp.name AS space, f.name AS folder, pt.title AS parent,
              (SELECT COALESCE(SUM(e.duration_seconds), 0) FROM time_entries e WHERE e.task_id = t.id) AS tracked
         FROM tasks t JOIN projects p ON p.id = t.project_id JOIN spaces sp ON sp.id = p.space_id
         JOIN statuses s ON s.id = t.status_id LEFT JOIN folders f ON f.id = p.folder_id
         LEFT JOIN tasks pt ON pt.id = t.parent_task_id
        WHERE t.archived_at IS NULL AND p.archived_at IS NULL AND ${where}
        ORDER BY sp.name, p.name, COALESCE(t.parent_task_id, t.id), t.parent_task_id IS NOT NULL, t.sort_order`
    )
    .all(...args);
  const assignees = db.prepare(
    `SELECT u.username FROM task_assignees a JOIN users u ON u.id = a.user_id WHERE a.task_id = ? ORDER BY a.assigned_at`
  );
  const tags = db.prepare('SELECT g.name FROM task_tags tt JOIN tags g ON g.id = tt.tag_id WHERE tt.task_id = ? ORDER BY g.name');
  const headers = [
    'Task ID', 'Title', 'Description', 'Status', 'Priority', 'Assignees', 'Tags', 'Start date', 'Due date',
    'Estimate (minutes)', 'Tracked (hours)', 'Space', 'Folder', 'Project', 'Parent task', 'Created', 'Completed'
  ];
  const rows = tasks.map((t) => [
    t.id, t.title, t.description ?? '', t.status, PRIORITY_NAMES[t.priority] ?? '',
    assignees.all(t.id).map((r) => r.username).join(', '), tags.all(t.id).map((r) => r.name).join(', '),
    t.start_date ?? '', t.due_date ?? '', t.time_estimate_minutes ?? '', t.tracked ? (t.tracked / 3600).toFixed(2) : '',
    t.space, t.folder ?? '', t.project, t.parent ?? '', t.created_at.slice(0, 10), t.completed_at ? t.completed_at.slice(0, 10) : ''
  ]);
  const fileName = `${safeName(name)}-tasks-${localToday()}.csv`;
  record(db, userId, { direction: 'export', entity: 'tasks', fileName, rowCount: rows.length });
  return { fileName, csv: toCsv(headers, rows), rowCount: rows.length };
}

/** Time entries between two dates (inclusive). Others' time needs time.view_all. */
export function exportTime(db, userId, { from, to } = {}) {
  requirePermission(db, userId, 'data.export', 'Your role cannot export data.');
  const end = isIsoDate(to) ? to : localToday();
  const start = isIsoDate(from) ? from : addDays(end, -29);
  if (start > end) throw new AuthError('The start date must be on or before the end date.', 'from');
  const all = hasPermission(db, userId, 'time.view_all');
  const spaces = visibleSpaces(db, userId).map((s) => s.id);
  const rows = db
    .prepare(
      `SELECT e.started_at, e.duration_seconds, e.is_billable, e.description, COALESCE(up.display_name, u.username) AS who,
              t.title, p.name AS project, sp.name AS space
         FROM time_entries e JOIN tasks t ON t.id = e.task_id JOIN projects p ON p.id = t.project_id
         JOIN spaces sp ON sp.id = p.space_id JOIN users u ON u.id = e.user_id LEFT JOIN user_profiles up ON up.user_id = e.user_id
        WHERE e.ended_at IS NOT NULL AND e.started_at >= ? AND e.started_at < ? AND (? OR e.user_id = ?)
          AND p.space_id IN (${spaces.length ? spaces.map(() => '?').join(',') : "''"})
        ORDER BY e.started_at`
    )
    .all(
      new Date(`${addDays(start, -1)}T00:00:00Z`).toISOString(),
      new Date(`${addDays(end, 2)}T00:00:00Z`).toISOString(),
      all ? 1 : 0,
      userId,
      ...spaces
    )
    .filter((r) => localDate(r.started_at) >= start && localDate(r.started_at) <= end);
  const headers = ['Date', 'Person', 'Space', 'Project', 'Task', 'Hours', 'Billable', 'Description'];
  const out = rows.map((r) => [
    localDate(r.started_at), r.who, r.space, r.project, r.title, (r.duration_seconds / 3600).toFixed(2), r.is_billable ? 'Yes' : 'No', r.description ?? ''
  ]);
  const fileName = `time-${start}-to-${end}.csv`;
  record(db, userId, { direction: 'export', entity: 'time_entries', fileName, rowCount: out.length });
  return { fileName, csv: toCsv(headers, out), rowCount: out.length };
}

/** A name made safe for a file name on Windows. */
export const safeName = (s) => String(s).replace(/[^\p{L}\p{N} _-]+/gu, '').trim().replace(/\s+/g, '-').slice(0, 60) || 'granite';

// ---------------------------------------------------------------------------
// Import
// ---------------------------------------------------------------------------
export const IMPORT_FIELDS = {
  title: 'Task name',
  description: 'Description',
  status: 'Status',
  priority: 'Priority',
  assignees: 'Assignees',
  tags: 'Tags',
  startDate: 'Start date',
  dueDate: 'Due date',
  estimate: 'Time estimate'
};
const GUESS = {
  title: /^(title|task|task name|name|summary|subject)$/i,
  description: /^(description|details|notes?|content|body)$/i,
  status: /^(status|state|stage)$/i,
  priority: /^(priority|importance)$/i,
  assignees: /^(assignees?|assigned to|owner|owners|people)$/i,
  tags: /^(tags?|labels?)$/i,
  startDate: /^(start|start date|starts)$/i,
  dueDate: /^(due|due date|deadline|end date|end)$/i,
  estimate: /^(estimate|time estimate|estimate \(minutes\)|estimated time)$/i
};

/** First look at a CSV: headers, a guessed mapping, the first rows and the row count. */
export function previewImport(db, userId, projectId, csvText) {
  requirePermission(db, userId, 'data.import', 'Your role cannot import data.');
  const project = getProjectRow(db, projectId);
  requireEdit(db, userId, project.spaceId);
  const rows = parseCsv(csvText);
  if (rows.length < 2) throw new AuthError('The file needs a header row and at least one task.');
  const headers = rows[0].map((h, i) => h.trim() || `Column ${i + 1}`);
  const mapping = {};
  for (const [field, re] of Object.entries(GUESS)) {
    const i = headers.findIndex((h) => re.test(h));
    if (i >= 0 && !Object.values(mapping).includes(i)) mapping[field] = i;
  }
  return {
    headers,
    mapping,
    sample: rows.slice(1, 6),
    rowCount: Math.min(rows.length - 1, MAX_IMPORT_ROWS),
    tooMany: rows.length - 1 > MAX_IMPORT_ROWS,
    fields: IMPORT_FIELDS
  };
}

function parseDate(v) {
  const s = String(v ?? '').trim();
  if (!s) return null;
  if (isIsoDate(s.slice(0, 10))) return s.slice(0, 10);
  const m = s.match(/^(\d{1,2})[/.-](\d{1,2})[/.-](\d{2,4})$/); // month/day/year, as Excel in the US writes it
  if (m) {
    const y = m[3].length === 2 ? `20${m[3]}` : m[3];
    const iso = `${y}-${m[1].padStart(2, '0')}-${m[2].padStart(2, '0')}`;
    if (isIsoDate(iso)) return iso;
  }
  throw new AuthError(`“${s}” is not a date. Use 2026-12-31 or 12/31/2026.`);
}

function parsePriority(v) {
  const s = String(v ?? '').trim().toLowerCase();
  if (!s) return null;
  const byName = { urgent: 1, high: 2, normal: 3, medium: 3, low: 4 };
  if (byName[s]) return byName[s];
  if (['1', '2', '3', '4'].includes(s)) return Number(s);
  throw new AuthError(`Unknown priority “${v}”. Use Urgent, High, Normal or Low.`);
}

function parseEstimate(v) {
  const s = String(v ?? '').trim().toLowerCase();
  if (!s) return null;
  if (/^\d+(\.\d+)?$/.test(s)) return Math.round(Number(s));
  const m = s.match(/^(?:(\d+(?:\.\d+)?)\s*h)?\s*(?:(\d+)\s*m(?:in)?)?$/);
  if (m && (m[1] || m[2])) return Math.round(Number(m[1] ?? 0) * 60 + Number(m[2] ?? 0));
  throw new AuthError(`“${v}” is not a time estimate. Use minutes or 2h 30m.`);
}

/**
 * Imports tasks into a project. mapping: { field: columnIndex }. Each row is
 * its own step, so one bad row does not stop the rest.
 * Returns { created, errors: [{ row, message }] }.
 */
export function importTasks(db, userId, projectId, csvText, mapping = {}, fileName = 'import.csv') {
  requirePermission(db, userId, 'data.import', 'Your role cannot import data.');
  const project = getProjectRow(db, projectId);
  requireEdit(db, userId, project.spaceId);
  if (!Number.isInteger(mapping.title)) throw new AuthError('Choose which column holds the task name.', 'title');
  // Blank rows are kept here (and skipped below) so row numbers match the file.
  const rows = parseCsv(csvText, { keepBlank: true }).slice(1, MAX_IMPORT_ROWS + 1);
  const statuses = db.prepare('SELECT id, name FROM statuses WHERE space_id = ?').all(project.spaceId);
  const users = db
    .prepare(`SELECT u.id, u.username, p.display_name AS displayName FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.status = 'active'`)
    .all();
  const findUser = (name) => {
    const n = name.trim().replace(/^@/, '').toLowerCase();
    return users.find((u) => u.username.toLowerCase() === n || (u.displayName ?? '').toLowerCase() === n);
  };
  const cell = (row, field) => (Number.isInteger(mapping[field]) ? (row[mapping[field]] ?? '').trim() : '');
  const errors = [];
  let created = 0;
  rows.forEach((row, i) => {
    const line = i + 2; // the header is row 1
    if (!row.some((c) => c.trim() !== '')) return;
    try {
      db.transaction(() => {
        const title = cell(row, 'title');
        if (!title) throw new AuthError('The task name is empty.');
        const statusName = cell(row, 'status');
        const status = statusName ? statuses.find((s) => s.name.toLowerCase() === statusName.toLowerCase()) : null;
        if (statusName && !status) throw new AuthError(`No status called “${statusName}” in this space.`);
        const { id } = createTask(db, userId, { projectId, title, statusId: status?.id, priority: parsePriority(cell(row, 'priority')) });
        const patch = {};
        const description = cell(row, 'description');
        if (description) patch.description = description;
        const start = parseDate(cell(row, 'startDate'));
        const due = parseDate(cell(row, 'dueDate'));
        if (start) patch.startDate = start;
        if (due) patch.dueDate = due;
        const est = parseEstimate(cell(row, 'estimate'));
        if (est !== null) patch.timeEstimateMinutes = est;
        const names = cell(row, 'assignees').split(/[,;]/).map((x) => x.trim()).filter(Boolean);
        if (names.length) {
          const found = names.map((n) => [n, findUser(n)]);
          const missing = found.filter(([, u]) => !u).map(([n]) => n);
          if (missing.length) throw new AuthError(`No user called ${missing.map((m) => `“${m}”`).join(', ')}.`);
          patch.assigneeIds = found.map(([, u]) => u.id);
        }
        const tags = cell(row, 'tags').split(/[,;]/).map((x) => x.trim()).filter(Boolean);
        if (tags.length) patch.tags = tags;
        if (Object.keys(patch).length) updateTask(db, userId, id, patch);
      })();
      created++;
    } catch (err) {
      if (!(err instanceof AuthError)) console.error(err);
      errors.push({ row: line, message: err instanceof AuthError ? err.message : 'Something went wrong with this row.' });
    }
  });
  record(db, userId, {
    direction: 'import', entity: 'tasks', fileName, projectId, columnMap: mapping,
    status: created ? 'done' : 'failed', rowCount: created, errors
  });
  return { created, errors };
}

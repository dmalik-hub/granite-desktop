// Search and saved views (step 3, part 4).
// Search uses the search_index full-text table (kept in sync by triggers in
// migration 004) for tasks, docs and comments, and plain matching for
// spaces, projects and people. Results only include what the user may see.
import { randomUUID } from 'node:crypto';
import { AuthError, hasPermission } from './auth.js';
import { getFolderRow, getProjectRow, notFound, spaceAccess, text } from './work.js';
import { visibleSpaces } from './workspace.js';

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

/** Turns what the user typed into a safe FTS5 query: each word as a prefix. */
export function ftsQuery(input) {
  const words = String(input ?? '')
    .toLowerCase()
    .match(/[\p{L}\p{N}]+/gu);
  if (!words) return null;
  return words.slice(0, 8).map((w) => `"${w}"*`).join(' ');
}

const like = (q) => `%${q.replace(/[\\%_]/g, (c) => `\\${c}`)}%`;

/**
 * types: any of 'tasks', 'docs', 'comments', 'projects', 'clients', 'people' (default all).
 * Returns { query, tasks, docs, comments, projects, clients, people }. Clients match on
 * their name or a contact's name or email, and need clients.view.
 */
export function search(db, userId, query, { types, spaceId } = {}) {
  const q = typeof query === 'string' ? query.trim().slice(0, 200) : '';
  const want = (t) => !types?.length || types.includes(t);
  const empty = { query: q, tasks: [], docs: [], comments: [], projects: [], clients: [], people: [] };
  const match = ftsQuery(q);
  if (!match) return empty;
  const clients =
    want('clients') && !spaceId && hasPermission(db, userId, 'clients.view')
      ? db
          .prepare(
            `SELECT c.id, c.name, c.status, c.archived_at AS archivedAt,
                    (SELECT group_concat(k.name, ', ') FROM client_contacts k WHERE k.client_id = c.id
                        AND (k.name LIKE @q ESCAPE '\\' OR k.email LIKE @q ESCAPE '\\')) AS contacts
               FROM clients c
              WHERE c.name LIKE @q ESCAPE '\\'
                 OR EXISTS (SELECT 1 FROM client_contacts k WHERE k.client_id = c.id
                              AND (k.name LIKE @q ESCAPE '\\' OR k.email LIKE @q ESCAPE '\\'))
              ORDER BY c.archived_at IS NOT NULL, c.name COLLATE NOCASE LIMIT 30`
          )
          .all({ q: like(q) })
      : [];
  let spaces = visibleSpaces(db, userId).map((s) => s.id);
  if (spaceId) spaces = spaces.filter((id) => id === spaceId);
  if (!spaces.length) return { ...empty, clients };
  const marks = spaces.map(() => '?').join(',');
  const hits = (type) =>
    `SELECT entity_id, snippet(search_index, -1, '[[', ']]', '…', 12) AS snip, bm25(search_index) AS rank
       FROM search_index WHERE search_index MATCH ? AND entity_type = '${type}'`;

  const out = { ...empty, clients };
  if (want('tasks')) {
    out.tasks = db
      .prepare(
        `SELECT t.id, t.title, h.snip AS snippet, t.project_id AS projectId, p.name AS projectName, sp.name AS spaceName,
                s.name AS statusName, s.color AS statusColor, t.due_date AS dueDate, t.priority
           FROM (${hits('task')}) h JOIN tasks t ON t.id = h.entity_id JOIN projects p ON p.id = t.project_id
           JOIN spaces sp ON sp.id = p.space_id JOIN statuses s ON s.id = t.status_id
          WHERE t.archived_at IS NULL AND p.archived_at IS NULL AND p.space_id IN (${marks})
          ORDER BY h.rank LIMIT 50`
      )
      .all(match, ...spaces);
  }
  if (want('docs')) {
    out.docs = db
      .prepare(
        `SELECT d.id, d.title, h.snip AS snippet, sp.name AS spaceName, d.updated_at AS updatedAt
           FROM (${hits('doc')}) h JOIN docs d ON d.id = h.entity_id JOIN spaces sp ON sp.id = d.space_id
          WHERE d.archived_at IS NULL AND d.space_id IN (${marks}) AND (d.is_private = 0 OR d.created_by = ?)
          ORDER BY h.rank LIMIT 30`
      )
      .all(match, ...spaces, userId);
  }
  if (want('comments')) {
    out.comments = db
      .prepare(
        `SELECT c.id, h.snip AS snippet, c.created_at AS createdAt, COALESCE(up.display_name, u.username) AS author,
                t.id AS taskId, t.title AS taskTitle, t.project_id AS projectId
           FROM (${hits('comment')}) h JOIN task_comments c ON c.id = h.entity_id JOIN tasks t ON t.id = c.task_id
           JOIN projects p ON p.id = t.project_id LEFT JOIN users u ON u.id = c.user_id LEFT JOIN user_profiles up ON up.user_id = c.user_id
          WHERE t.archived_at IS NULL AND p.space_id IN (${marks})
          ORDER BY h.rank LIMIT 30`
      )
      .all(match, ...spaces);
  }
  if (want('projects')) {
    out.projects = db
      .prepare(
        `SELECT p.id, p.name, 'project' AS type, sp.name AS spaceName FROM projects p JOIN spaces sp ON sp.id = p.space_id
          WHERE p.archived_at IS NULL AND p.space_id IN (${marks}) AND p.name LIKE ? ESCAPE '\\'
         UNION ALL
         SELECT f.id, f.name, 'folder' AS type, sp.name AS spaceName FROM folders f JOIN spaces sp ON sp.id = f.space_id
          WHERE f.archived_at IS NULL AND f.space_id IN (${marks}) AND f.name LIKE ? ESCAPE '\\'
         UNION ALL
         SELECT s.id, s.name, 'space' AS type, NULL AS spaceName FROM spaces s
          WHERE s.id IN (${marks}) AND s.name LIKE ? ESCAPE '\\'
         LIMIT 30`
      )
      .all(...spaces, like(q), ...spaces, like(q), ...spaces, like(q));
  }
  if (want('people')) {
    out.people = db
      .prepare(
        `SELECT u.id, u.username, COALESCE(p.display_name, u.username) AS displayName, r.name AS roleName
           FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id JOIN roles r ON r.id = u.role_id
          WHERE u.status = 'active' AND (u.username LIKE ? ESCAPE '\\' OR p.display_name LIKE ? ESCAPE '\\')
          ORDER BY displayName COLLATE NOCASE LIMIT 20`
      )
      .all(like(q), like(q));
  }
  return out;
}

// ---------------------------------------------------------------------------
// Saved views: filters and the chosen layout of a space, folder or project
// ---------------------------------------------------------------------------
const VIEW_TYPES = { list: 'list', board: 'board', calendar: 'calendar', timeline: 'gantt' };
const FILTER_KEYS = ['text', 'statusIds', 'assigneeIds', 'priorities', 'tags', 'due', 'time', 'showDone'];

function locate(db, userId, scope) {
  if (scope?.type === 'space') return { col: 'space_id', id: scope.id, spaceId: scope.id };
  if (scope?.type === 'folder') return { col: 'folder_id', id: scope.id, spaceId: getFolderRow(db, scope.id).spaceId };
  if (scope?.type === 'project') return { col: 'project_id', id: scope.id, spaceId: getProjectRow(db, scope.id).spaceId };
  throw new AuthError('Pick a space, folder or project.');
}

function shapeView(v, userId) {
  const config = JSON.parse(v.config || '{}');
  return {
    id: v.id,
    name: v.name,
    layout: Object.keys(VIEW_TYPES).find((k) => VIEW_TYPES[k] === v.type) ?? 'list',
    filters: config.filters ?? {},
    isPrivate: !!v.is_private,
    mine: v.created_by === userId
  };
}

export function listViews(db, userId, scope) {
  const loc = locate(db, userId, scope);
  spaceAccess(db, userId, loc.spaceId);
  return db
    .prepare(`SELECT * FROM views WHERE ${loc.col} = ? AND (is_private = 0 OR created_by = ?) ORDER BY sort_order, name COLLATE NOCASE`)
    .all(loc.id, userId)
    .map((v) => shapeView(v, userId));
}

function cleanFilters(filters = {}) {
  const out = {};
  for (const k of FILTER_KEYS) if (k in filters) out[k] = filters[k];
  for (const k of ['statusIds', 'assigneeIds', 'tags']) {
    if (out[k] !== undefined) out[k] = Array.isArray(out[k]) ? out[k].filter((x) => typeof x === 'string').slice(0, 50) : [];
  }
  if (out.priorities !== undefined) out.priorities = Array.isArray(out.priorities) ? out.priorities.filter((p) => [0, 1, 2, 3, 4].includes(p)) : [];
  if (out.text !== undefined) out.text = String(out.text).slice(0, 200);
  if (out.due !== undefined && !['any', 'overdue', 'today', 'week', 'none'].includes(out.due)) out.due = 'any';
  if (out.time !== undefined && !['any', 'tracked', 'none', 'over'].includes(out.time)) out.time = 'any';
  if (out.showDone !== undefined) out.showDone = !!out.showDone;
  return out;
}

/** input: { scope, name, layout, filters, shared } */
export function saveView(db, userId, input = {}) {
  const loc = locate(db, userId, input.scope);
  spaceAccess(db, userId, loc.spaceId);
  const name = text(input.name, 'name', 'view name', 60);
  const shared = !!input.shared;
  if (shared && !hasPermission(db, userId, 'views.share')) throw new AuthError('Your role can only save views for yourself.');
  const type = VIEW_TYPES[input.layout] ?? 'list';
  const id = randomUUID();
  db.prepare(`INSERT INTO views (id, ${loc.col}, name, type, config, is_private, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)`).run(
    id, loc.id, name, type, JSON.stringify({ filters: cleanFilters(input.filters) }), shared ? 0 : 1, userId
  );
  return shapeView(db.prepare('SELECT * FROM views WHERE id = ?').get(id), userId);
}

function ownView(db, userId, id) {
  const v = db.prepare('SELECT * FROM views WHERE id = ?').get(id);
  if (!v || (v.is_private && v.created_by !== userId)) throw notFound('view');
  if (v.created_by !== userId && !hasPermission(db, userId, 'views.share')) throw new AuthError('Only the person who saved this view can change it.');
  return v;
}

/** patch: { name, layout, filters } */
export function updateView(db, userId, id, patch = {}) {
  const v = ownView(db, userId, id);
  const name = 'name' in patch ? text(patch.name, 'name', 'view name', 60) : v.name;
  const type = 'layout' in patch ? VIEW_TYPES[patch.layout] ?? v.type : v.type;
  const config = 'filters' in patch ? JSON.stringify({ filters: cleanFilters(patch.filters) }) : v.config;
  db.prepare(`UPDATE views SET name = ?, type = ?, config = ?, updated_at = ${NOW} WHERE id = ?`).run(name, type, config, id);
  return shapeView(db.prepare('SELECT * FROM views WHERE id = ?').get(id), userId);
}

export function deleteView(db, userId, id) {
  ownView(db, userId, id);
  db.prepare('DELETE FROM views WHERE id = ?').run(id);
  return true;
}

// Data for the app shell: workspace (account) details, the sidebar tree and
// creating spaces from the sidebar "+" button.
import { randomUUID } from 'node:crypto';
import { DEFAULT_STATUSES } from '../db/defaults.js';
import { AuthError, hasPermission } from './auth.js';
import { clientChoices } from './clients.js';

export function getAccount(db) {
  return (
    db.prepare('SELECT business_name AS businessName, currency FROM account WHERE id = 1').get() ?? null
  );
}

/** Spaces the user may see: public ones, ones they belong to, or all with spaces.view_all. */
export function visibleSpaces(db, userId) {
  const all = hasPermission(db, userId, 'spaces.view_all');
  return db
    .prepare(
      `SELECT s.id, s.name, s.kind, s.color FROM spaces s
        WHERE s.archived_at IS NULL
          AND (? OR s.is_private = 0
               OR EXISTS (SELECT 1 FROM space_members m WHERE m.space_id = s.id AND m.user_id = ?))
        ORDER BY s.sort_order, s.name COLLATE NOCASE`
    )
    .all(all ? 1 : 0, userId);
}

/** Space > Folder > Project tree plus favourites and badge counts for the sidebar. */
export function getSidebar(db, userId) {
  const spaces = visibleSpaces(db, userId);
  const folderStmt = db.prepare(
    `SELECT id, name FROM folders WHERE space_id = ? AND archived_at IS NULL
      ORDER BY sort_order, name COLLATE NOCASE`
  );
  const projectStmt = db.prepare(
    `SELECT id, name, folder_id AS folderId FROM projects WHERE space_id = ? AND archived_at IS NULL
      ORDER BY sort_order, name COLLATE NOCASE`
  );

  const tree = spaces.map((space) => {
    const projects = projectStmt.all(space.id);
    const folders = folderStmt.all(space.id).map((f) => ({
      ...f,
      projects: projects.filter((p) => p.folderId === f.id).map(({ id, name }) => ({ id, name }))
    }));
    return {
      ...space,
      folders,
      projects: projects.filter((p) => !p.folderId).map(({ id, name }) => ({ id, name }))
    };
  });

  const names = { space: 'spaces', folder: 'folders', project: 'projects', doc: 'docs', dashboard: 'dashboards' };
  const visibleIds = new Set();
  for (const s of tree) {
    visibleIds.add(`space:${s.id}`);
    for (const f of s.folders) {
      visibleIds.add(`folder:${f.id}`);
      for (const p of f.projects) visibleIds.add(`project:${p.id}`);
    }
    for (const p of s.projects) visibleIds.add(`project:${p.id}`);
  }
  const favorites = db
    .prepare('SELECT entity_type AS type, entity_id AS id FROM user_favorites WHERE user_id = ? ORDER BY sort_order')
    .all(userId)
    .filter((f) => ['space', 'folder', 'project'].includes(f.type) && visibleIds.has(`${f.type}:${f.id}`))
    .map((f) => {
      const table = names[f.type];
      const row = db.prepare(`SELECT name FROM ${table} WHERE id = ?`).get(f.id);
      return { ...f, name: row?.name ?? '' };
    });

  const inbox = db
    .prepare('SELECT COUNT(*) AS n FROM notifications WHERE user_id = ? AND read_at IS NULL AND cleared_at IS NULL')
    .get(userId).n;

  const assignedComments = db
    .prepare('SELECT COUNT(*) AS n FROM mentions WHERE user_id = ? AND comment_id IS NOT NULL AND resolved_at IS NULL')
    .get(userId).n;

  return { spaces: tree, favorites, counts: { inbox, assignedComments } };
}

/** Creates a space with the default statuses. Needs the spaces.create permission. */
export function createSpace(db, userId, input) {
  if (!hasPermission(db, userId, 'spaces.create')) {
    throw new AuthError('Your role cannot create spaces.');
  }
  const name = typeof input?.name === 'string' ? input.name.trim() : '';
  if (!name) throw new AuthError('Enter a name for the space.', 'name');
  if (name.length > 80) throw new AuthError('Keep the name under 80 characters.', 'name');
  const kind = input?.kind === 'client' ? 'client' : 'internal';
  const clientId = (kind === 'client' && input?.clientId) || null;
  if (clientId && !clientChoices(db, userId).some((c) => c.id === clientId)) {
    throw new AuthError('Choose a client from the list.', 'clientId');
  }
  const isPrivate = input?.isPrivate ? 1 : 0;
  const id = randomUUID();

  db.transaction(() => {
    const order = db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM spaces').get().n;
    db.prepare(
      `INSERT INTO spaces (id, name, kind, client_id, is_private, sort_order, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?)`
    ).run(id, name, kind, clientId, isPrivate, order, userId);
    const status = db.prepare(
      'INSERT INTO statuses (id, space_id, name, color, category, sort_order) VALUES (?, ?, ?, ?, ?, ?)'
    );
    DEFAULT_STATUSES.forEach((s, i) => status.run(randomUUID(), id, s.name, s.color, s.category, i));
    // The creator always has full access, which matters for private spaces.
    db.prepare("INSERT INTO space_members (space_id, user_id, access_level) VALUES (?, ?, 'full')").run(id, userId);
    db.prepare(
      "INSERT INTO activity_log (user_id, entity_type, entity_id, action) VALUES (?, 'space', ?, 'created')"
    ).run(userId, id);
  })();

  return { id, name, kind };
}

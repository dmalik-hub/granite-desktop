// Docs (step 3, part 4): wiki pages inside spaces. Pages nest under a parent
// page; content is Markdown. Anyone who can see the space can read its docs;
// docs.create lets you write and edit your own, docs.manage edits any.
import { randomUUID } from 'node:crypto';
import { AuthError, hasPermission } from './auth.js';
import { canEdit, log, notFound, spaceAccess, text } from './work.js';
import { visibleSpaces } from './workspace.js';

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";
const MAX_CONTENT = 200000;

const COLUMNS = `d.id, d.space_id AS spaceId, s.name AS spaceName, d.parent_doc_id AS parentId, d.title, d.icon,
  d.is_private AS isPrivate, d.sort_order AS sortOrder, d.created_by AS createdBy, d.updated_at AS updatedAt,
  COALESCE(up.display_name, uu.username) AS updatedByName`;

function getDocRow(db, userId, docId) {
  const d = db
    .prepare(
      `SELECT ${COLUMNS}, d.content FROM docs d JOIN spaces s ON s.id = d.space_id
         LEFT JOIN users uu ON uu.id = d.updated_by LEFT JOIN user_profiles up ON up.user_id = d.updated_by
        WHERE d.id = ? AND d.archived_at IS NULL`
    )
    .get(docId);
  if (!d || (d.isPrivate && d.createdBy !== userId)) throw notFound('doc');
  spaceAccess(db, userId, d.spaceId);
  return d;
}

function canEditDoc(db, userId, doc) {
  if (!canEdit(spaceAccess(db, userId, doc.spaceId))) return false;
  if (hasPermission(db, userId, 'docs.manage')) return true;
  return hasPermission(db, userId, 'docs.create') && doc.createdBy === userId;
}

function requireDocEdit(db, userId, doc) {
  if (!canEditDoc(db, userId, doc)) throw new AuthError('You can read this doc but not change it.');
}

/** Every doc the user can see, as a flat list (the UI builds the tree). */
export function listDocs(db, userId, { spaceId } = {}) {
  let spaces = visibleSpaces(db, userId).map((s) => s.id);
  if (spaceId) spaces = spaces.filter((id) => id === spaceId);
  if (!spaces.length) return { docs: [], spaces: [], canCreate: false };
  const docs = db
    .prepare(
      `SELECT ${COLUMNS} FROM docs d JOIN spaces s ON s.id = d.space_id
         LEFT JOIN users uu ON uu.id = d.updated_by LEFT JOIN user_profiles up ON up.user_id = d.updated_by
        WHERE d.archived_at IS NULL AND d.space_id IN (${spaces.map(() => '?').join(',')})
          AND (d.is_private = 0 OR d.created_by = ?)
        ORDER BY s.sort_order, s.name COLLATE NOCASE, d.sort_order, d.title COLLATE NOCASE`
    )
    .all(...spaces, userId)
    .map((d) => ({ ...d, isPrivate: !!d.isPrivate }));
  const writable = visibleSpaces(db, userId)
    .filter((s) => spaces.includes(s.id) && canEdit(spaceAccess(db, userId, s.id)))
    .map((s) => ({ id: s.id, name: s.name }));
  return { docs, spaces: writable, canCreate: hasPermission(db, userId, 'docs.create') && writable.length > 0 };
}

export function getDoc(db, userId, docId) {
  const d = getDocRow(db, userId, docId);
  const children = db
    .prepare('SELECT id, title FROM docs WHERE parent_doc_id = ? AND archived_at IS NULL AND (is_private = 0 OR created_by = ?) ORDER BY sort_order, title COLLATE NOCASE')
    .all(docId, userId);
  const trail = [];
  let parent = d.parentId;
  while (parent && trail.length < 20) {
    const p = db.prepare('SELECT id, title, parent_doc_id AS parentId FROM docs WHERE id = ?').get(parent);
    if (!p) break;
    trail.unshift({ id: p.id, title: p.title });
    parent = p.parentId;
  }
  return { ...d, isPrivate: !!d.isPrivate, children, trail, canEdit: canEditDoc(db, userId, d) };
}

/** input: { spaceId, parentId?, title?, isPrivate? } */
export function createDoc(db, userId, input = {}) {
  if (!hasPermission(db, userId, 'docs.create')) throw new AuthError('Your role cannot create docs.');
  let spaceId = input.spaceId;
  let parentId = null;
  if (input.parentId) {
    const parent = getDocRow(db, userId, input.parentId);
    spaceId = parent.spaceId;
    parentId = parent.id;
  }
  if (!spaceId) throw new AuthError('Pick a space for the doc.', 'spaceId');
  if (!canEdit(spaceAccess(db, userId, spaceId))) throw new AuthError('You can only view this space.');
  const title = input.title ? text(input.title, 'title', 'title', 200) : 'Untitled';
  const id = randomUUID();
  const order = db.prepare('SELECT COALESCE(MAX(sort_order), 0) + 1 AS n FROM docs WHERE space_id = ? AND parent_doc_id IS ?').get(spaceId, parentId).n;
  db.prepare(
    'INSERT INTO docs (id, space_id, parent_doc_id, title, content, is_private, sort_order, created_by, updated_by) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)'
  ).run(id, spaceId, parentId, title, '', input.isPrivate ? 1 : 0, order, userId, userId);
  log(db, userId, 'doc', id, 'created', { title });
  return getDoc(db, userId, id);
}

/** patch: { title, content, isPrivate } */
export function updateDoc(db, userId, docId, patch = {}) {
  const d = getDocRow(db, userId, docId);
  requireDocEdit(db, userId, d);
  db.transaction(() => {
    if ('title' in patch) db.prepare('UPDATE docs SET title = ? WHERE id = ?').run(text(patch.title, 'title', 'title', 200), docId);
    if ('content' in patch) {
      const c = typeof patch.content === 'string' ? patch.content : '';
      if (c.length > MAX_CONTENT) throw new AuthError('This doc is too long. Split it into sub-pages.', 'content');
      db.prepare('UPDATE docs SET content = ? WHERE id = ?').run(c, docId);
    }
    if ('isPrivate' in patch) {
      if (d.createdBy !== userId) throw new AuthError('Only the person who wrote this doc can make it private.');
      db.prepare('UPDATE docs SET is_private = ? WHERE id = ?').run(patch.isPrivate ? 1 : 0, docId);
    }
    db.prepare(`UPDATE docs SET updated_by = ?, updated_at = ${NOW} WHERE id = ?`).run(userId, docId);
  })();
  return getDoc(db, userId, docId);
}

/** Deletes a doc and its sub-pages. */
export function deleteDoc(db, userId, docId) {
  const d = getDocRow(db, userId, docId);
  requireDocEdit(db, userId, d);
  db.transaction(() => {
    db.prepare("DELETE FROM user_favorites WHERE entity_type = 'doc' AND entity_id = ?").run(docId);
    db.prepare('DELETE FROM docs WHERE id = ?').run(docId);
    log(db, userId, 'doc', docId, 'deleted', { title: d.title });
  })();
  return { spaceId: d.spaceId, parentId: d.parentId };
}

// Clients and their contacts, and which spaces and projects are run for them.
// Pure functions over a database handle so they can be tested in plain Node.
// Every function takes the signed-in user's id first and checks access:
// clients.view to read, clients.manage to change. Spaces, projects and task
// counts only ever include spaces the user can open.
import { randomUUID } from 'node:crypto';
import { AuthError, hasPermission } from './auth.js';
import { getProjectRow, log, notFound, requireProjectManage, requireSpaceManage, text } from './work.js';
import { visibleSpaces } from './workspace.js';

export const CLIENT_STATUSES = ['lead', 'active', 'paused', 'former'];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

const optional = (value, field, label, max = 120) => {
  const v = typeof value === 'string' ? value.trim() : '';
  if (v.length > max) throw new AuthError(`Keep the ${label} under ${max} characters.`, field);
  return v || null;
};

function optionalEmail(value) {
  const email = optional(value, 'email', 'email', 254);
  if (email && !EMAIL_RE.test(email)) throw new AuthError('Enter a valid email address.', 'email');
  return email;
}

/** "northwind.com" is saved as "https://northwind.com". */
function optionalWebsite(value) {
  const typed = optional(value, 'website', 'website', 300);
  if (!typed) return null;
  const full = /^[a-z][a-z\d+.-]*:\/\//i.test(typed) ? typed : `https://${typed}`;
  const url = URL.canParse(full) ? new URL(full) : null;
  if (!url || !['https:', 'http:'].includes(url.protocol) || !url.hostname.includes('.')) {
    throw new AuthError('Enter a website like northwind.com.', 'website');
  }
  return full;
}

export function requireView(db, userId) {
  if (!hasPermission(db, userId, 'clients.view')) throw new AuthError('Your role cannot see clients.');
}

function requireManage(db, userId) {
  if (!hasPermission(db, userId, 'clients.manage')) throw new AuthError('Your role cannot change clients.');
}

export function clientRow(db, clientId) {
  const row = db.prepare('SELECT id, name, archived_at AS archivedAt FROM clients WHERE id = ?').get(clientId ?? null);
  if (!row) throw notFound('client');
  return row;
}

/** A client that new work can be linked to: it exists and is not archived. */
function linkableClient(db, clientId) {
  const client = clientRow(db, clientId);
  if (client.archivedAt) throw new AuthError('This client is archived. Restore it first.', 'clientId');
  return client;
}

// ---------------------------------------------------------------------------
// Clients
// ---------------------------------------------------------------------------
const CLIENT_COLUMNS = `c.id, c.name, c.status, c.industry, c.website, c.email, c.phone, c.notes,
  c.archived_at AS archivedAt, c.created_at AS createdAt`;

/** Projects run for a client: linked themselves, or in a space linked to it. */
export const PROJECT_CLIENT = 'COALESCE(p.client_id, s.client_id)';

export function visibleMarks(db, userId) {
  const ids = visibleSpaces(db, userId).map((s) => s.id);
  return { ids, marks: ids.map(() => '?').join(',') };
}

/** Every client, archived ones included (archivedAt set), with main contact and counts. */
export function listClients(db, userId) {
  requireView(db, userId);
  const { ids, marks } = visibleMarks(db, userId);
  const counts = new Map(
    db
      .prepare(
        `SELECT ${PROJECT_CLIENT} AS clientId, COUNT(DISTINCT p.id) AS projects,
                COUNT(CASE WHEN t.id IS NOT NULL AND st.category NOT IN ('done', 'closed') THEN 1 END) AS openTasks
           FROM projects p JOIN spaces s ON s.id = p.space_id
           LEFT JOIN tasks t ON t.project_id = p.id AND t.archived_at IS NULL
           LEFT JOIN statuses st ON st.id = t.status_id
          WHERE p.archived_at IS NULL AND p.space_id IN (${marks}) AND ${PROJECT_CLIENT} IS NOT NULL
          GROUP BY 1`
      )
      .all(...ids)
      .map((r) => [r.clientId, r])
  );
  return db
    .prepare(
      `SELECT ${CLIENT_COLUMNS}, k.name AS mainContact
         FROM clients c LEFT JOIN client_contacts k ON k.client_id = c.id AND k.is_primary = 1
        ORDER BY c.name COLLATE NOCASE`
    )
    .all()
    .map((c) => ({ ...c, projectCount: counts.get(c.id)?.projects ?? 0, openTasks: counts.get(c.id)?.openTasks ?? 0 }));
}

/** One client with its contacts and the spaces and projects run for it. */
export function getClient(db, userId, clientId) {
  requireView(db, userId);
  clientRow(db, clientId);
  const client = db.prepare(`SELECT ${CLIENT_COLUMNS} FROM clients c WHERE c.id = ?`).get(clientId);
  const contacts = db
    .prepare(
      `SELECT id, name, job_title AS jobTitle, email, phone, notes, is_primary AS isPrimary
         FROM client_contacts WHERE client_id = ? ORDER BY is_primary DESC, name COLLATE NOCASE`
    )
    .all(clientId)
    .map((k) => ({ ...k, isPrimary: !!k.isPrimary }));

  const { ids, marks } = visibleMarks(db, userId);
  const taskCounts = `COUNT(CASE WHEN t.id IS NOT NULL AND st.category NOT IN ('done', 'closed') THEN 1 END) AS openTasks,
    COUNT(CASE WHEN st.category IN ('done', 'closed') THEN 1 END) AS doneTasks`;
  const spaces = db
    .prepare(
      `SELECT s.id, s.name, ${taskCounts}
         FROM spaces s
         LEFT JOIN projects p ON p.space_id = s.id AND p.archived_at IS NULL
         LEFT JOIN tasks t ON t.project_id = p.id AND t.archived_at IS NULL
         LEFT JOIN statuses st ON st.id = t.status_id
        WHERE s.client_id = ? AND s.id IN (${marks})
        GROUP BY s.id ORDER BY s.name COLLATE NOCASE`
    )
    .all(clientId, ...ids);
  const projects = db
    .prepare(
      `SELECT p.id, p.name, s.id AS spaceId, s.name AS spaceName, p.client_id IS NOT NULL AS isLinked, ${taskCounts}
         FROM projects p JOIN spaces s ON s.id = p.space_id
         LEFT JOIN tasks t ON t.project_id = p.id AND t.archived_at IS NULL
         LEFT JOIN statuses st ON st.id = t.status_id
        WHERE p.archived_at IS NULL AND ${PROJECT_CLIENT} = ? AND p.space_id IN (${marks})
        GROUP BY p.id ORDER BY s.name COLLATE NOCASE, p.name COLLATE NOCASE`
    )
    .all(clientId, ...ids)
    .map((p) => ({ ...p, isLinked: !!p.isLinked, canUnlink: !!p.isLinked && canChange(() => requireProjectManage(db, userId, getProjectRow(db, p.id))) }));

  return {
    ...client,
    canManage: hasPermission(db, userId, 'clients.manage'),
    contacts,
    spaces: spaces.map((s) => ({ ...s, canUnlink: canChange(() => requireSpaceManage(db, userId, s.id)) })),
    projects
  };
}

function clientValues(db, input, exceptId) {
  const name = text(input.name, 'name', 'name');
  const taken = db
    .prepare('SELECT archived_at AS archivedAt FROM clients WHERE name = ? COLLATE NOCASE AND id IS NOT ?')
    .get(name, exceptId ?? null);
  if (taken) {
    throw new AuthError(
      taken.archivedAt ? 'An archived client already has this name. Restore it, or use another name.' : 'Another client already has this name.',
      'name'
    );
  }
  const status = input.status ?? 'active';
  if (!CLIENT_STATUSES.includes(status)) throw new AuthError('Choose a status.', 'status');
  return {
    name,
    status,
    industry: optional(input.industry, 'industry', 'industry'),
    website: optionalWebsite(input.website),
    email: optionalEmail(input.email),
    phone: optional(input.phone, 'phone', 'phone number', 40),
    notes: optional(input.notes, 'notes', 'notes', 2000)
  };
}

/** input: { name, status, industry, website, email, phone, notes } */
export function createClient(db, userId, input = {}) {
  requireManage(db, userId);
  const v = clientValues(db, input);
  const id = randomUUID();
  db.transaction(() => {
    db.prepare(
      `INSERT INTO clients (id, name, status, industry, website, email, phone, notes, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, v.name, v.status, v.industry, v.website, v.email, v.phone, v.notes, userId);
    log(db, userId, 'client', id, 'created', { name: v.name });
  })();
  return getClient(db, userId, id);
}

/** Saves the whole form: every field is replaced. */
export function updateClient(db, userId, clientId, input = {}) {
  requireManage(db, userId);
  clientRow(db, clientId);
  const v = clientValues(db, input, clientId);
  db.transaction(() => {
    db.prepare(
      `UPDATE clients SET name = ?, status = ?, industry = ?, website = ?, email = ?, phone = ?, notes = ?, updated_at = ${NOW}
        WHERE id = ?`
    ).run(v.name, v.status, v.industry, v.website, v.email, v.phone, v.notes, clientId);
    log(db, userId, 'client', clientId, 'updated', { name: v.name });
  })();
  return getClient(db, userId, clientId);
}

/** Archived clients leave the lists and pickers; their work, contacts and links stay. */
export function setClientArchived(db, userId, clientId, archived) {
  requireManage(db, userId);
  const client = clientRow(db, clientId);
  if (!!client.archivedAt !== !!archived) {
    db.transaction(() => {
      db.prepare(`UPDATE clients SET archived_at = ${archived ? NOW : 'NULL'}, updated_at = ${NOW} WHERE id = ?`).run(clientId);
      log(db, userId, 'client', clientId, archived ? 'archived' : 'restored', { name: client.name });
    })();
  }
  return getClient(db, userId, clientId);
}

/** Deletes the client and its contacts; not one with invoices. Spaces and projects stay, without a client. */
export function deleteClient(db, userId, clientId) {
  requireManage(db, userId);
  const client = clientRow(db, clientId);
  if (db.prepare('SELECT 1 FROM invoices WHERE client_id = ?').get(clientId)) {
    throw new AuthError('This client has invoices, so it can’t be deleted. Archive it instead, or delete its drafts first.');
  }
  db.transaction(() => {
    db.prepare('DELETE FROM clients WHERE id = ?').run(clientId);
    log(db, userId, 'client', clientId, 'deleted', { name: client.name });
  })();
  return true;
}

// ---------------------------------------------------------------------------
// Contacts
// ---------------------------------------------------------------------------
function contactRow(db, contactId) {
  const row = db.prepare('SELECT id, client_id AS clientId, name FROM client_contacts WHERE id = ?').get(contactId ?? null);
  if (!row) throw notFound('contact');
  return row;
}

function contactValues(input) {
  return {
    name: text(input.name, 'name', 'name'),
    jobTitle: optional(input.jobTitle, 'jobTitle', 'job title'),
    email: optionalEmail(input.email),
    phone: optional(input.phone, 'phone', 'phone number', 40),
    notes: optional(input.notes, 'notes', 'notes', 2000)
  };
}

const clearPrimary = (db, clientId) => db.prepare('UPDATE client_contacts SET is_primary = 0 WHERE client_id = ?').run(clientId);

/** input: { name, jobTitle, email, phone, notes, isPrimary }. A client's first contact is its main contact. */
export function addContact(db, userId, clientId, input = {}) {
  requireManage(db, userId);
  clientRow(db, clientId);
  const v = contactValues(input);
  const first = !db.prepare('SELECT 1 FROM client_contacts WHERE client_id = ?').get(clientId);
  const primary = first || !!input.isPrimary;
  const id = randomUUID();
  db.transaction(() => {
    if (primary) clearPrimary(db, clientId);
    db.prepare(
      `INSERT INTO client_contacts (id, client_id, name, job_title, email, phone, notes, is_primary, created_by)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`
    ).run(id, clientId, v.name, v.jobTitle, v.email, v.phone, v.notes, primary ? 1 : 0, userId);
    log(db, userId, 'client', clientId, 'contact_added', { name: v.name });
  })();
  return getClient(db, userId, clientId);
}

/** Saves the whole form: every field is replaced. */
export function updateContact(db, userId, contactId, input = {}) {
  requireManage(db, userId);
  const { clientId } = contactRow(db, contactId);
  const v = contactValues(input);
  db.transaction(() => {
    if (input.isPrimary) clearPrimary(db, clientId);
    db.prepare(
      `UPDATE client_contacts SET name = ?, job_title = ?, email = ?, phone = ?, notes = ?, is_primary = ?, updated_at = ${NOW}
        WHERE id = ?`
    ).run(v.name, v.jobTitle, v.email, v.phone, v.notes, input.isPrimary ? 1 : 0, contactId);
    log(db, userId, 'client', clientId, 'contact_updated', { name: v.name });
  })();
  return getClient(db, userId, clientId);
}

export function deleteContact(db, userId, contactId) {
  requireManage(db, userId);
  const { clientId, name } = contactRow(db, contactId);
  db.transaction(() => {
    db.prepare('DELETE FROM client_contacts WHERE id = ?').run(contactId);
    log(db, userId, 'client', clientId, 'contact_deleted', { name });
  })();
  return getClient(db, userId, clientId);
}

// ---------------------------------------------------------------------------
// Links between clients and work
// ---------------------------------------------------------------------------
function canChange(check) {
  try {
    check();
    return true;
  } catch (err) {
    if (err instanceof AuthError) return false;
    throw err;
  }
}

/** The client work is run for: the project's own, or else its space's. Null without clients.view. */
export function clientOf(db, userId, { spaceId, projectId }) {
  if (!hasPermission(db, userId, 'clients.view')) return null;
  return (
    db
      .prepare(
        `SELECT c.id, c.name FROM spaces s LEFT JOIN projects p ON p.id = ? AND p.space_id = s.id
           JOIN clients c ON c.id = COALESCE(p.client_id, s.client_id) WHERE s.id = ?`
      )
      .get(projectId ?? null, spaceId) ?? null
  );
}

/** Clients to offer in a picker. */
export function clientChoices(db, userId) {
  requireView(db, userId);
  return db.prepare('SELECT id, name FROM clients WHERE archived_at IS NULL ORDER BY name COLLATE NOCASE').all();
}

function checkPlace(db, userId, place) {
  requireView(db, userId);
  if (place?.type === 'space') return requireSpaceManage(db, userId, place.id);
  if (place?.type === 'project') return requireProjectManage(db, userId, getProjectRow(db, place.id));
  throw new AuthError('Pick a space or project.');
}

/** For the "Client" dialog of a space or project: its own client, the one from its space, and the choices. */
export function placeClient(db, userId, place) {
  checkPlace(db, userId, place);
  const own = db
    .prepare(`SELECT c.id, c.name FROM ${place.type === 'space' ? 'spaces' : 'projects'} x JOIN clients c ON c.id = x.client_id WHERE x.id = ?`)
    .get(place.id);
  const inherited = place.type === 'project' ? clientOf(db, userId, { spaceId: getProjectRow(db, place.id).spaceId }) : null;
  const choices = clientChoices(db, userId);
  if (own && !choices.some((c) => c.id === own.id)) choices.unshift(own);
  return { client: own ?? null, inherited, choices };
}

/**
 * Links a space or project to a client, or with null takes the link away.
 * Needs the same access as renaming it. A linked space becomes a client space.
 */
export function setPlaceClient(db, userId, place, clientId) {
  checkPlace(db, userId, place);
  const table = place.type === 'space' ? 'spaces' : 'projects';
  const current = db.prepare(`SELECT client_id AS clientId FROM ${table} WHERE id = ?`).get(place.id).clientId;
  if ((clientId || null) === current) return true;
  const client = clientId ? linkableClient(db, clientId) : null;
  db.transaction(() => {
    db.prepare(`UPDATE ${table} SET client_id = ?, updated_at = ${NOW} WHERE id = ?`).run(client?.id ?? null, place.id);
    if (client && place.type === 'space') db.prepare("UPDATE spaces SET kind = 'client' WHERE id = ?").run(place.id);
    log(db, userId, place.type, place.id, client ? 'client_linked' : 'client_unlinked', client ? { name: client.name } : null);
  })();
  return true;
}

/** Spaces and projects the user could link to this client, for "Link work" on its page. */
export function linkChoices(db, userId, clientId) {
  requireView(db, userId);
  clientRow(db, clientId);
  const { ids, marks } = visibleMarks(db, userId);
  const spaces = db
    .prepare(
      `SELECT 'space' AS type, s.id, s.name, NULL AS spaceName, c.name AS clientName
         FROM spaces s LEFT JOIN clients c ON c.id = s.client_id
        WHERE s.id IN (${marks}) AND s.client_id IS NOT ? ORDER BY s.name COLLATE NOCASE`
    )
    .all(...ids, clientId)
    .filter((s) => canChange(() => requireSpaceManage(db, userId, s.id)));
  const projects = db
    .prepare(
      `SELECT 'project' AS type, p.id, p.name, s.name AS spaceName, c.name AS clientName
         FROM projects p JOIN spaces s ON s.id = p.space_id LEFT JOIN clients c ON c.id = ${PROJECT_CLIENT}
        WHERE p.archived_at IS NULL AND p.space_id IN (${marks}) AND ${PROJECT_CLIENT} IS NOT ?
        ORDER BY s.name COLLATE NOCASE, p.name COLLATE NOCASE`
    )
    .all(...ids, clientId)
    .filter((p) => canChange(() => requireProjectManage(db, userId, getProjectRow(db, p.id))));
  return [...spaces, ...projects];
}

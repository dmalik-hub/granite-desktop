// Clients, contacts, links to spaces and projects, access and search.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/main/db/index.js';
import m009 from '../src/main/db/migrations/009_client_contacts.js';
import { setupOwner } from '../src/main/services/auth.js';
import { createSpace } from '../src/main/services/workspace.js';
import * as work from '../src/main/services/work.js';
import * as people from '../src/main/services/users.js';
import * as clients from '../src/main/services/clients.js';
import { search } from '../src/main/services/search.js';

const PW = 'correct horse';
async function seed() {
  const db = openDatabase(':memory:');
  const owner = (await setupOwner(db, { businessName: 'Acme', displayName: 'Dana', username: 'dana', password: PW, confirmPassword: PW })).id;
  const user = async (username, roleId) =>
    (await people.createUser(db, owner, { displayName: username, username, roleId, password: 'temp-pass-1', confirmPassword: 'temp-pass-1' })).id;
  return { db, owner, user };
}
const field = (name) => (e) => e.field === name;

test('create, edit, archive, restore and delete a client', async () => {
  const { db, owner } = await seed();
  const c = clients.createClient(db, owner, { name: ' Northwind ', website: 'northwind.com', email: 'hi@northwind.com', status: 'lead' });
  assert.equal(c.name, 'Northwind');
  assert.equal(c.website, 'https://northwind.com');
  assert.throws(() => clients.createClient(db, owner, { name: '' }), field('name'));
  assert.throws(() => clients.createClient(db, owner, { name: 'NORTHWIND' }), /already has this name/);
  assert.throws(() => clients.createClient(db, owner, { name: 'B', email: 'nope' }), field('email'));
  for (const website of ['not a site', 'javascript:alert(1)', 'file:///c:/x.y']) {
    assert.throws(() => clients.createClient(db, owner, { name: 'B', website }), field('website'));
  }
  assert.throws(() => clients.createClient(db, owner, { name: 'B', status: 'vip' }), field('status'));

  const u = clients.updateClient(db, owner, c.id, { name: 'Northwind', status: 'active', industry: 'Retail' });
  assert.deepEqual([u.status, u.industry, u.website], ['active', 'Retail', null]);

  clients.setClientArchived(db, owner, c.id, true);
  assert.deepEqual(clients.clientChoices(db, owner), []);
  assert.ok(clients.listClients(db, owner)[0].archivedAt);
  assert.throws(() => clients.createClient(db, owner, { name: 'northwind' }), /archived client/);
  assert.equal(clients.setClientArchived(db, owner, c.id, false).archivedAt, null);

  const s = createSpace(db, owner, { name: 'NW', kind: 'client', clientId: c.id });
  clients.addContact(db, owner, c.id, { name: 'Sam' });
  clients.deleteClient(db, owner, c.id);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM client_contacts').get().n, 0);
  assert.equal(work.getWork(db, owner, { type: 'space', id: s.id }).client, null, 'the space stays');
});

test('contacts: the first is the main contact, and there is only ever one', async () => {
  const { db, owner } = await seed();
  const c = clients.createClient(db, owner, { name: 'Northwind' });
  let r = clients.addContact(db, owner, c.id, { name: 'Sam', email: 'sam@nw.com' });
  assert.equal(r.contacts[0].isPrimary, true);
  r = clients.addContact(db, owner, c.id, { name: 'Ali' });
  assert.deepEqual(r.contacts.map((k) => [k.name, k.isPrimary]), [['Sam', true], ['Ali', false]]);
  const ali = r.contacts[1];
  r = clients.updateContact(db, owner, ali.id, { name: 'Ali K', isPrimary: true });
  assert.deepEqual(r.contacts.map((k) => [k.name, k.isPrimary]), [['Ali K', true], ['Sam', false]]);
  assert.equal(clients.listClients(db, owner)[0].mainContact, 'Ali K');
  assert.throws(() => clients.addContact(db, owner, c.id, { name: 'X', email: 'bad' }), field('email'));
  r = clients.deleteContact(db, owner, ali.id);
  assert.deepEqual(r.contacts.map((k) => k.name), ['Sam']);
});

test('a project uses its space’s client unless it has its own', async () => {
  const { db, owner } = await seed();
  const nw = clients.createClient(db, owner, { name: 'Northwind' });
  const co = clients.createClient(db, owner, { name: 'Contoso' });
  const space = createSpace(db, owner, { name: 'Work', kind: 'internal', clientId: nw.id });
  assert.equal(work.getWork(db, owner, { type: 'space', id: space.id }).client, null, 'internal spaces have no client');
  const a = work.createProject(db, owner, { spaceId: space.id, name: 'A' });
  const b = work.createProject(db, owner, { spaceId: space.id, name: 'B' });
  const t = work.createTask(db, owner, { projectId: b.id, title: 'Brief' });

  clients.setPlaceClient(db, owner, { type: 'space', id: space.id }, nw.id);
  clients.setPlaceClient(db, owner, { type: 'project', id: b.id }, co.id);
  const data = work.getWork(db, owner, { type: 'space', id: space.id });
  assert.equal(data.space.kind, 'client');
  assert.equal(data.client.name, 'Northwind');
  assert.equal(work.getWork(db, owner, { type: 'project', id: a.id }).client.name, 'Northwind');
  assert.equal(work.getTask(db, owner, t.id).client.name, 'Contoso');

  const page = clients.getClient(db, owner, nw.id);
  assert.deepEqual(page.spaces.map((s) => s.name), ['Work']);
  assert.deepEqual(page.projects.map((p) => [p.name, p.isLinked, p.canUnlink]), [['A', false, false]]);
  assert.deepEqual(clients.getClient(db, owner, co.id).projects.map((p) => [p.name, p.openTasks, p.canUnlink]), [['B', 1, true]]);
  assert.deepEqual(clients.listClients(db, owner).map((c) => [c.name, c.projectCount, c.openTasks]), [['Contoso', 1, 1], ['Northwind', 1, 0]]);
  assert.deepEqual(clients.linkChoices(db, owner, co.id).map((x) => [x.type, x.name, x.clientName]), [
    ['space', 'Work', 'Northwind'],
    ['project', 'A', 'Northwind']
  ]);

  const info = clients.placeClient(db, owner, { type: 'project', id: b.id });
  assert.deepEqual([info.client.name, info.inherited.name, info.choices.length], ['Contoso', 'Northwind', 2]);
  clients.setPlaceClient(db, owner, { type: 'project', id: b.id }, null);
  assert.equal(work.getTask(db, owner, t.id).client.name, 'Northwind');

  clients.setClientArchived(db, owner, co.id, true);
  assert.throws(() => clients.setPlaceClient(db, owner, { type: 'project', id: b.id }, co.id), /archived/);
  assert.throws(() => createSpace(db, owner, { name: 'X', kind: 'client', clientId: co.id }), field('clientId'));
});

test('roles: managers change clients, members only see them, guests see nothing', async () => {
  const { db, owner, user } = await seed();
  const manager = await user('max', 'role_manager');
  const member = await user('moe', 'role_member');
  const guest = await user('gus', 'role_guest');
  const c = clients.createClient(db, manager, { name: 'Northwind' });
  clients.addContact(db, manager, c.id, { name: 'Sam', email: 'sam@nw.com' });

  const secret = createSpace(db, owner, { name: 'Secret', kind: 'client', isPrivate: true, clientId: c.id });
  const p = work.createProject(db, owner, { spaceId: secret.id, name: 'Hidden' });
  const seen = clients.getClient(db, member, c.id);
  assert.deepEqual([seen.canManage, seen.spaces, seen.projects], [false, [], []], 'private work stays hidden');
  assert.equal(clients.listClients(db, member)[0].projectCount, 0);
  assert.throws(() => clients.setPlaceClient(db, member, { type: 'project', id: p.id }, null), /no longer exists/);
  for (const fn of [
    () => clients.createClient(db, member, { name: 'B' }),
    () => clients.updateClient(db, member, c.id, { name: 'B' }),
    () => clients.setClientArchived(db, member, c.id, true),
    () => clients.deleteClient(db, member, c.id),
    () => clients.addContact(db, member, c.id, { name: 'B' }),
    () => clients.updateContact(db, member, seen.contacts[0].id, { name: 'B' }),
    () => clients.deleteContact(db, member, seen.contacts[0].id)
  ]) assert.throws(fn, /cannot change clients/);

  // A member can link a project they made, but not someone else's.
  const open = createSpace(db, owner, { name: 'Open' });
  const mine = work.createProject(db, member, { spaceId: open.id, name: 'Mine' });
  const theirs = work.createProject(db, owner, { spaceId: open.id, name: 'Theirs' });
  clients.setPlaceClient(db, member, { type: 'project', id: mine.id }, c.id);
  assert.throws(() => clients.setPlaceClient(db, member, { type: 'project', id: theirs.id }, c.id), /projects you created/);
  assert.throws(() => clients.setPlaceClient(db, member, { type: 'space', id: open.id }, c.id), /full access/);

  people.addSpaceMember(db, owner, open.id, guest, 'view');
  for (const fn of [() => clients.listClients(db, guest), () => clients.getClient(db, guest, c.id), () => clients.clientChoices(db, guest)]) {
    assert.throws(fn, /cannot see clients/);
  }
  assert.equal(work.getWork(db, guest, { type: 'project', id: mine.id }).client, null);

  // Search finds clients by name or contact, and never for guests.
  assert.equal(search(db, member, 'sam@nw').clients[0].contacts, 'Sam');
  assert.equal(search(db, member, 'north').clients[0].name, 'Northwind');
  assert.deepEqual(search(db, member, 'north', { types: ['tasks'] }).clients, []);
  assert.deepEqual(search(db, guest, 'north').clients, []);
});

test('the migration turns an old contact name into the main contact', () => {
  const db = openDatabase(':memory:');
  db.exec('DROP TABLE client_contacts');
  db.prepare("INSERT INTO clients (id, name, contact_name, email) VALUES ('c1', 'Old', ' Sam ', 'sam@old.com'), ('c2', 'None', NULL, NULL)").run();
  db.exec(m009.sql);
  assert.deepEqual(db.prepare('SELECT client_id, name, email, is_primary FROM client_contacts').all().map((r) => ({ ...r })), [
    { client_id: 'c1', name: 'Sam', email: 'sam@old.com', is_primary: 1 }
  ]);
});

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { openDatabase } from '../src/main/db/index.js';
import { hashPassword, verifyPassword } from '../src/main/services/passwords.js';
import { AuthError, hasPermission, needsSetup, setupOwner, signIn } from '../src/main/services/auth.js';
import { createSpace, getSidebar } from '../src/main/services/workspace.js';

const OWNER = {
  businessName: 'Acme Agency',
  displayName: 'Daniel Malik',
  username: 'daniel',
  email: 'owner@example.com',
  password: 'correct horse',
  confirmPassword: 'correct horse'
};

test('passwords are hashed with scrypt and verified', async () => {
  const hash = await hashPassword('s3cret-pass');
  assert.match(hash, /^scrypt\$32768\$8\$1\$/);
  assert.ok(!hash.includes('s3cret-pass'));
  assert.equal(await verifyPassword('s3cret-pass', hash), true);
  assert.equal(await verifyPassword('wrong-pass', hash), false);
  assert.notEqual(await hashPassword('s3cret-pass'), hash, 'each hash has its own salt');
  await assert.rejects(hashPassword('short'));
});

test('first run creates the account holder and the Owner', async () => {
  const db = openDatabase(':memory:');
  assert.equal(needsSetup(db), true);
  const user = await setupOwner(db, OWNER);
  assert.equal(needsSetup(db), false);
  assert.equal(user.roleKey, 'owner');
  assert.equal(user.displayName, 'Daniel Malik');
  assert.equal(user.firstName, 'Daniel');
  assert.equal('password_hash' in user, false);
  assert.ok(user.permissions.includes('account.manage'));
  const account = db.prepare('SELECT * FROM account').get();
  assert.equal(account.business_name, 'Acme Agency');
  assert.equal(account.account_holder_user_id, user.id);
});

test('setup validates input and runs only once', async () => {
  const db = openDatabase(':memory:');
  await assert.rejects(setupOwner(db, { ...OWNER, username: 'a b' }), (e) => e.field === 'username');
  await assert.rejects(setupOwner(db, { ...OWNER, password: 'short', confirmPassword: 'short' }), (e) => e.field === 'password');
  await assert.rejects(setupOwner(db, { ...OWNER, confirmPassword: 'different!' }), (e) => e.field === 'confirmPassword');
  await assert.rejects(setupOwner(db, { ...OWNER, businessName: ' ' }), (e) => e.field === 'businessName');
  await setupOwner(db, OWNER);
  await assert.rejects(setupOwner(db, { ...OWNER, username: 'other' }), AuthError);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM users').get().n, 1);
});

test('sign in by username or email; wrong password counts failures', async () => {
  const db = openDatabase(':memory:');
  await setupOwner(db, OWNER);
  await assert.rejects(signIn(db, 'daniel', 'nope nope'), /not right/);
  await assert.rejects(signIn(db, 'nobody', 'nope nope'), /not right/);
  assert.equal(db.prepare('SELECT failed_login_count n FROM users').get().n, 1);

  const byName = await signIn(db, 'DANIEL', OWNER.password);
  assert.equal(byName.username, 'daniel');
  assert.ok(byName.lastLoginAt);
  assert.equal(db.prepare('SELECT failed_login_count n FROM users').get().n, 0);
  const byEmail = await signIn(db, 'owner@example.com', OWNER.password);
  assert.equal(byEmail.id, byName.id);
});

test('disabled users cannot sign in', async () => {
  const db = openDatabase(':memory:');
  const owner = await setupOwner(db, OWNER);
  db.prepare("UPDATE users SET status = 'disabled' WHERE id = ?").run(owner.id);
  await assert.rejects(signIn(db, 'daniel', OWNER.password), /disabled/);
});

async function addUser(db, username, roleId) {
  const id = randomUUID();
  db.prepare('INSERT INTO users (id, username, password_hash, role_id) VALUES (?, ?, ?, ?)').run(
    id, username, await hashPassword('password123'), roleId
  );
  db.prepare('INSERT INTO user_profiles (user_id, display_name) VALUES (?, ?)').run(id, username);
  return id;
}

test('roles control who can create spaces', async () => {
  const db = openDatabase(':memory:');
  const owner = await setupOwner(db, OWNER);
  const member = await addUser(db, 'mia', 'role_member');
  assert.equal(hasPermission(db, owner.id, 'spaces.create'), true);
  assert.equal(hasPermission(db, member, 'spaces.create'), false);
  assert.throws(() => createSpace(db, member, { name: 'Nope' }), /cannot create spaces/);
  assert.throws(() => createSpace(db, owner.id, { name: '  ' }), (e) => e.field === 'name');
});

test('sidebar tree shows Space > Folder > Project and hides private spaces', async () => {
  const db = openDatabase(':memory:');
  const owner = await setupOwner(db, OWNER);
  const member = await addUser(db, 'mia', 'role_member');

  const clients = createSpace(db, owner.id, { name: 'Clients', kind: 'client' });
  createSpace(db, owner.id, { name: 'Secret', isPrivate: true });
  const statuses = db.prepare('SELECT name FROM statuses WHERE space_id = ? ORDER BY sort_order').all(clients.id);
  assert.deepEqual(statuses.map((s) => s.name), ['To do', 'In progress', 'In review', 'Done']);

  const folder = randomUUID();
  db.prepare('INSERT INTO folders (id, space_id, name) VALUES (?, ?, ?)').run(folder, clients.id, 'Northwind');
  const inFolder = randomUUID();
  const loose = randomUUID();
  db.prepare('INSERT INTO projects (id, space_id, folder_id, name) VALUES (?, ?, ?, ?)').run(inFolder, clients.id, folder, 'Website refresh');
  db.prepare('INSERT INTO projects (id, space_id, name) VALUES (?, ?, ?)').run(loose, clients.id, 'Retainer');
  db.prepare("INSERT INTO user_favorites (user_id, entity_type, entity_id) VALUES (?, 'project', ?)").run(owner.id, inFolder);

  const ownerView = getSidebar(db, owner.id);
  assert.deepEqual(ownerView.spaces.map((s) => s.name), ['Clients', 'Secret']);
  const c = ownerView.spaces[0];
  assert.equal(c.folders[0].name, 'Northwind');
  assert.deepEqual(c.folders[0].projects.map((p) => p.name), ['Website refresh']);
  assert.deepEqual(c.projects.map((p) => p.name), ['Retainer']);
  assert.deepEqual(ownerView.favorites, [{ type: 'project', id: inFolder, name: 'Website refresh' }]);
  assert.equal(ownerView.counts.inbox, 0);

  const memberView = getSidebar(db, member);
  assert.deepEqual(memberView.spaces.map((s) => s.name), ['Clients']);
});

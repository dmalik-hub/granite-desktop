// Users, roles, profiles, the account holder profile and space members.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/main/db/index.js';
import { getUser, setupOwner, signIn } from '../src/main/services/auth.js';
import { createSpace, getSidebar } from '../src/main/services/workspace.js';
import { createSession, hash, resumeSession } from '../src/main/services/sessions.js';
import * as work from '../src/main/services/work.js';
import * as people from '../src/main/services/users.js';

const PW = 'correct horse';

async function seed() {
  const db = openDatabase(':memory:');
  const owner = (await setupOwner(db, { businessName: 'Acme', displayName: 'Daniel Malik', username: 'daniel', password: PW, confirmPassword: PW })).id;
  return { db, owner };
}

const newUser = (db, actor, username, roleId, extra = {}) =>
  people.createUser(db, actor, { displayName: `${username} Person`, username, roleId, password: 'temp-pass-1', confirmPassword: 'temp-pass-1', ...extra });

test('the Owner adds users with a temporary password they must change', async () => {
  const { db, owner } = await seed();
  const sara = await newUser(db, owner, 'sara', 'role_member', { email: 'sara@example.com', jobTitle: 'Designer' });
  assert.equal(sara.roleKey, 'member');
  assert.equal(sara.mustChangePassword, true);
  assert.equal(sara.jobTitle, 'Designer');

  await assert.rejects(newUser(db, owner, 'sara', 'role_member'), /username is taken/);
  await assert.rejects(newUser(db, owner, 'sara2', 'role_member', { email: 'SARA@example.com' }), /already has this email/);
  await assert.rejects(newUser(db, owner, 'boss', 'role_owner'), /only one Owner/);
  await assert.rejects(newUser(db, owner, 'x', 'role_member'), /3 to 32/);
  await assert.rejects(newUser(db, owner, 'short', 'role_member', { password: 'a', confirmPassword: 'a' }), /at least 8/);

  // Signing in works, but the app asks for a new password first.
  const signedIn = await signIn(db, 'sara', 'temp-pass-1');
  assert.equal(signedIn.mustChangePassword, true);
  await assert.rejects(people.changePassword(db, sara.id, { currentPassword: 'nope', password: 'new-pass-22', confirmPassword: 'new-pass-22' }), /current password/);
  await assert.rejects(people.changePassword(db, sara.id, { currentPassword: 'temp-pass-1', password: 'temp-pass-1', confirmPassword: 'temp-pass-1' }), /not just used/);
  const changed = await people.changePassword(db, sara.id, { currentPassword: 'temp-pass-1', password: 'new-pass-22', confirmPassword: 'new-pass-22' });
  assert.equal(changed.mustChangePassword, false);
  await signIn(db, 'sara', 'new-pass-22');

  const list = people.listUsers(db, owner);
  assert.deepEqual(list.map((u) => u.username), ['daniel', 'sara']);
  assert.equal(list[0].isAccountHolder, true);
  assert.equal(list[0].canManage, false, 'nobody manages the Owner (or themselves) from the list');
  assert.equal(list[1].canManage, true);
});

test('role rules: admins manage users, nobody manages the Owner, members cannot manage', async () => {
  const { db, owner } = await seed();
  const admin = await newUser(db, owner, 'ada', 'role_admin');
  const member = await newUser(db, owner, 'moe', 'role_member');
  const manager = await newUser(db, owner, 'max', 'role_manager');

  // Admin: can add and change people up to Admin, never the Owner.
  const guest = await newUser(db, admin.id, 'gus', 'role_guest');
  people.updateUser(db, admin.id, member.id, { roleId: 'role_manager', displayName: 'Mo Ahmed' });
  assert.equal(people.listUsers(db, owner).find((u) => u.id === member.id).roleKey, 'manager');
  assert.throws(() => people.updateUser(db, admin.id, owner, { displayName: 'X' }), /Only the Owner/);
  assert.throws(() => people.setUserActive(db, admin.id, admin.id, false), /your own details/);
  assert.throws(() => people.updateUser(db, admin.id, member.id, { roleId: 'role_owner' }), /only one Owner/);

  // Manager and member: can see people, cannot manage them.
  assert.equal(people.listUsers(db, manager.id).length, 5);
  assert.throws(() => people.updateUser(db, manager.id, guest.id, { displayName: 'X' }), /cannot manage users/);
  await assert.rejects(newUser(db, manager.id, 'nope', 'role_member'), /cannot add users/);
  // Guests cannot even see the list of people.
  assert.throws(() => people.listUsers(db, guest.id), /cannot see/);
  assert.throws(() => people.listRoles(db, guest.id), /cannot see roles/);

  const { roles, permissions } = people.listRoles(db, admin.id);
  assert.deepEqual(roles.map((r) => r.key), ['owner', 'admin', 'manager', 'member', 'guest']);
  assert.equal(roles[0].assignable, false);
  assert.equal(roles[1].assignable, true);
  assert.equal(roles[0].permissions.length, permissions.length, 'the Owner has every permission');
});

test('deactivating signs a person out everywhere and blocks sign-in', async () => {
  const { db, owner } = await seed();
  const sara = await newUser(db, owner, 'sara', 'role_member');
  await people.changePassword(db, sara.id, { currentPassword: 'temp-pass-1', password: 'new-pass-22', confirmPassword: 'new-pass-22' });
  const token = createSession(db, sara.id);
  assert.equal(resumeSession(db, token), sara.id);

  people.setUserActive(db, owner, sara.id, false);
  assert.equal(resumeSession(db, token), null);
  await assert.rejects(signIn(db, 'sara', 'new-pass-22'), /disabled/);
  assert.equal(people.listUsers(db, owner).find((u) => u.id === sara.id).status, 'disabled');

  people.setUserActive(db, owner, sara.id, true);
  await signIn(db, 'sara', 'new-pass-22');

  // Reset password: temporary again, old sign-ins forgotten.
  const t2 = createSession(db, sara.id);
  await people.resetPassword(db, owner, sara.id, { password: 'reset-pass-3', confirmPassword: 'reset-pass-3' });
  assert.equal(resumeSession(db, t2), null);
  assert.equal((await signIn(db, 'sara', 'reset-pass-3')).mustChangePassword, true);
});

test('changing your password keeps this PC signed in and forgets the others', async () => {
  const { db, owner } = await seed();
  const here = createSession(db, owner);
  const there = createSession(db, owner);
  await people.changePassword(db, owner, { currentPassword: PW, password: 'brand-new-pw', confirmPassword: 'brand-new-pw' }, hash(here));
  assert.equal(resumeSession(db, here), owner);
  assert.equal(resumeSession(db, there), null);
});

test('personal profile and account holder profile', async () => {
  const { db, owner } = await seed();
  const user = people.updateProfile(db, owner, {
    displayName: 'Danial M.', firstName: 'Danial', lastName: 'Malik', jobTitle: 'Founder', phone: '+92 300 0000000', email: 'd@example.com', bio: 'Hi'
  });
  assert.equal(user.displayName, 'Danial M.');
  assert.equal(user.email, 'd@example.com');
  assert.equal(people.getProfile(db, owner).bio, 'Hi');
  assert.throws(() => people.updateProfile(db, owner, { displayName: ' ' }), /name people see/);

  const admin = await newUser(db, owner, 'ada', 'role_admin');
  assert.throws(() => people.updateProfile(db, admin.id, { displayName: 'Ada', email: 'd@example.com' }), /already has this email/);

  const account = people.updateAccountProfile(db, owner, { businessName: 'Acme Studio', city: 'Lahore', country: 'Pakistan', website: 'acme.example' });
  assert.equal(account.businessName, 'Acme Studio');
  assert.equal(account.city, 'Lahore');
  assert.equal(account.holderName, 'Danial M.');
  assert.equal(account.canEdit, true);
  assert.throws(() => people.updateAccountProfile(db, owner, { businessName: '' }), /business or workspace name/);

  // Admins can read the account holder profile but not change it.
  assert.equal(people.getAccountProfile(db, admin.id).canEdit, false);
  assert.throws(() => people.updateAccountProfile(db, admin.id, { businessName: 'Hijack' }), /Only the Owner/);
});

test('space members: private spaces, access levels and guests', async () => {
  const { db, owner } = await seed();
  const sara = await newUser(db, owner, 'sara', 'role_member');
  const gus = await newUser(db, owner, 'gus', 'role_guest');
  const space = createSpace(db, owner, { name: 'Secret', isPrivate: true });
  const project = work.createProject(db, owner, { spaceId: space.id, name: 'Launch' });

  assert.equal(getSidebar(db, sara.id).spaces.length, 0);
  assert.deepEqual(work.getSpaceOptions(db, space.id).users.map((u) => u.username), ['daniel'], 'only people who can open the space are offered as assignees');

  let m = people.addSpaceMember(db, owner, space.id, sara.id, 'view');
  assert.deepEqual(m.members.map((x) => [x.username, x.accessLevel]), [['daniel', 'full'], ['sara', 'view']]);
  assert.equal(getSidebar(db, sara.id).spaces.length, 1);
  assert.throws(() => work.createTask(db, sara.id, { projectId: project.id, title: 'Nope' }), /only view/);

  people.updateSpaceMember(db, owner, space.id, sara.id, 'edit');
  work.createTask(db, sara.id, { projectId: project.id, title: 'Yes' });
  assert.throws(() => people.listSpaceMembers(db, sara.id, space.id), /full access/);

  // Guests: view or comment only.
  assert.throws(() => people.addSpaceMember(db, owner, space.id, gus.id, 'edit'), /Guests can only view or comment/);
  people.addSpaceMember(db, owner, space.id, gus.id, 'comment');
  assert.equal(getSidebar(db, gus.id).spaces.length, 1);
  // Making a member a guest lowers their access to comment.
  people.updateUser(db, owner, sara.id, { roleId: 'role_guest' });
  assert.equal(people.listSpaceMembers(db, owner, space.id).members.find((x) => x.id === sara.id).accessLevel, 'comment');

  // The creator cannot lock themselves out; removing others works.
  people.updateSpaceMember(db, owner, space.id, owner, 'view'); // Owner has spaces.manage, so this is allowed
  people.removeSpaceMember(db, owner, space.id, gus.id);
  assert.equal(getSidebar(db, gus.id).spaces.length, 0);

  // A manager who created a space has full access to it but cannot drop their own access.
  const max = await newUser(db, owner, 'max', 'role_manager');
  db.prepare("DELETE FROM role_permissions WHERE role_id = 'role_manager' AND permission_key = 'spaces.manage'").run();
  const own = createSpace(db, max.id, { name: 'Max space', isPrivate: true });
  assert.throws(() => people.removeSpaceMember(db, max.id, own.id, max.id), /cannot remove yourself/);
  assert.equal(getUser(db, max.id).roleKey, 'manager');
});

// People and access: user management (create, edit, deactivate, reset
// password), the built-in roles, your own profile and password, the account
// holder (business) profile and who can open each space.
// Pure functions over a database handle so they can be tested in plain Node.
// Every function takes the signed-in user's id first and checks access.
import { randomUUID } from 'node:crypto';
import { AuthError, getUser, hasPermission } from './auth.js';
import { hashPassword, verifyPassword, MIN_PASSWORD_LENGTH } from './passwords.js';
import { spaceAccess } from './work.js';
import { stopRunning } from './tracking.js';
import { checkCurrency, parseDecimal, percentText } from './money.js';

const USERNAME_RE = /^[a-zA-Z0-9._-]{3,32}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const ACCESS_LEVELS = ['view', 'comment', 'edit', 'full'];
const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')";

const clean = (value) => (typeof value === 'string' ? value.trim() : '');
const optional = (value, field, label, max = 120) => {
  const v = clean(value);
  if (v.length > max) throw new AuthError(`Keep the ${label} under ${max} characters.`, field);
  return v || null;
};

function log(db, userId, type, id, action, details) {
  db.prepare('INSERT INTO activity_log (user_id, entity_type, entity_id, action, details) VALUES (?, ?, ?, ?, ?)').run(
    userId,
    type,
    id,
    action,
    details ? JSON.stringify(details) : null
  );
}

function checkEmail(db, email, exceptId) {
  if (!email) return null;
  if (!EMAIL_RE.test(email)) throw new AuthError('Enter a valid email address.', 'email');
  const taken = db.prepare('SELECT id FROM users WHERE email = ? AND id IS NOT ?').get(email, exceptId ?? null);
  if (taken) throw new AuthError('Another user already has this email address.', 'email');
  return email;
}

function checkPassword(password, confirm, field = 'password') {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    throw new AuthError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`, field);
  }
  if (password !== confirm) throw new AuthError('The passwords do not match.', 'confirmPassword');
}

function roleRow(db, roleId) {
  return db.prepare('SELECT id, key, name, rank FROM roles WHERE id = ?').get(roleId);
}

function actorRank(db, userId) {
  return db.prepare('SELECT r.rank FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?').get(userId)?.rank ?? 0;
}

/**
 * Roles the actor may give to someone: never Owner (there is one Owner, the
 * account holder) and never a role above the actor's own.
 */
function assignableRole(db, actorId, roleId) {
  const role = roleRow(db, roleId);
  if (!role) throw new AuthError('Choose a role.', 'roleId');
  if (role.key === 'owner') throw new AuthError('There is only one Owner: the account holder.', 'roleId');
  if (role.rank > actorRank(db, actorId)) throw new AuthError('You cannot give a role above your own.', 'roleId');
  return role;
}

/** The target user, if the actor may manage them. Nobody manages the Owner or themselves here. */
function manageable(db, actorId, targetId) {
  if (!hasPermission(db, actorId, 'users.manage')) throw new AuthError('Your role cannot manage users.');
  const target = db
    .prepare('SELECT u.id, u.status, r.key AS roleKey, r.rank FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ?')
    .get(targetId);
  if (!target) throw new AuthError('That user no longer exists.');
  if (target.id === actorId) throw new AuthError('Change your own details on your Profile page.');
  if (target.roleKey === 'owner') throw new AuthError('Only the Owner can change the Owner’s details.');
  if (target.rank > actorRank(db, actorId)) throw new AuthError('You cannot change someone whose role is above yours.');
  return target;
}

// ---------------------------------------------------------------------------
// Users
// ---------------------------------------------------------------------------
const USER_COLUMNS = `u.id, u.username, u.email, u.status, u.last_login_at AS lastLoginAt,
  u.must_change_password AS mustChangePassword, u.created_at AS createdAt,
  COALESCE(p.display_name, u.username) AS displayName, p.job_title AS jobTitle,
  r.id AS roleId, r.key AS roleKey, r.name AS roleName, r.rank AS roleRank`;

/** Everyone in the workspace, for Settings > Users. Needs users.view. */
export function listUsers(db, userId) {
  if (!hasPermission(db, userId, 'users.view')) throw new AuthError('Your role cannot see the list of users.');
  const canManage = hasPermission(db, userId, 'users.manage');
  const rank = actorRank(db, userId);
  const holder = db.prepare('SELECT account_holder_user_id AS id FROM account WHERE id = 1').get()?.id;
  return db
    .prepare(
      `SELECT ${USER_COLUMNS} FROM users u JOIN roles r ON r.id = u.role_id
         LEFT JOIN user_profiles p ON p.user_id = u.id
        ORDER BY u.status, r.rank DESC, displayName COLLATE NOCASE`
    )
    .all()
    .map((u) => ({
      ...u,
      mustChangePassword: !!u.mustChangePassword,
      isAccountHolder: u.id === holder,
      isYou: u.id === userId,
      canManage: canManage && u.id !== userId && u.roleKey !== 'owner' && u.roleRank <= rank
    }));
}

/** The built-in roles with what each can do, for Settings > Roles. */
export function listRoles(db, userId) {
  if (!hasPermission(db, userId, 'users.view')) throw new AuthError('Your role cannot see roles.');
  const rank = actorRank(db, userId);
  const roles = db
    .prepare(
      `SELECT r.id, r.key, r.name, r.description, r.rank,
              (SELECT COUNT(*) FROM users u WHERE u.role_id = r.id AND u.status = 'active') AS userCount
         FROM roles r ORDER BY r.rank DESC`
    )
    .all();
  const grants = db.prepare('SELECT role_id AS roleId, permission_key AS k FROM role_permissions').all();
  const permissions = db.prepare('SELECT key, area, description FROM permissions ORDER BY area, key').all();
  return {
    roles: roles.map((r) => ({
      ...r,
      assignable: r.key !== 'owner' && r.rank <= rank,
      permissions: grants.filter((g) => g.roleId === r.id).map((g) => g.k)
    })),
    permissions
  };
}

/** Adds a person with a temporary password they must change at first sign-in. */
export async function createUser(db, actorId, input = {}) {
  if (!hasPermission(db, actorId, 'users.manage')) throw new AuthError('Your role cannot add users.');
  const displayName = clean(input.displayName);
  const username = clean(input.username);
  if (!displayName) throw new AuthError('Enter the person’s name.', 'displayName');
  if (displayName.length > 80) throw new AuthError('Keep the name under 80 characters.', 'displayName');
  if (!USERNAME_RE.test(username)) throw new AuthError('Use 3 to 32 letters, numbers, dots, dashes or underscores.', 'username');
  if (db.prepare('SELECT 1 FROM users WHERE username = ?').get(username)) {
    throw new AuthError('That username is taken.', 'username');
  }
  const email = checkEmail(db, clean(input.email) || null);
  const role = assignableRole(db, actorId, input.roleId);
  const jobTitle = optional(input.jobTitle, 'jobTitle', 'job title');
  checkPassword(input.password, input.confirmPassword);

  const passwordHash = await hashPassword(input.password);
  const id = randomUUID();
  const [firstName, ...rest] = displayName.split(/\s+/);
  db.transaction(() => {
    db.prepare(
      `INSERT INTO users (id, username, email, password_hash, role_id, must_change_password)
       VALUES (?, ?, ?, ?, ?, 1)`
    ).run(id, username, email, passwordHash, role.id);
    db.prepare(
      'INSERT INTO user_profiles (user_id, first_name, last_name, display_name, job_title) VALUES (?, ?, ?, ?, ?)'
    ).run(id, firstName, rest.join(' ') || null, displayName, jobTitle);
    log(db, actorId, 'user', id, 'created', { role: role.key });
  })();
  return listUsers(db, actorId).find((u) => u.id === id);
}

/** Changes someone's name, email, job title or role. */
export function updateUser(db, actorId, targetId, patch = {}) {
  manageable(db, actorId, targetId);
  db.transaction(() => {
    if (patch.displayName !== undefined) {
      const name = clean(patch.displayName);
      if (!name) throw new AuthError('Enter the person’s name.', 'displayName');
      if (name.length > 80) throw new AuthError('Keep the name under 80 characters.', 'displayName');
      db.prepare(`UPDATE user_profiles SET display_name = ?, updated_at = ${NOW} WHERE user_id = ?`).run(name, targetId);
    }
    if (patch.jobTitle !== undefined) {
      const title = optional(patch.jobTitle, 'jobTitle', 'job title');
      db.prepare(`UPDATE user_profiles SET job_title = ?, updated_at = ${NOW} WHERE user_id = ?`).run(title, targetId);
    }
    if (patch.email !== undefined) {
      const email = checkEmail(db, clean(patch.email) || null, targetId);
      db.prepare(`UPDATE users SET email = ?, updated_at = ${NOW} WHERE id = ?`).run(email, targetId);
    }
    if (patch.roleId !== undefined) {
      const role = assignableRole(db, actorId, patch.roleId);
      db.prepare(`UPDATE users SET role_id = ?, updated_at = ${NOW} WHERE id = ?`).run(role.id, targetId);
      // A guest can at most comment, whatever their space memberships said before.
      if (role.key === 'guest') {
        db.prepare("UPDATE space_members SET access_level = 'comment' WHERE user_id = ? AND access_level IN ('edit', 'full')").run(targetId);
      }
      log(db, actorId, 'user', targetId, 'role_changed', { role: role.key });
    }
    log(db, actorId, 'user', targetId, 'updated');
  })();
  return listUsers(db, actorId).find((u) => u.id === targetId);
}

/** Deactivates (signs out everywhere, cannot sign in) or reactivates someone. */
export function setUserActive(db, actorId, targetId, active) {
  manageable(db, actorId, targetId);
  db.transaction(() => {
    db.prepare(`UPDATE users SET status = ?, updated_at = ${NOW} WHERE id = ?`).run(active ? 'active' : 'disabled', targetId);
    if (!active) {
      db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
      // A running timer would keep counting for someone who can no longer sign in.
      stopRunning(db, targetId);
    }
    log(db, actorId, 'user', targetId, active ? 'reactivated' : 'deactivated');
  })();
  return listUsers(db, actorId).find((u) => u.id === targetId);
}

/** Sets a temporary password; the person must choose a new one when they next sign in. */
export async function resetPassword(db, actorId, targetId, input = {}) {
  manageable(db, actorId, targetId);
  checkPassword(input.password, input.confirmPassword);
  const hash = await hashPassword(input.password);
  db.transaction(() => {
    db.prepare(
      `UPDATE users SET password_hash = ?, must_change_password = 1, failed_login_count = 0, updated_at = ${NOW} WHERE id = ?`
    ).run(hash, targetId);
    db.prepare('DELETE FROM sessions WHERE user_id = ?').run(targetId);
    log(db, actorId, 'user', targetId, 'password_reset');
  })();
  return true;
}

// ---------------------------------------------------------------------------
// Your own profile and password
// ---------------------------------------------------------------------------
export function getProfile(db, userId) {
  const row = db
    .prepare(
      `SELECT p.first_name AS firstName, p.last_name AS lastName, p.display_name AS displayName,
              p.job_title AS jobTitle, p.phone, p.bio, u.email, u.username
         FROM users u LEFT JOIN user_profiles p ON p.user_id = u.id WHERE u.id = ?`
    )
    .get(userId);
  if (!row) throw new AuthError('Please sign in again.');
  return row;
}

/** Saves the personal profile: name, job title, email, phone and a short bio. */
export function updateProfile(db, userId, input = {}) {
  const displayName = clean(input.displayName);
  if (!displayName) throw new AuthError('Enter the name people see.', 'displayName');
  if (displayName.length > 80) throw new AuthError('Keep the name under 80 characters.', 'displayName');
  const values = {
    userId,
    displayName,
    firstName: optional(input.firstName, 'firstName', 'first name', 60),
    lastName: optional(input.lastName, 'lastName', 'last name', 60),
    jobTitle: optional(input.jobTitle, 'jobTitle', 'job title'),
    phone: optional(input.phone, 'phone', 'phone number', 40),
    bio: optional(input.bio, 'bio', 'bio', 500)
  };
  const email = checkEmail(db, clean(input.email) || null, userId);
  db.transaction(() => {
    db.prepare(
      `INSERT INTO user_profiles (user_id, display_name, first_name, last_name, job_title, phone, bio)
       VALUES (@userId, @displayName, @firstName, @lastName, @jobTitle, @phone, @bio)
       ON CONFLICT(user_id) DO UPDATE SET display_name = excluded.display_name, first_name = excluded.first_name,
         last_name = excluded.last_name, job_title = excluded.job_title, phone = excluded.phone, bio = excluded.bio,
         updated_at = ${NOW}`
    ).run(values);
    db.prepare(`UPDATE users SET email = ?, updated_at = ${NOW} WHERE id = ?`).run(email, userId);
    log(db, userId, 'user', userId, 'profile_updated');
  })();
  return getUser(db, userId);
}

/**
 * Changes your own password after checking the current one. Clears "must
 * change password" and forgets your other remembered sign-ins.
 * keepSession: the token hash of the remembered sign-in on this PC, which stays.
 */
export async function changePassword(db, userId, input = {}, keepSession) {
  const row = db.prepare('SELECT password_hash FROM users WHERE id = ?').get(userId);
  if (!row) throw new AuthError('Please sign in again.');
  if (!(await verifyPassword(input.currentPassword ?? '', row.password_hash))) {
    throw new AuthError('That is not your current password.', 'currentPassword');
  }
  checkPassword(input.password, input.confirmPassword);
  if (input.password === input.currentPassword) throw new AuthError('Choose a password you have not just used.', 'password');
  const hash = await hashPassword(input.password);
  db.transaction(() => {
    db.prepare(`UPDATE users SET password_hash = ?, must_change_password = 0, updated_at = ${NOW} WHERE id = ?`).run(hash, userId);
    db.prepare('DELETE FROM sessions WHERE user_id = ? AND token_hash IS NOT ?').run(userId, keepSession ?? null);
    log(db, userId, 'user', userId, 'password_changed');
  })();
  return getUser(db, userId);
}

// ---------------------------------------------------------------------------
// Account holder profile
// ---------------------------------------------------------------------------
const ACCOUNT_FIELDS = {
  businessName: ['business_name', 'business name', 80],
  legalName: ['legal_name', 'legal name', 120],
  email: ['email', 'email', 120],
  phone: ['phone', 'phone number', 40],
  website: ['website', 'website', 200],
  addressLine1: ['address_line1', 'address', 120],
  addressLine2: ['address_line2', 'address', 120],
  city: ['city', 'city', 80],
  region: ['region', 'state or region', 80],
  postalCode: ['postal_code', 'postal code', 20],
  country: ['country', 'country', 80],
  taxId: ['tax_id', 'tax ID', 40],
  paymentDetails: ['payment_details', 'payment details', 1000]
};

/** What new invoices start with. A missing value leaves the saved one as it is. */
function invoiceDefaults(input) {
  const out = {};
  if (input.currency !== undefined) out.currency = checkCurrency(input.currency);
  if (input.invoiceTermsDays !== undefined) {
    const typed = String(input.invoiceTermsDays).trim();
    if (!/^\d{1,3}$/.test(typed) || Number(typed) > 365) throw new AuthError('Enter a number of days from 0 to 365.', 'invoiceTermsDays');
    out.invoice_terms_days = Number(typed);
  }
  if (input.invoiceTaxRate !== undefined) out.invoice_tax_rate = taxRate(input.invoiceTaxRate, 'invoiceTaxRate');
  return out;
}

/** "15" or "7.5" percent as hundredths of a percent; empty is no tax. */
export function taxRate(value, field = 'taxRate') {
  const rate = parseDecimal(value ?? '', 2, { empty: 0 });
  if (rate === null || rate < 0 || rate > 10000) throw new AuthError('Enter a percentage from 0 to 100, like 15 or 7.5.', field);
  return rate;
}

/** The account holder (business) profile. Everyone signed in can read it. */
export function getAccountProfile(db, userId) {
  const cols = Object.entries(ACCOUNT_FIELDS).map(([k, [c]]) => `a.${c} AS ${k}`).join(', ');
  const row = db
    .prepare(
      `SELECT ${cols}, a.currency, a.invoice_terms_days AS invoiceTermsDays, a.invoice_tax_rate AS taxRate, a.account_holder_user_id AS holderId,
              COALESCE(p.display_name, u.username) AS holderName
         FROM account a LEFT JOIN users u ON u.id = a.account_holder_user_id
         LEFT JOIN user_profiles p ON p.user_id = a.account_holder_user_id
        WHERE a.id = 1`
    )
    .get();
  const { taxRate: rate, ...account } = row;
  return { ...account, invoiceTaxRate: percentText(rate), canEdit: hasPermission(db, userId, 'account.manage') };
}

/** Saves the account holder profile. Needs account.manage (the Owner). */
export function updateAccountProfile(db, userId, input = {}) {
  if (!hasPermission(db, userId, 'account.manage')) throw new AuthError('Only the Owner can change the account holder details.');
  const values = {};
  for (const [key, [col, label, max]] of Object.entries(ACCOUNT_FIELDS)) {
    values[col] = optional(input[key], key, label, max);
  }
  if (!values.business_name) throw new AuthError('Enter the business or workspace name.', 'businessName');
  if (values.email && !EMAIL_RE.test(values.email)) throw new AuthError('Enter a valid email address.', 'email');
  Object.assign(values, invoiceDefaults(input));
  const sets = Object.keys(values).map((c) => `${c} = @${c}`).join(', ');
  db.prepare(`UPDATE account SET ${sets}, updated_at = ${NOW} WHERE id = 1`).run(values);
  log(db, userId, 'account', '1', 'updated');
  return getAccountProfile(db, userId);
}

// ---------------------------------------------------------------------------
// Space members: who can open a space and how much they can do there
// ---------------------------------------------------------------------------
function requireSpaceManage(db, userId, spaceId) {
  const level = spaceAccess(db, userId, spaceId);
  if (level !== 'full' && !hasPermission(db, userId, 'spaces.manage')) {
    throw new AuthError('Only people with full access to this space can change who is in it.');
  }
}

/** Members of a space, plus the people who could be added. */
export function listSpaceMembers(db, userId, spaceId) {
  requireSpaceManage(db, userId, spaceId);
  const space = db.prepare('SELECT id, name, is_private AS isPrivate FROM spaces WHERE id = ?').get(spaceId);
  const members = db
    .prepare(
      `SELECT u.id, u.username, COALESCE(p.display_name, u.username) AS displayName, m.access_level AS accessLevel,
              r.key AS roleKey, r.name AS roleName
         FROM space_members m JOIN users u ON u.id = m.user_id JOIN roles r ON r.id = u.role_id
         LEFT JOIN user_profiles p ON p.user_id = u.id
        WHERE m.space_id = ? AND u.status = 'active'
        ORDER BY displayName COLLATE NOCASE`
    )
    .all(spaceId);
  const others = db
    .prepare(
      `SELECT u.id, u.username, COALESCE(p.display_name, u.username) AS displayName, r.key AS roleKey, r.name AS roleName
         FROM users u JOIN roles r ON r.id = u.role_id LEFT JOIN user_profiles p ON p.user_id = u.id
        WHERE u.status = 'active' AND u.id NOT IN (SELECT user_id FROM space_members WHERE space_id = ?)
        ORDER BY displayName COLLATE NOCASE`
    )
    .all(spaceId);
  return { space: { ...space, isPrivate: !!space.isPrivate }, members, others, you: userId };
}

function checkLevel(db, memberId, level) {
  if (!ACCESS_LEVELS.includes(level)) throw new AuthError('Choose an access level.', 'accessLevel');
  const role = db.prepare("SELECT r.key FROM users u JOIN roles r ON r.id = u.role_id WHERE u.id = ? AND u.status = 'active'").get(memberId);
  if (!role) throw new AuthError('That user no longer exists or is deactivated.');
  if (role.key === 'guest' && !['view', 'comment'].includes(level)) {
    throw new AuthError('Guests can only view or comment.', 'accessLevel');
  }
}

export function addSpaceMember(db, userId, spaceId, memberId, level = 'edit') {
  requireSpaceManage(db, userId, spaceId);
  checkLevel(db, memberId, level);
  db.prepare(
    `INSERT INTO space_members (space_id, user_id, access_level) VALUES (?, ?, ?)
     ON CONFLICT(space_id, user_id) DO UPDATE SET access_level = excluded.access_level`
  ).run(spaceId, memberId, level);
  log(db, userId, 'space', spaceId, 'member_added', { userId: memberId, level });
  return listSpaceMembers(db, userId, spaceId);
}

export function updateSpaceMember(db, userId, spaceId, memberId, level) {
  requireSpaceManage(db, userId, spaceId);
  if (memberId === userId && !hasPermission(db, userId, 'spaces.manage')) {
    throw new AuthError('You cannot change your own access. Ask another person with full access.');
  }
  checkLevel(db, memberId, level);
  db.prepare('UPDATE space_members SET access_level = ? WHERE space_id = ? AND user_id = ?').run(level, spaceId, memberId);
  log(db, userId, 'space', spaceId, 'member_changed', { userId: memberId, level });
  return listSpaceMembers(db, userId, spaceId);
}

export function removeSpaceMember(db, userId, spaceId, memberId) {
  requireSpaceManage(db, userId, spaceId);
  if (memberId === userId && !hasPermission(db, userId, 'spaces.manage')) {
    throw new AuthError('You cannot remove yourself. Ask another person with full access.');
  }
  db.prepare('DELETE FROM space_members WHERE space_id = ? AND user_id = ?').run(spaceId, memberId);
  log(db, userId, 'space', spaceId, 'member_removed', { userId: memberId });
  return listSpaceMembers(db, userId, spaceId);
}

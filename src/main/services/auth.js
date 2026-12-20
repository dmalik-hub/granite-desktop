// Local accounts: first-run setup, sign in and permission checks.
// Pure functions over a database handle (src/main/db/sqlite.js) so they can be tested in Node.
import { randomUUID } from 'node:crypto';
import { hashPassword, verifyPassword, MIN_PASSWORD_LENGTH } from './passwords.js';

export class AuthError extends Error {
  constructor(message, field) {
    super(message);
    this.name = 'AuthError';
    this.field = field;
  }
}

// Used when the username does not exist, so a failed sign-in takes the same
// time whether or not the account exists.
let dummyHash;
async function getDummyHash() {
  dummyHash ??= await hashPassword('granite-not-a-real-password');
  return dummyHash;
}

export function needsSetup(db) {
  return db.prepare('SELECT COUNT(*) AS n FROM users').get().n === 0;
}

const USERNAME_RE = /^[a-zA-Z0-9._-]{3,32}$/;
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

function clean(value) {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * First run: creates the account holder (business) profile and the Owner
 * user with their personal profile. Only allowed while there are no users.
 */
export async function setupOwner(db, input) {
  if (!needsSetup(db)) throw new AuthError('Granite is already set up. Sign in instead.');

  const businessName = clean(input?.businessName);
  const displayName = clean(input?.displayName);
  const username = clean(input?.username);
  const email = clean(input?.email) || null;
  const password = input?.password ?? '';

  if (!businessName) throw new AuthError('Enter your business or workspace name.', 'businessName');
  if (!displayName) throw new AuthError('Enter your name.', 'displayName');
  if (!USERNAME_RE.test(username)) {
    throw new AuthError('Use 3 to 32 letters, numbers, dots, dashes or underscores.', 'username');
  }
  if (email && !EMAIL_RE.test(email)) throw new AuthError('Enter a valid email address.', 'email');
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    throw new AuthError(`Use at least ${MIN_PASSWORD_LENGTH} characters.`, 'password');
  }
  if (password !== input?.confirmPassword) {
    throw new AuthError('The passwords do not match.', 'confirmPassword');
  }

  const passwordHash = await hashPassword(password);
  const userId = randomUUID();
  const [firstName, ...rest] = displayName.split(/\s+/);

  db.transaction(() => {
    // Re-check inside the transaction in case two setups raced.
    if (!needsSetup(db)) throw new AuthError('Granite is already set up. Sign in instead.');
    db.prepare(
      `INSERT INTO users (id, username, email, password_hash, role_id)
       VALUES (?, ?, ?, ?, 'role_owner')`
    ).run(userId, username, email, passwordHash);
    db.prepare(
      `INSERT INTO user_profiles (user_id, first_name, last_name, display_name)
       VALUES (?, ?, ?, ?)`
    ).run(userId, firstName, rest.join(' ') || null, displayName);
    db.prepare(
      `INSERT INTO account (id, business_name, account_holder_user_id, email)
       VALUES (1, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET business_name = excluded.business_name,
         account_holder_user_id = excluded.account_holder_user_id,
         updated_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now')`
    ).run(businessName, userId, email);
    db.prepare(
      `INSERT INTO activity_log (user_id, entity_type, entity_id, action)
       VALUES (?, 'user', ?, 'created')`
    ).run(userId, userId);
  })();

  return getUser(db, userId);
}

/** Checks a username (or email) and password. Returns the user or throws. */
export async function signIn(db, login, password) {
  const name = clean(login);
  if (!name || !password) throw new AuthError('Enter your username and password.');

  const row = db
    .prepare('SELECT id, password_hash, status FROM users WHERE username = ? OR email = ?')
    .get(name, name);

  const ok = await verifyPassword(password, row ? row.password_hash : await getDummyHash());
  if (!row || !ok) {
    if (row) {
      db.prepare('UPDATE users SET failed_login_count = failed_login_count + 1 WHERE id = ?').run(row.id);
    }
    throw new AuthError('That username or password is not right.');
  }
  if (row.status !== 'active') throw new AuthError('This account is disabled. Ask an admin to turn it back on.');

  db.prepare(
    `UPDATE users SET failed_login_count = 0,
       last_login_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?`
  ).run(row.id);
  db.prepare(
    `INSERT INTO activity_log (user_id, entity_type, entity_id, action)
     VALUES (?, 'user', ?, 'signed_in')`
  ).run(row.id, row.id);
  return getUser(db, row.id);
}

/** The signed-in user as the UI sees it: never includes the password hash. */
export function getUser(db, userId) {
  const user = db
    .prepare(
      `SELECT u.id, u.username, u.email, u.status, u.must_change_password AS mustChangePassword,
              u.last_login_at AS lastLoginAt,
              p.display_name AS displayName, p.first_name AS firstName, p.last_name AS lastName,
              p.job_title AS jobTitle, p.theme, p.theme_mode AS themeMode,
              p.theme_light AS themeLight, p.theme_dark AS themeDark,
              r.id AS roleId, r.key AS roleKey, r.name AS roleName
         FROM users u
         JOIN roles r ON r.id = u.role_id
         LEFT JOIN user_profiles p ON p.user_id = u.id
        WHERE u.id = ?`
    )
    .get(userId);
  if (!user) return null;
  user.displayName ??= user.username;
  user.mustChangePassword = !!user.mustChangePassword;
  user.permissions = getPermissions(db, userId);
  return user;
}

export function getPermissions(db, userId) {
  return db
    .prepare(
      `SELECT rp.permission_key AS k FROM users u
         JOIN role_permissions rp ON rp.role_id = u.role_id
        WHERE u.id = ? ORDER BY k`
    )
    .all(userId)
    .map((r) => r.k);
}

export function hasPermission(db, userId, key) {
  return !!db
    .prepare(
      `SELECT 1 FROM users u JOIN role_permissions rp ON rp.role_id = u.role_id
        WHERE u.id = ? AND u.status = 'active' AND rp.permission_key = ?`
    )
    .get(userId, key);
}

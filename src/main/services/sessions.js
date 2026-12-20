// Remembered sign-ins. The token itself stays on this PC in an encrypted file
// (see main/sessionStore.js); the database keeps only its SHA-256 hash.
import { createHash, randomBytes, randomUUID } from 'node:crypto';

export const hash = (token) => createHash('sha256').update(token).digest('hex');

/** Starts a remembered sign-in for the user and returns its secret token. */
export function createSession(db, userId) {
  const token = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO sessions (id, user_id, token_hash) VALUES (?, ?, ?)').run(randomUUID(), userId, hash(token));
  return token;
}

/** Returns the user id for a saved token, or null if it is unknown or the account is not active. */
export function resumeSession(db, token) {
  if (typeof token !== 'string' || !token) return null;
  const row = db
    .prepare(
      `SELECT s.id, s.user_id AS userId FROM sessions s JOIN users u ON u.id = s.user_id
        WHERE s.token_hash = ? AND u.status = 'active'`
    )
    .get(hash(token));
  if (!row) return null;
  db.prepare("UPDATE sessions SET last_used_at = strftime('%Y-%m-%dT%H:%M:%fZ', 'now') WHERE id = ?").run(row.id);
  return row.userId;
}

/** Forgets a saved token (Sign out). */
export function endSession(db, token) {
  if (typeof token !== 'string' || !token) return;
  db.prepare('DELETE FROM sessions WHERE token_hash = ?').run(hash(token));
}

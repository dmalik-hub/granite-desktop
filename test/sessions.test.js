import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/main/db/index.js';
import { setupOwner } from '../src/main/services/auth.js';
import { createSession, endSession, resumeSession } from '../src/main/services/sessions.js';

const OWNER = {
  businessName: 'Acme Agency',
  displayName: 'Owner',
  username: 'owner',
  password: 'correct horse',
  confirmPassword: 'correct horse'
};

test('a remembered sign-in survives a restart until sign out', async () => {
  const db = openDatabase(':memory:');
  const user = await setupOwner(db, OWNER);
  const token = createSession(db, user.id);

  const stored = db.prepare('SELECT token_hash FROM sessions').get().token_hash;
  assert.notEqual(stored, token, 'only a hash is stored');
  assert.equal(resumeSession(db, token), user.id);
  assert.equal(resumeSession(db, 'not-a-token'), null);
  assert.equal(resumeSession(db, null), null);

  endSession(db, token);
  assert.equal(resumeSession(db, token), null);
});

test('a disabled account is not signed back in', async () => {
  const db = openDatabase(':memory:');
  const user = await setupOwner(db, OWNER);
  const token = createSession(db, user.id);
  db.prepare("UPDATE users SET status = 'disabled' WHERE id = ?").run(user.id);
  assert.equal(resumeSession(db, token), null);
});

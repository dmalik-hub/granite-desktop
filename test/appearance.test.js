import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDatabase } from '../src/main/db/index.js';
import { getUser, setupOwner } from '../src/main/services/auth.js';
import { getAppearance, setAppearance } from '../src/main/services/appearance.js';

const OWNER = {
  businessName: 'Acme Agency',
  displayName: 'Owner',
  username: 'owner',
  password: 'correct horse',
  confirmPassword: 'correct horse'
};

test('appearance defaults to Carbon White and saves per person', async () => {
  const db = openDatabase(':memory:');
  const user = await setupOwner(db, OWNER);
  assert.deepEqual(getAppearance(db, user.id), { theme: 'white', mode: 'fixed', light: 'white', dark: 'g100' });

  assert.equal(setAppearance(db, user.id, { theme: 'g90' }).theme, 'g90');
  const saved = setAppearance(db, user.id, { mode: 'system', light: 'g10', dark: 'g90' });
  assert.deepEqual(saved, { theme: 'g90', mode: 'system', light: 'g10', dark: 'g90' });

  const u = getUser(db, user.id);
  assert.equal(u.theme, 'g90');
  assert.equal(u.themeMode, 'system');
  assert.equal(u.themeLight, 'g10');
  assert.equal(u.themeDark, 'g90');
});

test('only Carbon themes are accepted, and light/dark stay in their family', async () => {
  const db = openDatabase(':memory:');
  const user = await setupOwner(db, OWNER);
  assert.throws(() => setAppearance(db, user.id, { theme: 'purple' }), /four Carbon themes/);
  assert.throws(() => setAppearance(db, user.id, { light: 'g100' }), /White or Gray 10/);
  assert.throws(() => setAppearance(db, user.id, { dark: 'white' }), /Gray 90 or Gray 100/);
  assert.throws(() => setAppearance(db, user.id, { mode: 'auto' }));
  assert.equal(getAppearance(db, user.id).theme, 'white');
});

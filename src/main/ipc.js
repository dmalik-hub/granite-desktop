// IPC handlers: the only way the UI reaches the database.
// The signed-in user lives here in the main process, never in the UI.
import { ipcMain } from 'electron';
import { getDatabaseInfo } from './db/index.js';
import { AuthError, getUser, needsSetup, setupOwner, signIn } from './services/auth.js';
import { createSpace, getAccount, getSidebar } from './services/workspace.js';

/** Turns errors into plain objects; only AuthError messages reach the UI. */
function wrap(fn) {
  return async (_event, ...args) => {
    try {
      return { ok: true, data: await fn(...args) };
    } catch (err) {
      if (err instanceof AuthError) return { ok: false, error: err.message, field: err.field };
      console.error(err);
      return { ok: false, error: 'Something went wrong. Please try again.' };
    }
  };
}

export function registerIpc({ db, dbPath, app, onAuthChange }) {
  let currentUserId = null;

  const requireUser = () => {
    const user = currentUserId && getUser(db, currentUserId);
    if (!user || user.status !== 'active') {
      currentUserId = null;
      throw new AuthError('Please sign in again.');
    }
    return user;
  };

  const setUser = (id) => {
    currentUserId = id;
    onAuthChange(!!id);
  };

  const handle = (channel, fn) => ipcMain.handle(channel, wrap(fn));

  handle('app:info', () => ({ name: app.getName(), version: app.getVersion() }));

  handle('auth:state', () => ({
    needsSetup: needsSetup(db),
    user: currentUserId ? getUser(db, currentUserId) : null,
    account: getAccount(db)
  }));
  handle('auth:setup', async (input) => {
    const user = await setupOwner(db, input);
    setUser(user.id);
    return user;
  });
  handle('auth:signIn', async (login, password) => {
    const user = await signIn(db, login, password);
    setUser(user.id);
    return user;
  });
  handle('auth:signOut', () => {
    setUser(null);
    return true;
  });

  handle('db:info', () => {
    requireUser();
    return getDatabaseInfo(db, dbPath);
  });
  handle('workspace:sidebar', () => getSidebar(db, requireUser().id));
  handle('spaces:create', (input) => createSpace(db, requireUser().id, input));
}

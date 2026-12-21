// IPC for Settings > Backup, and the automatic backup schedule.
// Only roles with backup.manage (Owner and Admin) can back up or restore.
// The file dialogs run here; the UI gets file names, never paths to open.
import { BrowserWindow, dialog, shell } from 'electron';
import { randomUUID } from 'node:crypto';
import { basename, join } from 'node:path';
import { AuthError } from './services/auth.js';
import { migrations } from './db/migrations/index.js';
import {
  EXTENSION,
  FREQUENCIES,
  cleanSettingsPatch,
  createBackup,
  isDue,
  listBackups,
  pruneAutoBackups,
  readBackupInfo,
  readSettings,
  stageRestore,
  writeSettings
} from './backup.js';

const CHECK_EVERY = 10 * 60 * 1000; // look for a due automatic backup every 10 minutes

export function registerBackupIpc({ db, app, handle, requireUser }) {
  const userData = app.getPath('userData');
  const defaultFolder = join(app.getPath('documents'), 'Granite backups');
  const load = () => readSettings(userData, defaultFolder);
  const save = (patch) => writeSettings(userData, { ...load(), ...patch });

  const requireBackup = () => {
    const user = requireUser();
    if (!user.permissions.includes('backup.manage')) throw new AuthError('Only the Owner and Admins can back up or restore Granite.');
    return user;
  };

  // One backup or restore at a time.
  let busy = false;
  let restarting = false; // set once a restore is staged; nothing else may run
  const exclusive = async (fn) => {
    if (busy || restarting) throw new AuthError('A backup is already running. Try again in a moment.');
    busy = true;
    try {
      return await fn();
    } finally {
      busy = false;
    }
  };

  const changed = () => {
    for (const win of BrowserWindow.getAllWindows()) win.webContents.send('menu:command', { command: 'backup-changed' });
  };

  const run = (kind, user) =>
    createBackup({ db, userDataPath: userData, folder: load().folder, kind, appVersion: app.getVersion(), userName: user?.displayName ?? null });

  handle('backup:state', async () => {
    requireBackup();
    const s = load();
    const nextAutoAt = s.auto
      ? new Date(s.lastAutoAt ? Date.parse(s.lastAutoAt) + FREQUENCIES[s.frequency] : Date.now()).toISOString()
      : null;
    let backups = [];
    let folderError = null;
    try {
      backups = await listBackups(s.folder);
    } catch (err) {
      folderError = err.message;
    }
    return {
      auto: s.auto,
      frequency: s.frequency,
      keep: s.keep,
      folder: s.folder,
      isDefaultFolder: s.folder === defaultFolder,
      lastAutoAt: s.lastAutoAt,
      nextAutoAt,
      lastBackup: s.lastBackup,
      lastError: s.lastError,
      lastRestore: s.lastRestore,
      folderError,
      backups
    };
  });

  handle('backup:update', (patch) => {
    requireBackup();
    const clean = cleanSettingsPatch(patch);
    save(clean);
    if ('keep' in clean) pruneAutoBackups(load().folder, clean.keep).catch(() => {});
    return true;
  });

  handle('backup:chooseFolder', async () => {
    requireBackup();
    const choice = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow(), {
      title: 'Choose the backup folder',
      defaultPath: load().folder,
      properties: ['openDirectory', 'createDirectory']
    });
    if (choice.canceled || !choice.filePaths.length) return false;
    const folder = choice.filePaths[0];
    if (folder.toLowerCase().startsWith(userData.toLowerCase())) {
      throw new AuthError('Choose a folder outside Granite’s data folder, so a backup survives if that folder is lost.');
    }
    save({ folder });
    return true;
  });

  handle('backup:useDefaultFolder', () => {
    requireBackup();
    save({ folder: defaultFolder });
    return true;
  });

  handle('backup:openFolder', async () => {
    requireBackup();
    const error = await shell.openPath(load().folder);
    if (error) throw new AuthError(`Windows could not open the folder: ${error}`);
    return true;
  });

  const inFolder = (fileName) => {
    const name = basename(String(fileName ?? ''));
    if (!name || name !== fileName || !name.toLowerCase().endsWith(`.${EXTENSION}`)) throw new AuthError('That backup is not in the backup folder.');
    return join(load().folder, name);
  };

  handle('backup:show', (fileName) => {
    requireBackup();
    shell.showItemInFolder(inFolder(fileName));
    return true;
  });

  handle('backup:run', () => {
    const user = requireBackup();
    return exclusive(async () => {
      const result = await run('manual', user);
      save({ lastBackup: result });
      return result;
    });
  });

  // Restore: pick (or name) a file, see what's in it, then confirm.
  const pending = new Map(); // token -> path
  const offer = (path) => {
    const info = readBackupInfo(path);
    const token = randomUUID();
    pending.clear();
    pending.set(token, path);
    return { token, fileName: basename(path), ...info };
  };

  handle('backup:pickRestore', async () => {
    requireBackup();
    const choice = await dialog.showOpenDialog(BrowserWindow.getFocusedWindow(), {
      title: 'Restore from a backup file',
      defaultPath: load().folder,
      properties: ['openFile'],
      filters: [{ name: 'Granite backup', extensions: [EXTENSION] }]
    });
    if (choice.canceled || !choice.filePaths.length) return null;
    return offer(choice.filePaths[0]);
  });

  handle('backup:inspect', (fileName) => {
    requireBackup();
    return offer(inFolder(fileName));
  });

  handle('backup:restore', (token) => {
    const user = requireBackup();
    const source = pending.get(token);
    if (!source) throw new AuthError('Choose the backup again.');
    pending.delete(token);
    return exclusive(async () => {
      // First keep what is here now, so the restore can be undone.
      const safety = await run('before-restore', user);
      const info = await stageRestore({ source, userDataPath: userData, migrations });
      restarting = true;
      save({ lastBackup: safety, lastRestore: { at: new Date().toISOString(), fileName: basename(source), createdAt: info.createdAt, by: user.displayName } });
      // Restart so the restored database opens fresh (see applyPendingRestore in main/index.js).
      setTimeout(() => {
        db.close();
        app.relaunch();
        app.exit(0);
      }, 1500);
      return { safetyFileName: safety.fileName };
    });
  });

  // Automatic backups, whoever is signed in (or nobody). A missed one runs
  // soon after Granite next starts.
  const autoBackup = async () => {
    const s = load();
    if (busy || restarting || !isDue(s)) return;
    try {
      await exclusive(async () => {
        const result = await run('auto', null);
        save({ lastAutoAt: result.createdAt, lastBackup: result, lastError: null });
        await pruneAutoBackups(s.folder, s.keep);
      });
    } catch (err) {
      console.error(err);
      save({ lastError: { at: new Date().toISOString(), message: err instanceof AuthError ? err.message : 'The automatic backup did not finish.' } });
    }
    changed();
  };
  setTimeout(autoBackup, 60 * 1000);
  setInterval(autoBackup, CHECK_EVERY);
}

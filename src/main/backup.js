// Backup and restore.
//
// A backup is one file (*.granitebackup). It is itself a SQLite database: a
// consistent copy of granite.db made with VACUUM INTO, plus two extra tables
// that hold the backup's details and every file of the attachments folder.
// One file is easy to copy to a USB drive or another disk, and SQLite checks
// it for damage when it is read back.
//
// Restoring never swaps the live database under the running app. The backup
// is checked and unpacked into a "restore-pending" folder, Granite restarts,
// and applyPendingRestore() moves it into place before the database opens.
//
// This module has no Electron imports so it can be tested in plain Node.
import { DatabaseSync } from 'node:sqlite';
import { copyFile, mkdir, readdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { existsSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, normalize, relative, sep } from 'node:path';
import { randomUUID } from 'node:crypto';
import { AuthError } from './services/auth.js';

export const EXTENSION = 'granitebackup';
export const FORMAT = 1;
const META = 'granite_backup';
const FILES = 'granite_backup_files';
const PENDING = 'restore-pending';
const READY = 'ready.json';

export const KINDS = {
  manual: 'Granite backup',
  auto: 'Granite auto backup',
  'before-restore': 'Granite before restore'
};

const DAY = 24 * 60 * 60 * 1000;
export const FREQUENCIES = { daily: DAY, weekly: 7 * DAY };

// ---------------------------------------------------------------- settings

/** Backup settings live in a JSON file beside the database, so a restore never changes them. */
export function defaultSettings(defaultFolder) {
  return { auto: true, frequency: 'daily', keep: 10, folder: defaultFolder, lastAutoAt: null, lastBackup: null, lastError: null, lastRestore: null };
}

export function readSettings(userDataPath, defaultFolder) {
  const base = defaultSettings(defaultFolder);
  try {
    const saved = JSON.parse(readFileSync(join(userDataPath, 'backup-settings.json'), 'utf8'));
    return { ...base, ...saved, folder: saved.folder || defaultFolder };
  } catch {
    return base;
  }
}

export function writeSettings(userDataPath, settings) {
  writeFileSync(join(userDataPath, 'backup-settings.json'), JSON.stringify(settings, null, 2));
  return settings;
}

/** Checks a settings change from the UI and returns the cleaned values. */
export function cleanSettingsPatch(patch = {}) {
  const out = {};
  if ('auto' in patch) out.auto = !!patch.auto;
  if ('frequency' in patch) {
    if (!(patch.frequency in FREQUENCIES)) throw new AuthError('Choose every day or every week.', 'frequency');
    out.frequency = patch.frequency;
  }
  if ('keep' in patch) {
    const keep = Number(patch.keep);
    if (!Number.isInteger(keep) || keep < 1 || keep > 100) throw new AuthError('Keep between 1 and 100 automatic backups.', 'keep');
    out.keep = keep;
  }
  return out;
}

/** True when an automatic backup is due. */
export function isDue(settings, now = Date.now()) {
  if (!settings.auto) return false;
  if (!settings.lastAutoAt) return true;
  return now - Date.parse(settings.lastAutoAt) >= FREQUENCIES[settings.frequency ?? 'daily'];
}

// ---------------------------------------------------------------- helpers

const pad = (n) => String(n).padStart(2, '0');

/** "Granite backup 2026-12-21 191205.granitebackup", in local time (Windows file names can't hold ":"). */
export function backupFileName(kind, date = new Date()) {
  const stamp = `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`;
  return `${KINDS[kind] ?? KINDS.manual} ${stamp}.${EXTENSION}`;
}

/** Every file under root, as paths relative to it with forward slashes. */
async function walk(root, dir = root) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw err;
  }
  const out = [];
  for (const e of entries) {
    const full = join(dir, e.name);
    if (e.isDirectory()) out.push(...(await walk(root, full)));
    else if (e.isFile()) out.push(relative(root, full).split(sep).join('/'));
  }
  return out;
}

/** Joins a stored relative path onto root, refusing anything that would land outside it. */
function inside(root, relPath) {
  if (typeof relPath !== 'string' || !relPath || isAbsolute(relPath) || relPath.includes('\0')) throw new AuthError('This backup file is damaged.');
  const full = normalize(join(root, ...relPath.split('/')));
  if (!full.startsWith(normalize(root) + sep)) throw new AuthError('This backup file is damaged.');
  return full;
}

function latestVersionOf(migrations) {
  return Math.max(0, ...migrations.map((m) => m.version));
}

// ---------------------------------------------------------------- backup

/**
 * Writes a backup of the open database and the attachments folder into
 * folder. kind: 'manual' | 'auto' | 'before-restore'. Returns its details.
 */
export async function createBackup({ db, userDataPath, folder, kind = 'manual', appVersion = '', userName = null }) {
  if (!KINDS[kind]) throw new Error(`Unknown backup kind ${kind}`);
  try {
    await mkdir(folder, { recursive: true });
  } catch {
    throw new AuthError('Granite could not open the backup folder. Check that the drive is connected, or choose another folder.');
  }
  const createdAt = new Date();
  const first = backupFileName(kind, createdAt);
  let fileName = first;
  for (let n = 2; existsSync(join(folder, fileName)); n++) fileName = first.replace(`.${EXTENSION}`, ` (${n}).${EXTENSION}`);
  const target = join(folder, fileName);
  const partial = join(folder, `.${randomUUID()}.partial`);

  try {
    // A consistent copy of the whole database, even while it is in use.
    db.prepare('VACUUM INTO ?').run(partial);

    const copy = new DatabaseSync(partial);
    try {
      copy.exec(`
        CREATE TABLE ${META} (key TEXT PRIMARY KEY, value TEXT);
        CREATE TABLE ${FILES} (path TEXT PRIMARY KEY, size INTEGER NOT NULL, data BLOB NOT NULL);
      `);
      // Old sign-ins are of no use in a copy; everyone signs in again after a restore.
      copy.exec('DELETE FROM sessions');

      const root = join(userDataPath, 'attachments');
      const paths = await walk(root);
      const addFile = copy.prepare(`INSERT INTO ${FILES} (path, size, data) VALUES (?, ?, ?)`);
      let bytes = 0;
      for (const p of paths) {
        const data = await readFile(join(root, ...p.split('/')));
        addFile.run(p, data.length, data);
        bytes += data.length;
      }

      const count = (table) => copy.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
      const meta = {
        format: String(FORMAT),
        app: 'Granite',
        appVersion,
        kind,
        createdAt: createdAt.toISOString(),
        createdBy: userName ?? '',
        schemaVersion: String(copy.prepare('SELECT MAX(version) AS v FROM schema_migrations').get().v ?? 0),
        workspace: copy.prepare('SELECT business_name AS n FROM account LIMIT 1').get()?.n ?? '',
        users: String(count('users')),
        spaces: String(count('spaces')),
        tasks: String(count('tasks')),
        files: String(paths.length),
        fileBytes: String(bytes)
      };
      const setMeta = copy.prepare(`INSERT INTO ${META} (key, value) VALUES (?, ?)`);
      for (const [k, v] of Object.entries(meta)) setMeta.run(k, v);
    } finally {
      copy.close();
    }

    await rename(partial, target);
  } catch (err) {
    await rm(partial, { force: true }).catch(() => {});
    if (err instanceof AuthError) throw err;
    if (err.code === 'ENOSPC') throw new AuthError('There is not enough free space on the drive for the backup.');
    if (err.code === 'EACCES' || err.code === 'EPERM') throw new AuthError('Windows did not let Granite write to the backup folder. Choose another folder.');
    throw err;
  }

  const info = await stat(target);
  return { fileName, size: info.size, createdAt: createdAt.toISOString(), kind };
}

/** Reads a backup file's details. Throws AuthError if it isn't a Granite backup. */
export function readBackupInfo(path) {
  let file;
  try {
    file = new DatabaseSync(path, { readOnly: true });
  } catch {
    throw new AuthError('This is not a Granite backup file.');
  }
  try {
    let rows;
    try {
      rows = file.prepare(`SELECT key, value FROM ${META}`).all();
    } catch {
      throw new AuthError('This is not a Granite backup file.');
    }
    const meta = Object.fromEntries(rows.map((r) => [r.key, r.value]));
    if (meta.app !== 'Granite') throw new AuthError('This is not a Granite backup file.');
    if (Number(meta.format) > FORMAT) throw new AuthError('This backup was made by a newer Granite. Update Granite first (Help > Update app).');
    const num = (k) => Number(meta[k] ?? 0);
    return {
      kind: KINDS[meta.kind] ? meta.kind : 'manual',
      createdAt: meta.createdAt,
      createdBy: meta.createdBy || null,
      appVersion: meta.appVersion || null,
      schemaVersion: num('schemaVersion'),
      workspace: meta.workspace || null,
      users: num('users'),
      spaces: num('spaces'),
      tasks: num('tasks'),
      files: num('files'),
      fileBytes: num('fileBytes')
    };
  } finally {
    file.close();
  }
}

/** The Granite backups in folder, newest first. Files that aren't backups are left out. */
export async function listBackups(folder) {
  let names;
  try {
    names = await readdir(folder);
  } catch (err) {
    if (err.code === 'ENOENT') return [];
    throw new AuthError('Granite could not open the backup folder. Check that the drive is connected, or choose another folder.');
  }
  const out = [];
  for (const fileName of names) {
    if (!fileName.toLowerCase().endsWith(`.${EXTENSION}`)) continue;
    const path = join(folder, fileName);
    try {
      const info = await stat(path);
      if (!info.isFile()) continue;
      out.push({ fileName, size: info.size, ...readBackupInfo(path) });
    } catch {
      // Unreadable or not a backup: skip it.
    }
  }
  return out.sort((a, b) => (b.createdAt ?? '').localeCompare(a.createdAt ?? ''));
}

/** Deletes the oldest automatic backups so only keep of them remain. Others are never deleted. */
export async function pruneAutoBackups(folder, keep) {
  const autos = (await listBackups(folder)).filter((b) => b.kind === 'auto');
  const removed = [];
  for (const b of autos.slice(keep)) {
    await rm(join(folder, b.fileName), { force: true });
    removed.push(b.fileName);
  }
  return removed;
}

// ---------------------------------------------------------------- restore

/**
 * Checks a backup file and unpacks it into userData/restore-pending, ready
 * for applyPendingRestore() at the next start. migrations: the app's list,
 * so a backup from a newer Granite is refused. Returns the backup's details.
 */
export async function stageRestore({ source, userDataPath, migrations }) {
  const info = readBackupInfo(source);
  if (info.schemaVersion > latestVersionOf(migrations)) {
    throw new AuthError('This backup was made by a newer Granite. Update Granite first (Help > Update app).');
  }

  const pending = join(userDataPath, PENDING);
  await rm(pending, { recursive: true, force: true });
  await mkdir(join(pending, 'attachments'), { recursive: true });
  const dbFile = join(pending, 'granite.db');

  try {
    await copyFile(source, dbFile);
    const copy = new DatabaseSync(dbFile);
    try {
      if (copy.prepare('PRAGMA quick_check').get().quick_check !== 'ok') throw new AuthError('This backup file is damaged.');
      const users = copy.prepare("SELECT COUNT(*) AS n FROM users WHERE status = 'active'").get().n;
      if (!users) throw new AuthError('This backup has no one who can sign in.');

      const files = copy.prepare(`SELECT path, size, data FROM ${FILES}`).all();
      for (const f of files) {
        const target = inside(join(pending, 'attachments'), f.path);
        await mkdir(dirname(target), { recursive: true });
        await writeFile(target, f.data);
      }

      copy.exec(`DROP TABLE ${META}; DROP TABLE ${FILES}; DELETE FROM sessions;`);
      copy.exec('VACUUM');
    } finally {
      copy.close();
    }
    // Written last: without it, the next start throws the half-made folder away.
    await writeFile(join(pending, READY), JSON.stringify({ stagedAt: new Date().toISOString(), backup: info }));
  } catch (err) {
    await rm(pending, { recursive: true, force: true }).catch(() => {});
    if (err instanceof AuthError) throw err;
    if (err.code === 'ENOSPC') throw new AuthError('There is not enough free space on the drive to restore.');
    if (err.message?.includes('no such table')) throw new AuthError('This backup file is damaged.');
    throw err;
  }
  return info;
}

/**
 * Runs at start-up, before the database opens. If a restore is staged,
 * replaces granite.db and the attachments folder with it. Returns the
 * restored backup's details, or null.
 */
export function applyPendingRestore(userDataPath) {
  const pending = join(userDataPath, PENDING);
  if (!existsSync(pending)) return null;
  const ready = join(pending, READY);
  if (!existsSync(ready)) {
    rmSync(pending, { recursive: true, force: true });
    return null;
  }
  const { backup } = JSON.parse(readFileSync(ready, 'utf8'));

  // Each step is safe to repeat, so a restore cut short (power loss) finishes at the next start.
  const dbPath = join(userDataPath, 'granite.db');
  const stagedDb = join(pending, 'granite.db');
  const stagedFiles = join(pending, 'attachments');
  if (existsSync(stagedDb)) {
    for (const suffix of ['', '-wal', '-shm']) rmSync(dbPath + suffix, { force: true });
    renameSync(stagedDb, dbPath);
  }
  if (existsSync(stagedFiles)) {
    rmSync(join(userDataPath, 'attachments'), { recursive: true, force: true });
    renameSync(stagedFiles, join(userDataPath, 'attachments'));
  }
  rmSync(join(userDataPath, 'session.bin'), { force: true });
  rmSync(pending, { recursive: true, force: true });
  return backup;
}

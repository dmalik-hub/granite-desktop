// Backup and restore: backup files, automatic backups and restoring.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, mkdir, readFile, readdir, rm, writeFile, utimes } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { openDatabase } from '../src/main/db/index.js';
import { migrations } from '../src/main/db/migrations/index.js';
import { setupOwner, signIn } from '../src/main/services/auth.js';
import { createSpace } from '../src/main/services/workspace.js';
import { createSession } from '../src/main/services/sessions.js';
import * as work from '../src/main/services/work.js';
import {
  applyPendingRestore,
  backupFileName,
  cleanSettingsPatch,
  createBackup,
  isDue,
  listBackups,
  pruneAutoBackups,
  readBackupInfo,
  readSettings,
  stageRestore,
  writeSettings
} from '../src/main/backup.js';

const PW = 'correct horse';

async function seed() {
  const dir = await mkdtemp(join(tmpdir(), 'granite-backup-'));
  const userData = join(dir, 'data');
  const folder = join(dir, 'backups');
  await mkdir(userData, { recursive: true });
  const dbPath = join(userData, 'granite.db');
  const db = openDatabase(dbPath);
  const owner = (await setupOwner(db, { businessName: 'Acme', displayName: 'Daniel Malik', username: 'daniel', password: PW, confirmPassword: PW })).id;
  const space = createSpace(db, owner, { name: 'Marketing' });
  const project = work.createProject(db, owner, { spaceId: space.id, name: 'Launch' });
  work.createTask(db, owner, { projectId: project.id, title: 'Write the brief' });
  // An attachment file in a nested folder, like attachments.js writes.
  await mkdir(join(userData, 'attachments', 'task-1'), { recursive: true });
  await writeFile(join(userData, 'attachments', 'task-1', 'a.txt'), 'hello');
  return { dir, userData, folder, db, dbPath, owner, project };
}

test('a backup is one file with the database, the attachments and its details', async () => {
  const { dir, userData, folder, db, owner } = await seed();
  createSession(db, owner);
  const made = await createBackup({ db, userDataPath: userData, folder, kind: 'manual', appVersion: '0.5.8', userName: 'Daniel Malik' });
  assert.match(made.fileName, /^Granite backup \d{4}-\d{2}-\d{2} \d{6}\.granitebackup$/);

  const info = readBackupInfo(join(folder, made.fileName));
  assert.equal(info.kind, 'manual');
  assert.equal(info.appVersion, '0.5.8');
  assert.equal(info.createdBy, 'Daniel Malik');
  assert.equal(info.workspace, 'Acme');
  assert.equal(info.tasks, 1);
  assert.equal(info.files, 1);
  assert.equal(info.schemaVersion, Math.max(...migrations.map((m) => m.version)));

  // Two backups in the same second get different names.
  const again = await createBackup({ db, userDataPath: userData, folder, kind: 'manual' });
  assert.notEqual(again.fileName, made.fileName);

  const list = await listBackups(folder);
  assert.equal(list.length, 2);
  // No half-written files are left behind.
  assert.deepEqual((await readdir(folder)).filter((f) => f.endsWith('.partial')), []);
  db.close();
  await rm(dir, { recursive: true, force: true });
});

test('restoring brings back the data and attachments, and signs everyone out', async () => {
  const { dir, userData, folder, db, dbPath, owner, project } = await seed();
  const made = await createBackup({ db, userDataPath: userData, folder });

  // Work after the backup: a new task and a changed attachment.
  work.createTask(db, owner, { projectId: project.id, title: 'Added later' });
  await writeFile(join(userData, 'attachments', 'task-1', 'a.txt'), 'changed');
  await writeFile(join(userData, 'attachments', 'later.txt'), 'later');
  createSession(db, owner);
  await writeFile(join(userData, 'session.bin'), 'token');

  const info = await stageRestore({ source: join(folder, made.fileName), userDataPath: userData, migrations });
  assert.equal(info.tasks, 1);
  db.close();

  // At the next start, before the database opens.
  const restored = applyPendingRestore(userData);
  assert.equal(restored.tasks, 1);
  assert.equal(existsSync(join(userData, 'restore-pending')), false);
  assert.equal(existsSync(join(userData, 'session.bin')), false);
  assert.equal(await readFile(join(userData, 'attachments', 'task-1', 'a.txt'), 'utf8'), 'hello');
  assert.equal(existsSync(join(userData, 'attachments', 'later.txt')), false);

  const back = openDatabase(dbPath);
  const titles = back.prepare('SELECT title FROM tasks').all().map((t) => t.title);
  assert.deepEqual(titles, ['Write the brief']);
  assert.equal(back.prepare('SELECT COUNT(*) AS n FROM sessions').get().n, 0);
  assert.throws(() => back.prepare('SELECT * FROM granite_backup').all(), /no such table/);
  assert.ok(await signIn(back, 'daniel', PW));

  // Nothing staged: nothing happens.
  assert.equal(applyPendingRestore(userData), null);
  back.close();
  await rm(dir, { recursive: true, force: true });
});

test('wrong, damaged or newer files are refused, and a half-staged restore is dropped', async () => {
  const { dir, userData, folder, db } = await seed();
  await mkdir(folder, { recursive: true });

  const notBackup = join(folder, 'notes.granitebackup');
  await writeFile(notBackup, 'just some text');
  assert.throws(() => readBackupInfo(notBackup), /not a Granite backup/);

  // A plain database copy isn't a backup either.
  const plain = join(folder, 'plain.granitebackup');
  db.prepare('VACUUM INTO ?').run(plain);
  assert.throws(() => readBackupInfo(plain), /not a Granite backup/);
  assert.equal((await listBackups(folder)).length, 0);

  const made = await createBackup({ db, userDataPath: userData, folder });
  const older = migrations.filter((m) => m.version < 3);
  await assert.rejects(stageRestore({ source: join(folder, made.fileName), userDataPath: userData, migrations: older }), /newer Granite/);
  assert.equal(existsSync(join(userData, 'restore-pending')), false);

  // A cut-off staging (no ready.json) is thrown away and the data is untouched.
  await mkdir(join(userData, 'restore-pending'), { recursive: true });
  await writeFile(join(userData, 'restore-pending', 'granite.db'), 'partial');
  assert.equal(applyPendingRestore(userData), null);
  assert.equal(existsSync(join(userData, 'restore-pending')), false);
  db.close();
  await rm(dir, { recursive: true, force: true });
});

test('automatic backups: due times, settings and keeping only the newest', async () => {
  const { dir, userData, folder, db } = await seed();
  const now = Date.parse('2026-12-21T12:00:00Z');
  assert.equal(isDue({ auto: false }, now), false);
  assert.equal(isDue({ auto: true, lastAutoAt: null }, now), true);
  assert.equal(isDue({ auto: true, frequency: 'daily', lastAutoAt: '2026-12-20T13:00:00Z' }, now), false);
  assert.equal(isDue({ auto: true, frequency: 'daily', lastAutoAt: '2026-12-20T12:00:00Z' }, now), true);
  assert.equal(isDue({ auto: true, frequency: 'weekly', lastAutoAt: '2026-12-18T12:00:00Z' }, now), false);

  assert.deepEqual(cleanSettingsPatch({ auto: 0, frequency: 'weekly', keep: '5' }), { auto: false, frequency: 'weekly', keep: 5 });
  assert.throws(() => cleanSettingsPatch({ frequency: 'hourly' }), /every day or every week/);
  assert.throws(() => cleanSettingsPatch({ keep: 0 }), /between 1 and 100/);

  // Settings default to daily, 10 kept, in the default folder; saved ones win.
  assert.equal(readSettings(userData, folder).keep, 10);
  writeSettings(userData, { ...readSettings(userData, folder), keep: 2 });
  assert.equal(readSettings(userData, folder).keep, 2);
  assert.equal(readSettings(userData, folder).folder, folder);

  const autos = [];
  for (let i = 0; i < 4; i++) {
    const b = await createBackup({ db, userDataPath: userData, folder, kind: 'auto' });
    autos.push(b.fileName);
    // Make each one look a day older than the next.
    const path = join(folder, b.fileName);
    const day = new Date(now - (4 - i) * 86400000);
    await utimes(path, day, day);
  }
  const manual = await createBackup({ db, userDataPath: userData, folder, kind: 'manual' });
  const removed = await pruneAutoBackups(folder, 2);
  assert.equal(removed.length, 2);
  const left = (await listBackups(folder)).map((b) => b.fileName);
  assert.ok(left.includes(manual.fileName), 'backups made by hand are never deleted');
  assert.equal(left.filter((f) => f.startsWith('Granite auto backup')).length, 2);
  db.close();
  await rm(dir, { recursive: true, force: true });
});

test('backup file names use local time without characters Windows refuses', () => {
  const name = backupFileName('auto', new Date(2026, 0, 2, 3, 4, 5));
  assert.equal(name, 'Granite auto backup 2026-01-02 030405.granitebackup');
  assert.equal(backupFileName('before-restore', new Date(2026, 0, 2, 3, 4, 5)), 'Granite before restore 2026-01-02 030405.granitebackup');
});

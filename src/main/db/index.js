import Database from 'better-sqlite3';
import { migrate, currentVersion } from './migrate.js';

/**
 * Opens (or creates) the Granite database file and brings its schema up to
 * date. Pass ':memory:' for a throwaway database in tests.
 */
export function openDatabase(filePath) {
  const db = new Database(filePath);
  db.pragma('journal_mode = WAL');   // safer writes, readers never block
  db.pragma('foreign_keys = ON');    // enforce relationships
  db.pragma('busy_timeout = 5000');
  migrate(db);
  return db;
}

/** Small summary used by the welcome screen to prove the DB is wired up. */
export function getDatabaseInfo(db, filePath) {
  const count = (table) => db.prepare(`SELECT COUNT(*) AS n FROM ${table}`).get().n;
  return {
    path: filePath,
    sqliteVersion: db.prepare('SELECT sqlite_version() AS v').get().v,
    schemaVersion: currentVersion(db),
    counts: {
      roles: count('roles'),
      permissions: count('permissions'),
      users: count('users'),
      spaces: count('spaces'),
      folders: count('folders'),
      projects: count('projects'),
      tasks: count('tasks')
    }
  };
}

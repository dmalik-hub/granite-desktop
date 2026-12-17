import { migrations as defaultMigrations } from './migrations/index.js';

/**
 * Applies any migrations the database has not seen yet. Each migration runs
 * in its own transaction, so a failure leaves the database at the last good
 * version. Returns the list of versions that were applied.
 */
export function migrate(db, migrations = defaultMigrations) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      version    INTEGER PRIMARY KEY,
      name       TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    )
  `);

  const applied = new Set(
    db.prepare('SELECT version FROM schema_migrations').all().map((r) => r.version)
  );
  const pending = [...migrations]
    .sort((a, b) => a.version - b.version)
    .filter((m) => !applied.has(m.version));

  const record = db.prepare('INSERT INTO schema_migrations (version, name) VALUES (?, ?)');
  const done = [];
  for (const m of pending) {
    db.transaction(() => {
      if (m.sql) db.exec(m.sql);
      if (m.up) m.up(db);
      record.run(m.version, m.name);
    })();
    done.push(m.version);
  }
  return done;
}

export function currentVersion(db) {
  const row = db.prepare('SELECT MAX(version) AS v FROM schema_migrations').get();
  return row?.v ?? 0;
}

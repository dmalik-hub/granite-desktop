// Small wrapper over Node's built-in SQLite (node:sqlite).
// Using the built-in module means there is no native add-on to download or
// compile, so `npm install` works on a plain Windows PC (no Python or Visual
// Studio build tools). Electron 45 ships Node 24, which includes node:sqlite.
//
// The wrapper keeps the small API the app uses: prepare/exec/close plus
// pragma() and transaction() helpers. Rows come back as plain objects.
import { DatabaseSync } from 'node:sqlite';

const plain = (row) => (row ? { ...row } : row);

class Statement {
  constructor(stmt) {
    this.stmt = stmt;
    // Like better-sqlite3: extra keys in a named-parameter object are ignored.
    stmt.setAllowUnknownNamedParameters?.(true);
  }
  run(...params) {
    return this.stmt.run(...params);
  }
  get(...params) {
    return plain(this.stmt.get(...params));
  }
  all(...params) {
    return this.stmt.all(...params).map(plain);
  }
}

export default class Database {
  constructor(filePath) {
    this.db = new DatabaseSync(filePath);
    this.depth = 0;
  }

  prepare(sql) {
    return new Statement(this.db.prepare(sql));
  }

  exec(sql) {
    this.db.exec(sql);
    return this;
  }

  /** pragma('foreign_keys = ON'), or pragma('foreign_keys', { simple: true }) for one value. */
  pragma(source, { simple = false } = {}) {
    const rows = this.db.prepare(`PRAGMA ${source}`).all().map(plain);
    if (!simple) return rows;
    const first = rows[0];
    return first ? Object.values(first)[0] : undefined;
  }

  /**
   * Wraps fn so it runs inside a transaction: all of it is saved, or none of
   * it is if fn throws. Nested calls use savepoints.
   */
  transaction(fn) {
    return (...args) => {
      const savepoint = `sp_${this.depth}`;
      this.db.exec(this.depth === 0 ? 'BEGIN' : `SAVEPOINT ${savepoint}`);
      this.depth++;
      try {
        const result = fn(...args);
        this.depth--;
        this.db.exec(this.depth === 0 ? 'COMMIT' : `RELEASE ${savepoint}`);
        return result;
      } catch (err) {
        this.depth--;
        if (this.depth === 0) this.db.exec('ROLLBACK');
        else this.db.exec(`ROLLBACK TO ${savepoint}; RELEASE ${savepoint}`);
        throw err;
      }
    };
  }

  close() {
    if (this.db.isOpen) this.db.close();
  }
}

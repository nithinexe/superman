// SQLite connection + migration runner.

import Database from "better-sqlite3";
import { MIGRATIONS } from "./migrations.js";

export type DB = Database.Database;

/**
 * Open the database at `path` (":memory:" for tests), apply pragmas, and run
 * any pending migrations. Safe to call repeatedly.
 */
export function openDatabase(path: string): DB {
  const db = new Database(path);
  db.pragma("journal_mode = WAL");
  db.pragma("foreign_keys = ON");
  migrate(db);
  return db;
}

export function migrate(db: DB): void {
  db.exec(`
    CREATE TABLE IF NOT EXISTS migrations (
      version    INTEGER PRIMARY KEY,
      name       TEXT NOT NULL,
      applied_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now'))
    );
  `);

  const applied = new Set(
    db
      .prepare("SELECT version FROM migrations")
      .all()
      .map((r) => (r as { version: number }).version),
  );

  const record = db.prepare(
    "INSERT INTO migrations (version, name) VALUES (?, ?)",
  );

  for (const m of [...MIGRATIONS].sort((a, b) => a.version - b.version)) {
    if (applied.has(m.version)) continue;
    const run = db.transaction(() => {
      db.exec(m.sql);
      record.run(m.version, m.name);
    });
    run();
  }
}

// The event index: <home>/index.db, a SQLite file (built-in node:sqlite) for fast queries.
// It holds nothing the journal does not hold: it is built only from the journal (rebuild()),
// and can be deleted at any time. If its schema_version differs from this code's, its tables are
// dropped and created again, empty, ready for rebuild(). WAL mode; every statement binds its parameters.

import { readdirSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";

import type { Journal, JournalRecord } from "./journal.ts";
import { resolveInside } from "./paths.ts";

const SCHEMA_VERSION = "1";

/** Which events to return. since is inclusive, until is exclusive (ISO timestamps). */
export interface EventFilter {
  type?: string;
  since?: string;
  until?: string;
  limit?: number;
}

interface Row {
  id: string;
  ts: string;
  type: string;
  source: string | null;
  data: string;
}

export class EventIndex {
  readonly #db: DatabaseSync;

  private constructor(db: DatabaseSync) {
    this.#db = db;
  }

  /** Open the index under `home`, creating it if needed. */
  static open(home: string): EventIndex {
    const db = new DatabaseSync(resolveInside(home, "index.db"));
    try {
      db.exec("PRAGMA journal_mode = WAL");
      const index = new EventIndex(db);
      index.#prepare();
      return index;
    } catch (error) {
      db.close();
      throw error;
    }
  }

  /**
   * Open the index and rebuild it from the journal (task P4-052). A file that is not a usable SQLite
   * database (garbage after a crash, a disk error) is deleted with its WAL files and built again: the
   * index holds nothing the journal does not hold.
   */
  static openAndRebuild(home: string, journal: Journal): { index: EventIndex; recreated: boolean } {
    let recreated = false;
    let index: EventIndex | undefined;
    try {
      index = EventIndex.open(home);
      index.count();
    } catch {
      index?.close(); // Windows cannot delete an open file
      for (const name of readdirSync(home).filter((n) => /^index\.db(-wal|-shm|-journal)?$/.test(n))) rmSync(resolveInside(home, name), { force: true });
      index = EventIndex.open(home);
      recreated = true;
    }
    index.rebuild(journal);
    return { index, recreated };
  }

  /** Add one record; a record with the same id is left as it is. */
  add(record: JournalRecord, day: string, line: number): void {
    this.#db
      .prepare("INSERT OR IGNORE INTO events (id, ts, type, source, data, day, line) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .run(record.id, record.ts, record.type, record.source ?? null, JSON.stringify(record.data), day, line);
  }

  /** Replace all rows with every valid record of the journal, in one transaction. */
  rebuild(journal: Journal): { indexed: number; bad: number } {
    const { found, bad } = journal.scan();
    this.#db.exec("BEGIN");
    try {
      this.#db.exec("DELETE FROM events");
      for (const { record, day, line } of found) this.add(record, day, line);
      this.#db.exec("COMMIT");
    } catch (error) {
      this.#db.exec("ROLLBACK");
      throw error;
    }
    return { indexed: this.count(), bad: bad.length };
  }

  /** Matching records ordered by ts, then id. since is inclusive, until is exclusive. */
  query(filter: EventFilter = {}): JournalRecord[] {
    const where: string[] = [];
    const params: (string | number)[] = [];
    if (filter.type !== undefined) {
      where.push("type = ?");
      params.push(filter.type);
    }
    if (filter.since !== undefined) {
      where.push("ts >= ?");
      params.push(filter.since);
    }
    if (filter.until !== undefined) {
      where.push("ts < ?");
      params.push(filter.until);
    }
    let sql = "SELECT id, ts, type, source, data FROM events";
    if (where.length > 0) sql += ` WHERE ${where.join(" AND ")}`;
    sql += " ORDER BY ts, id";
    if (filter.limit !== undefined) {
      sql += " LIMIT ?";
      params.push(filter.limit);
    }
    const rows = this.#db.prepare(sql).all(...params) as unknown as Row[];
    return rows.map((row) => {
      const record: JournalRecord = { v: 1, id: row.id, ts: row.ts, type: row.type, data: JSON.parse(row.data) };
      if (row.source !== null) record.source = row.source;
      return record;
    });
  }

  /** How many events are indexed. */
  count(): number {
    const row = this.#db.prepare("SELECT COUNT(*) AS n FROM events").get() as unknown as { n: number };
    return Number(row.n);
  }

  /** Close the database. Needed before the file can be deleted on Windows. */
  close(): void {
    this.#db.close();
  }

  #prepare(): void {
    this.#db.exec("CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
    const row = this.#db.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get() as unknown as
      | { value: string }
      | undefined;
    if (row !== undefined && row.value !== SCHEMA_VERSION) {
      this.#db.exec("DROP TABLE IF EXISTS events; DELETE FROM meta");
    }
    this.#db.exec(`
      CREATE TABLE IF NOT EXISTS events (
        id TEXT PRIMARY KEY, ts TEXT NOT NULL, type TEXT NOT NULL, source TEXT,
        data TEXT NOT NULL, day TEXT NOT NULL, line INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS events_ts ON events (ts);
      CREATE INDEX IF NOT EXISTS events_type ON events (type);
    `);
    this.#db.prepare("INSERT OR REPLACE INTO meta (key, value) VALUES ('schema_version', ?)").run(SCHEMA_VERSION);
  }
}

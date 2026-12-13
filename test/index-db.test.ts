import assert from "node:assert/strict";
import { appendFileSync, existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import { after, describe, test } from "node:test";

import { EventIndex } from "../src/core/index-db.ts";
import { Journal } from "../src/core/journal.ts";

const dirs: string[] = [];
function tempHome(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "zenarch-index-"));
  dirs.push(dir);
  return dir;
}
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** A journal with five events over two UTC days. */
function filled() {
  const home = tempHome();
  const journal = new Journal(home);
  const at = (s: string) => ({ at: new Date(s), source: "test" });
  journal.append("plugin.enabled", { n: 1 }, at("2026-06-01T10:00:00Z"));
  journal.append("plugin.disabled", [1, 2], at("2026-06-01T11:00:00Z"));
  journal.append("plugin.enabled", null, at("2026-06-02T09:00:00Z"));
  journal.append("task.done", { ok: true }, { at: new Date("2026-06-02T10:00:00Z") });
  journal.append("plugin.enabled", "x", at("2026-06-02T12:00:00Z"));
  return { home, journal };
}

function withIndex<T>(home: string, fn: (index: EventIndex) => T): T {
  const index = EventIndex.open(home);
  try {
    return fn(index);
  } finally {
    index.close();
  }
}

describe("event index", () => {
  test("exit test: deleting index.db and rebuilding gives the same query result", () => {
    const { home, journal } = filled();
    const before = withIndex(home, (index) => {
      assert.deepEqual(index.rebuild(journal), { indexed: 5, bad: 0 });
      return index.query();
    });
    assert.deepEqual(before, journal.readAll().records);
    for (const suffix of ["", "-wal", "-shm"]) rmSync(path.join(home, `index.db${suffix}`), { force: true });
    assert.equal(existsSync(path.join(home, "index.db")), false);
    const rebuilt = withIndex(home, (index) => {
      assert.equal(index.count(), 0);
      index.rebuild(journal);
      return index.query();
    });
    assert.deepStrictEqual(rebuilt, before);
  });

  test("query filters: type, since, until, limit", () => {
    const { home, journal } = filled();
    withIndex(home, (index) => {
      index.rebuild(journal);
      assert.equal(index.query({ type: "plugin.enabled" }).length, 3);
      assert.equal(index.query({ type: "none.such" }).length, 0);
      assert.equal(index.query({ since: "2026-06-02T00:00:00.000Z" }).length, 3);
      assert.equal(index.query({ until: "2026-06-01T11:00:00.000Z" }).length, 1);
      assert.equal(index.query({ since: "2026-06-01T11:00:00.000Z", until: "2026-06-02T10:00:00.000Z" }).length, 2);
      assert.deepEqual(index.query({ type: "plugin.enabled", limit: 2 }).map((r) => r.data), [{ n: 1 }, null]);
      assert.equal(index.query({ limit: 0 }).length, 0);
    });
  });

  test("a hostile type value is only a value", () => {
    const { home, journal } = filled();
    withIndex(home, (index) => {
      index.rebuild(journal);
      assert.deepEqual(index.query({ type: "x' OR '1'='1" }), []);
      assert.equal(index.count(), 5);
    });
  });

  test("add() is idempotent", () => {
    const home = tempHome();
    const record = new Journal(home).append("a.b", { k: 1 });
    withIndex(home, (index) => {
      index.add(record, "2026-06-01", 1);
      index.add(record, "2026-06-01", 1);
      assert.equal(index.count(), 1);
      assert.deepEqual(index.query(), [record]);
    });
  });

  test("bad journal lines are counted, not indexed", () => {
    const { home, journal } = filled();
    appendFileSync(path.join(home, "events", "2026-06-02.jsonl"), "garbage\n");
    appendFileSync(path.join(home, "events", "2026-06-02.jsonl"), '{"v":1,"id":"half');
    withIndex(home, (index) => {
      assert.deepEqual(index.rebuild(journal), { indexed: 5, bad: 2 });
    });
  });

  test("rebuild replaces old rows and an empty journal gives 0", () => {
    const home = tempHome();
    const journal = new Journal(home);
    withIndex(home, (index) => {
      assert.deepEqual(index.rebuild(journal), { indexed: 0, bad: 0 });
      index.add(journal.append("a.b", 1), "2026-06-01", 1);
      assert.equal(index.count(), 1);
      assert.deepEqual(index.rebuild(new Journal(tempHome())), { indexed: 0, bad: 0 });
      assert.equal(index.count(), 0);
    });
  });

  test("a different schema_version recreates the index empty", () => {
    const { home, journal } = filled();
    withIndex(home, (index) => void index.rebuild(journal));
    const raw = new DatabaseSync(path.join(home, "index.db"));
    raw.exec("UPDATE meta SET value = '0' WHERE key = 'schema_version'");
    raw.close();
    withIndex(home, (index) => {
      assert.equal(index.count(), 0);
      assert.equal(index.rebuild(journal).indexed, 5);
    });
    const check = new DatabaseSync(path.join(home, "index.db"));
    const row = check.prepare("SELECT value FROM meta WHERE key = 'schema_version'").get() as { value: string };
    check.close();
    assert.equal(row.value, "1");
  });
});

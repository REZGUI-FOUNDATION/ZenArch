// "Use the key from FreeLLMAPI": read only, one row, fail closed (app-key.ts). A fixture db is built here, never the real one.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { hasKeyFile, KEY_SOURCES, KeyError, takeKey } from "../src/core/app-key.ts";

const dirs: string[] = [];
after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const KEY = ["freellmapi", "fixture", "KEY", "0123456789"].join("-");

/** A fixture db with the schema the source names; `sql` builds it. Returns the APPDATA of the fixture. */
function fixture(sql: (db: DatabaseSync) => void): { env: { APPDATA: string }; file: string } {
  const base = mkdtempSync(path.join(tmpdir(), "zen-key-"));
  dirs.push(base);
  const s = KEY_SOURCES[0]!;
  const file = path.join(base, ...s.file);
  mkdirSync(path.dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  sql(db);
  db.close();
  return { env: { APPDATA: base }, file };
}
const good = (db: DatabaseSync): void => {
  db.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run("unified_api_key", ` ${KEY}\n`);
  db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run("other", "something else");
};
const codeOf = (fn: () => unknown): string => {
  try {
    fn();
  } catch (e) {
    assert.ok(e instanceof KeyError, String(e));
    assert.ok(!e.message.includes(KEY) && !String(e.stack).includes(KEY), "an error never holds the key");
    return e.code;
  }
  return "none";
};

test("the key is read from the one row, trimmed, and the file is left byte for byte as it was", () => {
  const f = fixture(good);
  const before = readFileSync(f.file);
  assert.equal(hasKeyFile("freellmapi", f.env), true);
  assert.equal(takeKey("freellmapi", f.env), KEY);
  assert.ok(before.equals(readFileSync(f.file)));
});

test("a gateway with no entry here (OmniRoute) is never read", () => {
  const f = fixture(good);
  assert.equal(codeOf(() => takeKey("omniroute", f.env)), "no-source");
  assert.equal(hasKeyFile("omniroute", f.env), false);
});

test("a surprise in the file fails closed with a code", () => {
  assert.equal(codeOf(() => takeKey("freellmapi", { APPDATA: tmpdir() + "/nowhere-zen" })), "no-file");
  assert.equal(codeOf(() => takeKey("freellmapi", {})), "no-file");
  assert.equal(codeOf(() => takeKey("freellmapi", fixture((db) => db.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)")).env)), "no-key");
  assert.equal(codeOf(() => takeKey("freellmapi", fixture((db) => db.exec("CREATE TABLE other (a TEXT)")).env)), "schema", "no such table");
  assert.equal(codeOf(() => takeKey("freellmapi", fixture((db) => { db.exec("CREATE TABLE settings (key TEXT, value TEXT, extra TEXT)"); db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run("unified_api_key", KEY); }).env)), "schema", "another column");
  assert.equal(codeOf(() => takeKey("freellmapi", fixture((db) => { db.exec("CREATE TABLE settings (key TEXT, value TEXT)"); for (let i = 0; i < 2; i++) db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run("unified_api_key", KEY); }).env)), "schema", "two rows");
  for (const bad of ["has a space in it", "short", `${KEY}${"x".repeat(600)}`, "tab\tinside-the-key-value"]) {
    assert.equal(codeOf(() => takeKey("freellmapi", fixture((db) => { db.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT)"); db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run("unified_api_key", bad); }).env)), "bad-key", bad.slice(0, 12));
  }
  assert.equal(codeOf(() => takeKey("freellmapi", fixture((db) => { db.exec("CREATE TABLE settings (key TEXT PRIMARY KEY, value BLOB)"); db.prepare("INSERT INTO settings (key, value) VALUES (?, ?)").run("unified_api_key", new Uint8Array([1, 2, 3])); }).env)), "bad-key");
});

test("a file that is not a database is unreadable, and the error does not name it", () => {
  const f = fixture(good);
  writeFileSync(f.file, "this is not sqlite ".repeat(50));
  assert.equal(codeOf(() => takeKey("freellmapi", f.env)), "unreadable");
});

test("the table and row of the source are data with a source note", () => {
  const s = KEY_SOURCES[0]!;
  assert.deepEqual([s.table, s.keyColumn, s.valueColumn, s.row], ["settings", "key", "value", "unified_api_key"]);
  assert.ok(s.source.includes("[TO VERIFY for other versions]"));
});

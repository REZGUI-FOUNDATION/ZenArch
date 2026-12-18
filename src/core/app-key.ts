// "Use the key from FreeLLMAPI" (docs/local-model.md). FreeLLMAPI keeps its client key as plain text in its own SQLite
// file. With the person's click, the server opens that file READ ONLY (`node:sqlite`, `readOnly: true`), reads that one
// value and hands it to the normal connect, which tests it against the gateway and saves it the way a pasted key is
// saved. The value goes to no response, no log, no event and no audit line: an error carries a code and nothing else.
// Any surprise in the file (a missing table, other columns, no row, two rows, a value that is not a plain key) is a
// refusal. OmniRoute keeps its keys encrypted: it has NO entry here and ZenArch never reads or decrypts its file.
import { statSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import path from "node:path";
import type { Env } from "./gateway-install.ts";

export interface KeySource {
  kind: string;
  name: string;
  base: "APPDATA";
  /** The file, under the base folder. */
  file: readonly string[];
  table: string;
  /** The two columns the table must have, and nothing else. */
  keyColumn: string;
  valueColumn: string;
  /** The value of keyColumn whose row holds the client key. */
  row: string;
  source: string;
}

/** The one place that says where each key is kept. Fixed names only: nothing here comes from a request. */
export const KEY_SOURCES: readonly KeySource[] = [
  {
    kind: "freellmapi", name: "FreeLLMAPI", base: "APPDATA", file: ["FreeLLMAPI", "freeapi.db"], table: "settings", keyColumn: "key", valueColumn: "value", row: "unified_api_key",
    source: "the board's FreeLLMAPI desktop app, schema and row name read on 18/12/2026 (columns of the table only, never the value) [TO VERIFY for other versions]",
  },
];

export type KeyCode = "no-source" | "no-file" | "unreadable" | "schema" | "no-key" | "bad-key";

/** An error that carries a stable code and never the key. */
export class KeyError extends Error {
  readonly code: KeyCode;
  constructor(code: KeyCode) {
    super(`the key could not be taken (${code})`);
    this.name = "KeyError";
    this.code = code;
  }
}

const MAX_KEY = 512;
const PLAIN = /^[\x21-\x7e]{8,512}$/;

const sourceOf = (kind: string): KeySource | undefined => KEY_SOURCES.find((s) => s.kind === kind);

/** Whether this gateway has a key file ZenArch may read, found without opening it. */
export function hasKeyFile(kind: string, env: Env = process.env): boolean {
  const s = sourceOf(kind);
  const base = s === undefined ? undefined : env[s.base];
  if (s === undefined || base === undefined || !path.isAbsolute(base)) return false;
  try {
    return statSync(path.join(base, ...s.file)).isFile();
  } catch {
    // silent: no readable file means the button is not offered
    return false;
  }
}

const quote = (id: string): string => `"${id.replaceAll('"', '""')}"`;

/** The key, or a KeyError. The file is opened read only and closed at once. */
export function takeKey(kind: string, env: Env = process.env): string {
  const s = sourceOf(kind);
  if (s === undefined) throw new KeyError("no-source");
  const base = env[s.base];
  if (base === undefined || !path.isAbsolute(base)) throw new KeyError("no-file");
  const file = path.join(base, ...s.file);
  try {
    if (!statSync(file).isFile()) throw new KeyError("no-file");
  } catch (e) {
    throw e instanceof KeyError ? e : new KeyError("no-file");
  }
  let db: DatabaseSync | undefined;
  try {
    db = new DatabaseSync(file, { readOnly: true });
    const cols = (db.prepare(`PRAGMA table_info(${quote(s.table)})`).all() as { name?: unknown }[]).map((c) => c.name).sort();
    const want = [s.keyColumn, s.valueColumn].sort();
    if (cols.length !== want.length || cols.some((c, i) => c !== want[i])) throw new KeyError("schema");
    const rows = db.prepare(`SELECT ${quote(s.valueColumn)} AS v FROM ${quote(s.table)} WHERE ${quote(s.keyColumn)} = ?`).all(s.row) as { v?: unknown }[];
    if (rows.length === 0) throw new KeyError("no-key");
    if (rows.length !== 1) throw new KeyError("schema");
    const v = rows[0]?.v;
    if (typeof v !== "string") throw new KeyError("bad-key");
    const key = v.trim();
    if (key.length > MAX_KEY || !PLAIN.test(key)) throw new KeyError("bad-key");
    return key;
  } catch (e) {
    // The sqlite error text can name the file; a plain code is all that leaves this function.
    throw e instanceof KeyError ? e : new KeyError("unreadable");
  } finally {
    try {
      db?.close();
    } catch {
      // silent: a close that fails changes nothing for the caller, the file was opened read only
    }
  }
}

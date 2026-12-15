// A Second Brain note: Markdown with front matter (task P8-003, design docs/design/P8-001-second-brain.md).
// Our own small reader, no YAML dependency (rule 3): flat keys whose value is a string, a number or a list of
// strings. Anything else is refused with its line, never guessed. Pure: text in, note or problems out.

export const MAX_NOTE_BYTES = 256 * 1024;

export type Value = string | number | string[];
export interface Note { meta: Record<string, Value>; body: string }
export type Parsed = { ok: true; note: Note } | { ok: false; problems: string[] };

/** The front matter fields of a note ZenArch wrote. */
export interface ZenarchMeta { zenarch: 1; id: string; title: string; updated: string; author: string; sources: string[] }

const KEY = /^[A-Za-z][A-Za-z0-9_-]{0,63}$/;
const NUMBER = /^-?\d{1,15}(\.\d{1,6})?$/;
const ID = /^n-[0-9a-f]{8}$/;
const AUTHOR = /^(human|(agent|automation):[A-Za-z0-9._-]{1,100})$/;
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{3})?Z$/;

function scalar(raw: string): string | number | undefined {
  const text = raw.trim();
  if (text.startsWith('"')) {
    if (!/^"(?:[^"\\]|\\["\\])*"$/.test(text)) return undefined;
    return text.slice(1, -1).replace(/\\(["\\])/g, "$1");
  }
  if (/^['[{|>&*!%@`]/.test(text) || text.includes(": ") || text.includes(" #")) return undefined;
  return NUMBER.test(text) ? Number(text) : text;
}

/** Read a note. A file with no front matter is a note with empty `meta`. */
export function parseNote(text: string): Parsed {
  if (Buffer.byteLength(text, "utf8") > MAX_NOTE_BYTES) return { ok: false, problems: [`the note is larger than ${MAX_NOTE_BYTES} bytes`] };
  const lines = text.split("\n").map((l) => l.replace(/\r$/, ""));
  if (lines[0] !== "---") return { ok: true, note: { meta: {}, body: text } };
  const end = lines.indexOf("---", 1);
  if (end < 0) return { ok: false, problems: ["line 1: the front matter is not closed with ---"] };
  const meta: Record<string, Value> = {};
  const problems: string[] = [];
  let list: string[] | undefined;
  for (let i = 1; i < end; i++) {
    const line = lines[i] ?? "";
    const n = i + 1;
    if (line.trim() === "") continue;
    const item = /^\s+-\s+(.*)$/.exec(line);
    if (item) {
      const value = scalar(item[1] ?? "");
      if (list === undefined || typeof value !== "string") problems.push(`line ${n}: not a list item of strings`);
      else list.push(value);
      continue;
    }
    const pair = /^([^:\s]+):(?:\s+(.*))?$/.exec(line);
    const key = pair?.[1] ?? "";
    if (!pair || !KEY.test(key)) {
      problems.push(`line ${n}: not a "key: value" line`);
      list = undefined;
      continue;
    }
    if (Object.hasOwn(meta, key)) problems.push(`line ${n}: "${key}" is set twice`);
    if (pair[2] === undefined || pair[2].trim() === "") {
      list = [];
      meta[key] = list;
      continue;
    }
    list = undefined;
    const value = scalar(pair[2]);
    if (value === undefined) problems.push(`line ${n}: "${key}" is not a plain string or number`);
    else meta[key] = value;
  }
  const body = lines.slice(end + 1).join("\n");
  return problems.length > 0 ? { ok: false, problems } : { ok: true, note: { meta, body } };
}

function printScalar(value: string | number): string {
  if (typeof value === "number") return String(value);
  const plain = value !== "" && scalar(value) === value && value.trim() === value && !value.includes("\n");
  return plain ? value : `"${value.replace(/[\\"]/g, "\\$&")}"`;
}

/** Print a note; `parseNote(printNote(n))` gives `n` back. Keys keep their order. */
export function printNote(note: Note): string {
  const out = ["---"];
  for (const [key, value] of Object.entries(note.meta)) {
    if (!KEY.test(key)) throw new Error(`invalid key: ${JSON.stringify(key)}`);
    if (Array.isArray(value)) {
      out.push(`${key}:`);
      for (const item of value) {
        if (item.includes("\n")) throw new Error(`a list item of "${key}" spans lines`);
        out.push(`  - ${printScalar(item)}`);
      }
    } else {
      if (typeof value === "string" && value.includes("\n")) throw new Error(`"${key}" spans lines`);
      out.push(`${key}: ${printScalar(value)}`);
    }
  }
  out.push("---");
  return `${out.join("\n")}\n${note.body}`;
}

/** The ZenArch fields of a note, or the reasons they are missing or wrong. */
export function zenarchMeta(meta: Record<string, Value>): { ok: true; meta: ZenarchMeta } | { ok: false; problems: string[] } {
  const problems: string[] = [];
  const { zenarch, id, title, updated, author, sources } = meta;
  if (zenarch !== 1) problems.push("zenarch: must be 1");
  if (typeof id !== "string" || !ID.test(id)) problems.push("id: must look like n-1a2b3c4d");
  if (typeof title !== "string" || title.length === 0 || title.length > 200) problems.push("title: 1 to 200 characters");
  if (typeof updated !== "string" || !ISO.test(updated) || Number.isNaN(Date.parse(updated))) problems.push("updated: an ISO time in UTC");
  if (typeof author !== "string" || !AUTHOR.test(author)) problems.push("author: human, agent:<id> or automation:<id>");
  if (!Array.isArray(sources)) problems.push("sources: a list");
  if (problems.length > 0) return { ok: false, problems };
  return { ok: true, meta: { zenarch: 1, id, title, updated, author, sources } as ZenarchMeta };
}

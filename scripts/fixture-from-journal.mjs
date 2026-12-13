// Turns journal records into a redacted fixture: only an allow-list of fields survives, ids are
// replaced by counters, times are shifted to start at 2026-01-01 (gaps kept), and anything that could
// identify a person, a project or a path is dropped or replaced. Plain ESM, no dependencies.
// Usage: node scripts/fixture-from-journal.mjs <journal.jsonl> [--from ISO] [--to ISO] [--max N] > out.jsonl
// Several journal files can be given; they are read in the order given.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const BASE_TS = Date.parse("2026-01-01T00:00:00.000Z");
const TOOL = /^[A-Za-z][A-Za-z0-9_]*$/;
const MODEL = /^claude-[a-z0-9.-]+$/;
const WORD = /^[a-z_:-]{1,40}$/;
const AGENT = /^[A-Za-z0-9_:-]{1,40}$/;

function isObject(value) {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function modelOf(model) {
  const id = isObject(model) ? model.id : model;
  return typeof id === "string" && MODEL.test(id) ? id : undefined;
}

function toolOf(name) {
  if (typeof name !== "string") return undefined;
  if (name.startsWith("mcp__")) return "mcp";
  return TOOL.test(name) ? name : undefined;
}

/** Redact records (objects with v, id, ts, type, source, data). Returns new objects; input is not changed. */
export function redactRecords(records) {
  const sessions = new Map();
  const projects = new Map();
  const mapped = (map, key, prefix) => {
    if (!map.has(key)) map.set(key, `${prefix}${map.size + 1}`);
    return map.get(key);
  };
  const valid = records.filter((r) => isObject(r) && typeof r.ts === "string" && Number.isFinite(Date.parse(r.ts)));
  const first = valid.length > 0 ? Date.parse(valid[0].ts) : 0;
  return valid.map((r, i) => {
    const out = { v: 1, id: `e${i + 1}`, ts: new Date(BASE_TS + (Date.parse(r.ts) - first)).toISOString(), type: typeof r.type === "string" && /^[a-z][a-z0-9.-]*$/.test(r.type) ? r.type : "unknown" };
    if (typeof r.source === "string" && /^[a-z][a-z0-9-]{0,30}$/.test(r.source)) out.source = r.source;
    const d = isObject(r.data) ? r.data : {};
    const data = {};
    if (typeof d.hook_event_name === "string" && /^[A-Za-z]{1,40}$/.test(d.hook_event_name)) data.hook_event_name = d.hook_event_name;
    if (typeof d.session_id === "string" && d.session_id !== "") data.session_id = mapped(sessions, d.session_id, "s");
    const tool = toolOf(d.tool_name);
    if (tool !== undefined) data.tool_name = tool;
    for (const key of ["notification_type", "error", "reason", "source"]) {
      if (typeof d[key] === "string" && WORD.test(d[key])) data[key] = d[key];
    }
    if (typeof d.agent_type === "string" && AGENT.test(d.agent_type)) data.agent_type = d.agent_type;
    if (typeof d.cwd === "string" && d.cwd !== "") data.cwd = `/work/${mapped(projects, d.cwd, "p")}`;
    const model = modelOf(d.model);
    if (model !== undefined) data.model = model;
    out.data = data;
    return out;
  });
}

function parseArgs(argv) {
  const files = [];
  const opts = {};
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--from" || a === "--to" || a === "--max") opts[a.slice(2)] = argv[++i];
    else files.push(a);
  }
  return { files, opts };
}

function main() {
  const { files, opts } = parseArgs(process.argv.slice(2));
  if (files.length === 0) {
    process.stderr.write("usage: node scripts/fixture-from-journal.mjs <journal.jsonl> [--from ISO] [--to ISO] [--max N] > out.jsonl\n");
    process.exit(2);
  }
  const from = opts.from ? Date.parse(opts.from) : -Infinity;
  const to = opts.to ? Date.parse(opts.to) : Infinity;
  const max = opts.max ? Number(opts.max) : Infinity;
  const records = [];
  for (const file of files) {
    for (const line of readFileSync(file, "utf8").split("\n")) {
      if (line.trim() === "") continue;
      try {
        const rec = JSON.parse(line);
        const t = Date.parse(rec?.ts);
        if (t >= from && t <= to && records.length < max) records.push(rec);
      } catch {
        // a broken line is skipped
      }
    }
  }
  process.stdout.write(redactRecords(records).map((r) => JSON.stringify(r)).join("\n") + (records.length > 0 ? "\n" : ""));
}

// Run only as a script, not when a test imports the helpers.
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();

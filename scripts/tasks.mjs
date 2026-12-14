// The public task board (tasks/*.md): check it, pick the next task, count it.
// One Markdown table row per task: | ID | Task | Type | Status | Lane | Needs | Link |
// Usage:
//   node scripts/tasks.mjs check              validate every row (also run by npm test)
//   node scripts/tasks.mjs next [--lane any]  the next task to build: first ready row, phase order, needs done
//   node scripts/tasks.mjs stats              counts per phase and status
//   node scripts/tasks.mjs list <status>      rows with that status
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const STATUSES = ["done", "doing", "ready", "design", "blocked", "board"];
export const TYPES = ["feat", "bug", "docs", "test", "design", "chore", "research"];
export const LANES = ["any", "day", "board"];
const ROW = /^\|\s*(P\d+-\d{3})\s*\|/;

/** Parses the rows of one tasks file. Pure. */
export function parseTasks(text, file = "tasks.md") {
  const rows = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (!ROW.test(line)) return;
    const cells = line.split("|").slice(1, -1).map((c) => c.trim());
    const [id, title, type, status, lane, needs, link] = cells;
    rows.push({ id, title, type, status: (status ?? "").split(/\s+/).at(-1), lane, needs: needs && needs !== "-" ? needs.split(/[,\s]+/).filter(Boolean) : [], link: link ?? "", file, line: i + 1, cells: cells.length });
  });
  return rows;
}

/** Problems with the rows, as lines of text. Pure. */
export function checkTasks(rows) {
  const problems = [];
  const ids = new Map(rows.map((r) => [r.id, r]));
  const seen = new Set();
  for (const r of rows) {
    const at = `${r.file}:${r.line} ${r.id}`;
    if (r.cells !== 7) problems.push(`${at}: expected 7 cells, got ${r.cells}`);
    if (seen.has(r.id)) problems.push(`${at}: duplicate id`);
    seen.add(r.id);
    if (!r.title) problems.push(`${at}: empty task`);
    if (!TYPES.includes(r.type)) problems.push(`${at}: type "${r.type}" is not one of ${TYPES.join(", ")}`);
    if (!STATUSES.includes(r.status)) problems.push(`${at}: status "${r.status}" is not one of ${STATUSES.join(", ")}`);
    if (!LANES.includes(r.lane)) problems.push(`${at}: lane "${r.lane}" is not one of ${LANES.join(", ")}`);
    for (const n of r.needs) if (!ids.has(n)) problems.push(`${at}: needs unknown task ${n}`);
    if (r.status === "done" && r.needs.some((n) => ids.get(n)?.status !== "done")) problems.push(`${at}: done before its needs`);
  }
  return problems;
}

const phaseOf = (id) => Number(id.slice(1, id.indexOf("-")));

/** The next task to build: the first ready row (phase order, then file order) whose needs are done. Pure. */
export function nextTask(rows, lane = "any") {
  const done = new Set(rows.filter((r) => r.status === "done").map((r) => r.id));
  const ordered = rows.map((r, i) => ({ r, i })).sort((a, b) => phaseOf(a.r.id) - phaseOf(b.r.id) || a.i - b.i);
  return ordered.map((x) => x.r).find((r) => r.status === "ready" && (lane === "day" ? r.lane !== "board" : r.lane === lane) && r.needs.every((n) => done.has(n)));
}

/** Counts per phase and status. Pure. */
export function stats(rows) {
  const out = {};
  for (const r of rows) {
    const p = `P${phaseOf(r.id)}`;
    out[p] ??= Object.fromEntries(STATUSES.map((s) => [s, 0]));
    if (STATUSES.includes(r.status)) out[p][r.status]++;
  }
  return out;
}

export function loadTasks(dir) {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md") && f !== "README.md")
    .sort()
    .flatMap((f) => parseTasks(readFileSync(path.join(dir, f), "utf8"), `tasks/${f}`));
}

function cli(argv) {
  const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "tasks");
  const rows = loadTasks(dir);
  const [cmd = "check", ...rest] = argv;
  if (cmd === "check") {
    const problems = checkTasks(rows);
    for (const p of problems) console.error(p);
    if (problems.length === 0) console.log(`ok: ${rows.length} tasks`);
    return problems.length === 0 ? 0 : 1;
  }
  if (cmd === "next") {
    const lane = rest[0] === "--lane" ? (rest[1] ?? "any") : "any";
    const t = nextTask(rows, lane);
    console.log(t ? `${t.id} ${t.title} (${t.type}; ${t.file}:${t.line}${t.link ? `; ${t.link}` : ""})` : "No ready task: the board has nothing pickable now.");
    return 0;
  }
  if (cmd === "stats") {
    for (const [p, c] of Object.entries(stats(rows)).sort((a, b) => Number(a[0].slice(1)) - Number(b[0].slice(1)))) console.log(`${p}: ${STATUSES.map((s) => `${s} ${c[s]}`).join(", ")}`);
    return 0;
  }
  if (cmd === "list" && STATUSES.includes(rest[0])) {
    for (const r of rows.filter((x) => x.status === rest[0])) console.log(`${r.id} ${r.title}`);
    return 0;
  }
  console.error("Usage: node scripts/tasks.mjs check | next [--lane any|day|board] | stats | list <status>");
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = cli(process.argv.slice(2));

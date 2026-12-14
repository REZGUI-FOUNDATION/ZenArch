// The public task board (tasks/*.md): check it, pick the next task, count it.
// One Markdown table row per task: | ID | Task | Type | Status | Lane | Needs | Link |
// Usage:
//   node scripts/tasks.mjs check              validate every row (also run by npm test)
//   node scripts/tasks.mjs next [--lane any]  the next task to build: first ready row, phase order, needs done
//   node scripts/tasks.mjs stats              counts per phase and status
//   node scripts/tasks.mjs list <status>      rows with that status
//   node scripts/tasks.mjs milestones         progress of each milestone in docs/roadmap/*.md
// A milestone row: | ID | Milestone | What you get | Done when | Status | Tasks |
// Its status is derived from its tasks; check fails when the written status differs.
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const STATUSES = ["done", "doing", "ready", "design", "blocked", "board"];
export const TYPES = ["feat", "bug", "docs", "test", "design", "chore", "research"];
export const LANES = ["any", "day", "board"];
export const MILESTONE_STATUSES = [...STATUSES, "later"];
const ROW = /^\|\s*(P\d+-\d{3})\s*\|/;
const MROW = /^\|\s*(M\d+-[\w.]+)\s*\|/;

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

/** Parses the milestone rows of one roadmap file. Pure. */
export function parseMilestones(text, file = "roadmap.md") {
  const out = [];
  text.split(/\r?\n/).forEach((line, i) => {
    if (!MROW.test(line)) return;
    const cells = line.split("|").slice(1, -1).map((c) => c.trim());
    out.push({ id: cells[0], title: cells[1], status: (cells[4] ?? "").split(/\s+/).at(-1), tasks: cells[5] ?? "", file, line: i + 1, cells: cells.length });
  });
  return out;
}

const num = (id) => Number(id.slice(id.indexOf("-") + 1));

/** The task rows a Tasks cell names: "-", "P2-001", "P2-001 to P2-012", comma separated. Pure. */
export function tasksOf(cell, rows) {
  const ids = new Set(rows.map((r) => r.id));
  const found = [], missing = [];
  for (const part of cell.split(",").map((x) => x.trim()).filter((x) => x && x !== "-")) {
    const m = part.match(/^(P\d+-\d{3})(?: to (P\d+-\d{3}))?$/);
    if (!m) { missing.push(part); continue; }
    const [, a, b = a] = m;
    const hit = rows.filter((r) => phaseOf(r.id) === phaseOf(a) && num(r.id) >= num(a) && num(r.id) <= num(b));
    if (!ids.has(a) || !ids.has(b) || phaseOf(a) !== phaseOf(b)) missing.push(part);
    found.push(...hit);
  }
  return { found, missing };
}

/** A milestone's status from its tasks. Pure. */
export function deriveStatus(list) {
  if (list.length === 0) return undefined;
  const has = (s) => list.some((r) => r.status === s);
  if (list.every((r) => r.status === "done")) return "done";
  if (has("done") || has("doing")) return "doing";
  for (const s of ["ready", "board", "blocked"]) if (has(s)) return s;
  return "design";
}

/** Problems with the milestones, as lines of text. Pure. */
export function checkMilestones(ms, rows) {
  const problems = [];
  const seen = new Set();
  for (const m of ms) {
    const at = `${m.file}:${m.line} ${m.id}`;
    if (m.cells !== 6) problems.push(`${at}: expected 6 cells, got ${m.cells}`);
    if (seen.has(m.id)) problems.push(`${at}: duplicate id`);
    seen.add(m.id);
    if (!MILESTONE_STATUSES.includes(m.status)) problems.push(`${at}: status "${m.status}" is not one of ${MILESTONE_STATUSES.join(", ")}`);
    const { found, missing } = tasksOf(m.tasks, rows);
    for (const x of missing) problems.push(`${at}: unknown tasks "${x}"`);
    const want = deriveStatus(found);
    if (want && want !== m.status) problems.push(`${at}: status is "${m.status}" but its tasks say "${want}"`);
  }
  return problems;
}

export function loadMilestones(dir) {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md") && f !== "README.md")
    .sort()
    .flatMap((f) => parseMilestones(readFileSync(path.join(dir, f), "utf8"), `docs/roadmap/${f}`));
}

export function loadTasks(dir) {
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md") && f !== "README.md")
    .sort()
    .flatMap((f) => parseTasks(readFileSync(path.join(dir, f), "utf8"), `tasks/${f}`));
}

function cli(argv) {
  const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
  const rows = loadTasks(path.join(root, "tasks"));
  const ms = loadMilestones(path.join(root, "docs", "roadmap"));
  const [cmd = "check", ...rest] = argv;
  if (cmd === "check") {
    const problems = [...checkTasks(rows), ...checkMilestones(ms, rows)];
    for (const p of problems) console.error(p);
    if (problems.length === 0) console.log(`ok: ${rows.length} tasks, ${ms.length} milestones`);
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
  if (cmd === "milestones") {
    for (const m of [...ms].sort((a, b) => phaseOf(a.id) - phaseOf(b.id))) {
      const { found } = tasksOf(m.tasks, rows);
      const done = found.filter((r) => r.status === "done").length;
      console.log(`${m.id} ${deriveStatus(found) ?? m.status}${found.length ? ` ${done}/${found.length}` : ""} ${m.title}`);
    }
    return 0;
  }
  console.error("Usage: node scripts/tasks.mjs check | next [--lane any|day|board] | stats | list <status> | milestones");
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = cli(process.argv.slice(2));

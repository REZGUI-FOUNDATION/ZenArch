// Parse a mission kanban (missions/<m>/kanban.md of an agents repo) into tasks (P5-053).
// Pure: no I/O, no clock. A broken line gives a note, never an exception.

export type KanbanColumn = "claim" | "progress" | "done";

export interface KanbanTask {
  id: string;
  title: string;
  column: KanbanColumn;
  from?: string;
  to?: string;
  authority?: string;
  base?: string;
  scope?: string;
  owner?: string;
  result?: string;
  review?: { agent?: string; cycle?: number; of?: number };
  updated?: string;
  line: number;
}

export interface Kanban {
  path: string;
  mission?: string;
  tasks: KanbanTask[];
  notes: string[];
}

export const MAX_KANBAN_BYTES = 256 * 1024;
export const MAX_KANBAN_TASKS = 300;

const COLUMNS: Record<string, KanbanColumn> = {
  "to claim": "claim",
  "in progress": "progress",
  done: "done",
};
const KEYS: Record<string, keyof KanbanTask> = {
  from: "from", to: "to", authority: "authority", base: "base",
  scope: "scope", owner: "owner", result: "result",
};

function clean(v: string): string | undefined {
  const t = v.trim();
  return t === "" || /^<[^>]*>$/.test(t) ? undefined : t;
}

function parseReview(v: string): KanbanTask["review"] {
  const [head = "", ...rest] = v.split(",");
  const agent = clean(head);
  const m = /cycle\s+(\d+)\s*\/\s*(\d+)/i.exec(rest.join(","));
  if (!agent && !m) return undefined;
  const r: NonNullable<KanbanTask["review"]> = {};
  if (agent) r.agent = agent;
  if (m) { r.cycle = Number(m[1]); r.of = Number(m[2]); }
  return r;
}

function setField(t: KanbanTask, key: string, raw: string, notes: string[]): void {
  const k = key.trim().toLowerCase();
  const value = clean(raw);
  if (k === "review") { const r = value === undefined ? undefined : parseReview(value); if (r) t.review = r; return; }
  if (k === "updated") {
    if (value === undefined) return;
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) t.updated = value;
    else notes.push(`line ${t.line}: ${t.id} has a bad date "${value.slice(0, 20)}"`);
    return;
  }
  const field = KEYS[k];
  if (field && value !== undefined) (t as unknown as Record<string, unknown>)[field] = value;
}

export function parseKanban(md: string, path: string): Kanban {
  const out: Kanban = { path, tasks: [], notes: [] };
  const folder = /(?:^|\/)missions\/([^/]+)\/kanban\.md$/.exec(path.replace(/\\/g, "/"));
  const fallback = folder?.[1];
  if (Buffer.byteLength(md, "utf8") > MAX_KANBAN_BYTES) {
    out.notes.push("file is over 256 KB: ignored");
    if (fallback) out.mission = fallback;
    return out;
  }
  let column: KanbanColumn | null = null;
  let task: KanbanTask | null = null;
  let heading: string | undefined;
  const lines = md.split(/\r?\n/);
  for (let i = 0; i < lines.length; i++) {
    const text = lines[i] ?? "";
    const h1 = /^#\s+Kanban\s+[—–-]\s+(.+?)\s*$/.exec(text);
    if (h1) { heading = clean(h1[1] ?? ""); continue; }
    const h2 = /^##\s+(.+?)\s*$/.exec(text);
    if (h2) {
      task = null;
      column = COLUMNS[(h2[1] ?? "").toLowerCase()] ?? null;
      if (!column) out.notes.push(`line ${i + 1}: section "${(h2[1] ?? "").slice(0, 40)}" ignored`);
      continue;
    }
    const h3 = /^###\s+(.*?)\s*$/.exec(text);
    if (h3) {
      task = null;
      if (!column) continue;
      const m = /^([A-Z]+-\d+)\s*(.*)$/.exec(h3[1] ?? "");
      if (!m) { out.notes.push(`line ${i + 1}: task heading without an ID skipped`); continue; }
      if (out.tasks.length >= MAX_KANBAN_TASKS) {
        if (!out.notes.some((n) => n.startsWith("more than"))) out.notes.push(`more than ${MAX_KANBAN_TASKS} tasks: the rest is ignored`);
        continue;
      }
      task = { id: m[1] ?? "", title: (m[2] ?? "").trim(), column, line: i + 1 };
      out.tasks.push(task);
      continue;
    }
    const f = /^\s*-\s+(.*)$/.exec(text);
    if (f && task) {
      for (const part of (f[1] ?? "").split(/\s{2,}(?=[A-Za-z][A-Za-z ]*:)/)) {
        const c = part.indexOf(":");
        if (c > 0) setField(task, part.slice(0, c), part.slice(c + 1), out.notes);
      }
    }
  }
  const mission = heading ?? fallback;
  if (mission) out.mission = mission;
  return out;
}

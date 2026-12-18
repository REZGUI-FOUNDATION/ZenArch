// The shared agents repo, registry side (P5-052, design docs/design/P5-051-agents-repo.md): turns
// REGISTRY.md and agents/<name>.md into agent cards. Pure: no file, no network, no clock. A line that
// does not parse is skipped or noted; it never throws and never stops the rest.
/** Caps against a hostile file: bigger texts are ignored, at most MAX_ROWS rows or cards. */
export const MAX_TEXT = 256 * 1024;
export const MAX_ROWS = 200;
export interface RegistryRow {
  agent: string; scope?: string | undefined; role?: string | undefined; status?: string | undefined; reaches?: string | undefined;
  reportsTo?: string | undefined; card?: string;
}
export type AgentCost = "free" | "subscription" | "metered" | "unknown";
export type AccessStatus = "verified" | "unverified" | "unknown";
export interface AccessRow { resource: string; read?: string | undefined; write?: string | undefined; status: AccessStatus; testedOn?: string }
export interface AgentCard {
  path: string; name?: string | undefined; displayName?: string | undefined; platform?: string | undefined; role?: string | undefined;
  registered?: string | undefined; lastSeen?: string | undefined; projects?: string[]; access: AccessRow[]; notes: string[];
  /** P5-063 fields. `cost` is `unknown` when the card says something else; the raw text stays in `costRaw`. */
  account?: string | undefined; model?: string | undefined; scope?: string | undefined; reportsTo?: string | undefined;
  cost?: AgentCost; costRaw?: string | undefined; listens?: boolean | undefined;
  interval?: string | undefined; intervalMinutes?: number | undefined; standingPermissions?: string[];
}
/** One agent: the registry row and/or the card. `fromRegistry` / `fromCard` say which side exists. */
export interface AgentEntry { key: string; fromRegistry?: RegistryRow; fromCard?: AgentCard }
function validDate(s: string): boolean {
  const d = new Date(`${s}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(+d) && d.toISOString().startsWith(s);
}
export const cell = (s: string | undefined): string | undefined => (s && s.trim() !== "" ? s.trim() : undefined);
function cells(line: string): string[] | undefined {
  const t = line.trim();
  return !t.startsWith("|") ? undefined : t.replace(/^\|/, "").replace(/\|$/, "").split("|").map((c) => c.trim());
}
const isSeparator = (c: string[]): boolean => c.length > 0 && c.every((x) => /^:?-{2,}:?$/.test(x));
/** First table whose header has `first`; rows with another cell count are skipped. */
export function table(lines: string[], first: string): { head: string[]; rows: string[][] } | undefined {
  for (let i = 0; i < lines.length; i++) {
    const head = cells(lines[i]!)?.map((h) => h.toLowerCase());
    if (!head || !head.includes(first)) continue;
    const rows: string[][] = [];
    for (let j = i + 1; j < lines.length && rows.length < MAX_ROWS; j++) {
      const c = cells(lines[j]!);
      if (!c) break;
      if (c.length === head.length && !isSeparator(c)) rows.push(c);
    }
    return { head, rows };
  }
  return undefined;
}
/** `[card](agents/x.md)` gives `agents/x.md`; a bare `agents/x.md` also works. */
function linkPath(s: string | undefined): string | undefined {
  const p = /\]\(([^)\s]+)\)/.exec(s ?? "")?.[1] ?? s?.trim() ?? "";
  return /\.md$/i.test(p) ? p : undefined;
}
export function parseRegistry(md: string): RegistryRow[] {
  const t = table(md.length > MAX_TEXT ? [] : md.split(/\r?\n/), "agent");
  if (!t) return [];
  const at = (name: string) => t.head.indexOf(name);
  const out: RegistryRow[] = [];
  for (const r of t.rows) {
    const agent = cell(r[at("agent")]);
    if (!agent) continue;
    const get = (n: string) => (at(n) < 0 ? undefined : cell(r[at(n)]));
    const row: RegistryRow = { agent, role: get("role"), status: get("status"), reaches: get("reaches") };
    const scope = get("scope"), reportsTo = get("reports to");
    if (scope) row.scope = scope;
    if (reportsTo) row.reportsTo = reportsTo;
    const card = linkPath(get("card"));
    if (card) row.card = card;
    out.push(row);
  }
  return out;
}
/** `key: value` lines and `[a, b]` lists; no closing `---` gives no fields and a note. */
function frontmatter(lines: string[], notes: string[]): { fields: Map<string, string | string[]>; rest: string[] } {
  const fields = new Map<string, string | string[]>();
  if (lines[0]?.trim() !== "---") return { fields, rest: lines };
  const end = lines.findIndex((l, i) => i > 0 && l.trim() === "---");
  if (end < 0) { notes.push("frontmatter not closed"); return { fields, rest: lines.slice(1) }; }
  let open: string | undefined;
  for (const l of lines.slice(1, end)) {
    const item = /^\s+-\s+(.*)$/.exec(l);
    if (item && open !== undefined) { (fields.get(open) as string[]).push(item[1]!.trim().replace(/^(["'])(.*)\1$/, "$2")); continue; }
    open = undefined;
    const m = /^([A-Za-z_][\w-]*)\s*:\s*(.*)$/.exec(l);
    if (!m) { if (l.trim() !== "" && !l.trim().startsWith("#")) notes.push(`frontmatter line skipped: ${l.trim().slice(0, 40)}`); continue; }
    const v = m[2]!.trim();
    if (v === "") { open = m[1]!.toLowerCase(); fields.set(open, []); continue; }
    const list = /^\[(.*)\]$/.exec(v);
    const unq = (s: string) => s.trim().replace(/^(["'])(.*)\1$/, "$2");
    fields.set(m[1]!.toLowerCase(), list ? list[1]!.split(",").map(unq).filter((x) => x !== "") : unq(v));
  }
  return { fields, rest: lines.slice(end + 1) };
}
export function parseAgentCard(md: string, path: string): AgentCard {
  const card: AgentCard = { path, access: [], notes: [] };
  if (md.length > MAX_TEXT) { card.notes.push("file too large, ignored"); return card; }
  const { fields, rest } = frontmatter(md.split(/\r?\n/), card.notes);
  const str = (k: string) => { const v = fields.get(k); return typeof v === "string" && v !== "" ? v : undefined; };
  const date = (k: string) => {
    const v = str(k);
    if (v === undefined) return undefined;
    if (validDate(v)) return v;
    card.notes.push(`${k} is not a date YYYY-MM-DD`);
    return undefined;
  };
  Object.assign(card, { name: str("name"), displayName: str("display_name"), platform: str("platform"), role: str("role"), account: str("account"), model: str("model"), scope: str("scope"), reportsTo: str("reports_to"), registered: date("registered"), lastSeen: date("last_seen") });
  const costRaw = str("cost");
  if (costRaw !== undefined) {
    const k = costRaw.toLowerCase();
    card.cost = k === "free" || k === "subscription" || k === "metered" ? k : "unknown";
    if (card.cost === "unknown") card.costRaw = costRaw;
  }
  const li = str("listens")?.toLowerCase();
  if (li === "yes" || li === "no") card.listens = li === "yes";
  const iv = str("interval");
  if (iv !== undefined) {
    card.interval = iv;
    // The cards write "every 60 min", "1h", "every 60 minutes, 08:00-22:00 ..." or "daily at 09:00 ...": the start counts.
    const m = /^(?:every\s+)?(\d+)\s*(m|mins?|minutes?|h|hrs?|hours?)\b/i.exec(iv);
    if (m && +m[1]! > 0) card.intervalMinutes = +m[1]! * (m[2]!.toLowerCase().startsWith("h") ? 60 : 1);
    else if (/^(daily|every day|once a day)\b/i.test(iv)) card.intervalMinutes = 24 * 60;
    else if (/^hourly\b/i.test(iv)) card.intervalMinutes = 60;
  }
  const sp = fields.get("standing_permissions");
  if (Array.isArray(sp)) card.standingPermissions = sp;
  const p = fields.get("projects");
  if (Array.isArray(p)) card.projects = p;
  const from = rest.findIndex((l) => /^##\s+access\s*$/i.test(l.trim()));
  if (from >= 0) {
    const next = rest.findIndex((l, i) => i > from && /^##\s/.test(l));
    const t = table(rest.slice(from + 1, next < 0 ? undefined : next), "resource");
    for (const r of t?.rows ?? []) {
      const get = (n: string) => (t!.head.indexOf(n) < 0 ? undefined : cell(r[t!.head.indexOf(n)]));
      const resource = get("resource");
      if (!resource) continue;
      const s = get("status")?.toLowerCase();
      const row: AccessRow = { resource, read: get("read"), write: get("write"), status: s === "verified" || s === "unverified" ? s : "unknown" };
      const on = get("tested on");
      if (on && validDate(on)) row.testedOn = on;
      else if (on) card.notes.push(`tested on of ${resource} is not a date YYYY-MM-DD`);
      card.access.push(row);
    }
  }
  return card;
}
const base = (p: string): string => (p.split("/").pop() ?? p).toLowerCase();
/**
 * One entry per registry row, joined to its card by the Card link, else by file name (`claude-code.md`),
 * then the cards that have no row. `_TEMPLATE.md` is skipped. `registryMd` may be missing.
 */
export function agentCards(registryMd: string | undefined, cards: { path: string; text: string }[]): AgentEntry[] {
  const parsed = cards.filter((c) => base(c.path) !== "_template.md").slice(0, MAX_ROWS).map((c) => parseAgentCard(c.text, c.path));
  const used = new Set<AgentCard>(), out: AgentEntry[] = [];
  for (const row of parseRegistry(registryMd ?? "")) {
    const want = row.card ? base(row.card) : `${row.agent.toLowerCase().replace(/\s+/g, "-")}.md`;
    const card = parsed.find((c) => !used.has(c) && base(c.path) === want);
    if (card) used.add(card);
    out.push({ key: row.agent, fromRegistry: row, ...(card ? { fromCard: card } : {}) });
  }
  for (const c of parsed) if (!used.has(c)) out.push({ key: c.displayName ?? c.name ?? base(c.path), fromCard: c });
  return out;
}

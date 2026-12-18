// The shared agents repos as the cockpit gets them from GET /api/agents-repo (P5-054). The shapes mirror
// src/adapters/agents-repo/read.ts; the UI never imports server files. Pure, but for `readRepos` and `refreshRepos`.
import { localeOf } from "./i18n.ts";
import type { Lang } from "./i18n.ts";
import { readOffered } from "./offered.ts";

export type RepoState = "ok" | "lost" | "no-gh" | "not-signed-in";
export interface Access { resource: string; status: "verified" | "unverified" | "unknown"; testedOn?: string }
export interface Agent {
  key: string; name: string; platform?: string; role?: string; registered: boolean; lastSeen?: string; access: Access[]; card?: string;
  health: Health; scope?: string; reportsTo?: string; cost?: string; listens?: boolean; interval?: string;
}
export type Health = "ok" | "stalled" | "manual" | "unknown";
const HEALTH: readonly string[] = ["ok", "stalled", "manual", "unknown"];
/** A row of DOMAINS.md (P5-064): who owns a domain and who may work in it. */
export interface Domain { domain: string; scope?: string; owner?: string; executors: string[] | "all"; reportsTo?: string }
/** An open Issue of the Ready and Proposals lists: labels and assignees too, never the body (P5-066). */
export interface ListedIssue extends BoardIssue { labels: string[]; assignees: string[] }
export type Column = "claim" | "progress" | "done";
export interface MissionTask { id: string; title: string; column: Column; owner?: string; review?: { cycle: number; of: number }; updated?: string; line: number }
/** One mission kanban: `path` is the file in the repo, `name` the mission folder. */
export interface Mission { path: string; name: string; tasks: MissionTask[] }

/** An open Issue with the label needs-board; `url` is kept only when it is an Issue of the same repo. */
export interface BoardIssue { number: number; title: string; url: string; createdAt: string; author: string }
export interface RepoView {
  repo: string; state: RepoState; readAt?: string; agents: Agent[]; needsBoard: BoardIssue[]; missions: Mission[]; domains: Domain[]; ready: ListedIssue[]; proposals: ListedIssue[];
}

const REPO = /^[A-Za-z0-9-]+\/[A-Za-z0-9._-]+$/;
const STATES: readonly string[] = ["ok", "lost", "no-gh", "not-signed-in"];
const obj = (v: unknown): Record<string, unknown> => (typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {});
const text = (v: unknown): string | undefined => (typeof v === "string" && v !== "" ? v : undefined);
const some = <K extends string, V>(k: K, v: V | undefined): { [P in K]?: V } => (v === undefined ? {} : ({ [k]: v } as { [P in K]?: V }));

function toAgent(v: unknown): Agent | undefined {
  const e = obj(v), card = obj(e["fromCard"]), row = obj(e["fromRegistry"]), key = text(e["key"]);
  const name = text(card["displayName"]) ?? text(card["name"]) ?? text(row["agent"]) ?? key;
  if (key === undefined || name === undefined) return undefined;
  // Registered: the registry row says so, or (with no row status) the card carries a registered date.
  const status = text(row["status"]);
  const registered = status !== undefined ? /^registered/i.test(status) : text(card["registered"]) !== undefined;
  const access = (Array.isArray(card["access"]) ? card["access"] : []).map(obj).flatMap((a): Access[] => {
    const resource = text(a["resource"]);
    return resource === undefined ? [] : [{ resource, status: a["status"] === "verified" || a["status"] === "unverified" ? a["status"] : "unknown", ...some("testedOn", text(a["testedOn"])) }];
  });
  const health = text(e["health"]);
  const listens = card["listens"];
  return { key, name, registered, access, health: health !== undefined && HEALTH.includes(health) ? (health as Health) : "unknown", ...some("scope", text(card["scope"]) ?? text(row["scope"])), ...some("reportsTo", text(card["reportsTo"]) ?? text(row["reportsTo"])), ...some("cost", text(card["cost"])), ...(typeof listens === "boolean" ? { listens } : {}), ...some("interval", text(card["interval"])), ...some("platform", text(card["platform"])), ...some("role", text(card["role"]) ?? text(row["role"])), ...some("lastSeen", text(card["lastSeen"])), ...some("card", text(card["path"]) ?? text(row["card"])) };
}

function toIssues(repo: string, v: unknown): BoardIssue[] {
  return (Array.isArray(v) ? v : []).map(obj).flatMap((i): BoardIssue[] => {
    const title = text(i["title"]), url = text(i["url"]), createdAt = text(i["createdAt"]), author = text(i["author"]);
    const n = i["number"];
    if (title === undefined || url === undefined || createdAt === undefined || author === undefined || typeof n !== "number" || !Number.isInteger(n)) return [];
    // GitHub writes the repo in its own letter case, which may differ from the name saved in Settings.
    return url.toLowerCase().startsWith(`https://github.com/${repo}/issues/`.toLowerCase()) ? [{ number: n, title, url, createdAt, author }] : [];
  });
}

const list = (v: unknown): string[] => (Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string" && x !== "");

function toListed(repo: string, v: unknown): ListedIssue[] {
  const rows = (Array.isArray(v) ? v : []).map(obj);
  return toIssues(repo, rows).flatMap((i) => { const r = rows.find((x) => x["number"] === i.number); return [{ ...i, labels: list(r?.["labels"]), assignees: list(r?.["assignees"]) }]; });
}

function toDomains(v: unknown): Domain[] {
  return (Array.isArray(v) ? v : []).map(obj).flatMap((d): Domain[] => {
    const domain = text(d["domain"]), ex = d["executors"];
    return domain === undefined ? [] : [{ domain, executors: ex === "all" ? "all" : list(ex), ...some("scope", text(d["scope"])), ...some("owner", text(d["owner"])), ...some("reportsTo", text(d["reportsTo"])) }];
  });
}

const KANBAN = /^missions\/([A-Za-z0-9_-][A-Za-z0-9._-]*)\/kanban\.md$/;
const COLUMNS: readonly string[] = ["claim", "progress", "done"];
function toMissions(v: unknown): Mission[] {
  return (Array.isArray(v) ? v : []).map(obj).flatMap((m): Mission[] => {
    const path = text(m["path"]), name = path === undefined ? undefined : KANBAN.exec(path)?.[1];
    if (path === undefined || name === undefined) return [];
    const tasks = (Array.isArray(m["tasks"]) ? m["tasks"] : []).map(obj).flatMap((t): MissionTask[] => {
      const id = text(t["id"]), title = text(t["title"]), column = text(t["column"]), line = t["line"], r = obj(t["review"]);
      if (id === undefined || title === undefined || column === undefined || !COLUMNS.includes(column) || typeof line !== "number" || !Number.isInteger(line) || line < 1) return [];
      const review = typeof r["cycle"] === "number" ? { cycle: r["cycle"], of: typeof r["of"] === "number" ? r["of"] : 3 } : undefined;
      return [{ id, title, column: column as Column, line, ...some("owner", text(t["owner"])), ...some("review", review), ...some("updated", text(t["updated"])) }];
    });
    return [{ path, name: text(m["mission"]) ?? name, tasks }];
  });
}

/** The tasks of a mission by column, in the order of the file. */
export const byColumn = (tasks: readonly MissionTask[]): Record<Column, MissionTask[]> =>
  ({ claim: tasks.filter((t) => t.column === "claim"), progress: tasks.filter((t) => t.column === "progress"), done: tasks.filter((t) => t.column === "done") });

/** A task whose review reached its last cycle (3/3) and is not done: it goes to the board. */
export const escalates = (t: MissionTask): boolean => t.column !== "done" && t.review !== undefined && t.review.cycle >= t.review.of;

/** The repos of an answer; anything that is not the shape is dropped, a bad repo name too. */
export function toRepos(body: unknown): RepoView[] {
  const list = obj(body)["repos"];
  return (Array.isArray(list) ? list : []).map(obj).flatMap((r): RepoView[] => {
    const repo = text(r["repo"]), state = text(r["state"]);
    if (repo === undefined || !REPO.test(repo) || state === undefined || !STATES.includes(state)) return [];
    const agents = (Array.isArray(r["agents"]) ? r["agents"] : []).flatMap((a) => toAgent(a) ?? []);
    return [{ repo, state: state as RepoState, agents, needsBoard: toIssues(repo, r["needsBoard"]), missions: toMissions(r["missions"]), domains: toDomains(r["domains"]), ready: toListed(repo, r["ready"]), proposals: toListed(repo, r["proposals"]), ...some("readAt", text(r["readAt"])) }];
  });
}

/** A link to a file of the repo on GitHub, built here from the validated repo name; `line` makes it `#L<n>`. */
export function fileUrl(repo: string, path: string, line?: number): string {
  return `https://github.com/${repo}/blob/HEAD/${path.split("/").map(encodeURIComponent).join("/")}${line === undefined ? "" : `#L${line}`}`;
}

/** Nothing is shown until a repo is configured: no repo, no section. */
export const hasRepos = (repos: readonly RepoView[] | undefined): repos is RepoView[] => repos !== undefined && repos.length > 0;

/** `2026-12-18` in the reader's language; the text as it is when it is not a date. */
export function day(iso: string, lang: Lang): string {
  const d = new Date(`${iso}T00:00:00Z`);
  return /^\d{4}-\d{2}-\d{2}$/.test(iso) && !Number.isNaN(+d) ? new Intl.DateTimeFormat(localeOf(lang), { dateStyle: "medium", timeZone: "UTC" }).format(d) : iso;
}

/** The repos now. A 404 (the phone) or any failure gives undefined: the section stays away. */
export async function readRepos(doFetch?: typeof fetch): Promise<RepoView[] | undefined> {
  try {
    const res = await readOffered("/api/agents-repo", doFetch);
    return res.ok ? toRepos(await res.json()) : undefined;
  } catch {
    // silent: an unreadable answer leaves what is shown as it was; the next read in a minute tries again
    return undefined;
  }
}

/** Ask the server to read the repos now (POST, same-origin cookie like the other writes). */
export async function refreshRepos(doFetch: typeof fetch = fetch): Promise<RepoView[] | undefined> {
  try {
    const res = await doFetch("/api/agents-repo/refresh", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: "{}" });
    return res.ok ? toRepos(await res.json()) : undefined;
  } catch {
    // silent: a refresh that did not answer keeps the last data; the button comes back
    return undefined;
  }
}

/** The scopes in the order the board reads them; any other scope, or none, is in `others`. */
export type Scope = "personal" | "lab" | "shared" | "others";
const SCOPES: readonly Scope[] = ["personal", "lab", "shared", "others"];
export function byScope(agents: readonly Agent[]): { scope: Scope; agents: Agent[] }[] {
  const of = (a: Agent): Scope => SCOPES.find((s) => s === a.scope?.toLowerCase()) ?? "others";
  return SCOPES.map((scope) => ({ scope, agents: agents.filter((a) => of(a) === scope) })).filter((g) => g.agents.length > 0);
}

const HOST = /^[a-z0-9-]+(\.[a-z0-9-]+)+$/i;
// A file or runtime name ("Node.js", "AGENTS.md") looks like a host but is not a platform's site.
const FILE_END = /\.(md|js|mjs|ts|json|txt|py|sh|exe|yml|yaml)$/i;
/** `https://<host>` from the first word of the card's platform that is a web host ("muse.ai"); never a URL taken whole from the repo. A CLI platform and a version like 1.2 give none. */
export function platformUrl(platform: string | undefined): string | undefined {
  const host = (platform ?? "").split(/[\s,;()]+/).map((w) => w.replace(/\.+$/, "")).find((w) => HOST.test(w) && /[a-z]/i.test(w.slice(w.lastIndexOf(".") + 1)) && !FILE_END.test(w));
  return host === undefined ? undefined : `https://${host.toLowerCase()}`;
}

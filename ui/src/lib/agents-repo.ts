// The shared agents repos as the cockpit gets them from GET /api/agents-repo (P5-054). The shapes mirror
// src/adapters/agents-repo/read.ts; the UI never imports server files. Pure, but for `readRepos` and `refreshRepos`.
import { localeOf } from "./i18n.ts";
import type { Lang } from "./i18n.ts";
import { readOffered } from "./offered.ts";

export type RepoState = "ok" | "lost" | "no-gh" | "not-signed-in";
export interface Access { resource: string; status: "verified" | "unverified" | "unknown"; testedOn?: string }
export interface Agent {
  key: string; name: string; platform?: string; role?: string; registered: boolean; lastSeen?: string; access: Access[]; card?: string;
}
export interface RepoView { repo: string; state: RepoState; readAt?: string; agents: Agent[] }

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
  return { key, name, registered, access, ...some("platform", text(card["platform"])), ...some("role", text(card["role"]) ?? text(row["role"])), ...some("lastSeen", text(card["lastSeen"])), ...some("card", text(card["path"]) ?? text(row["card"])) };
}

/** The repos of an answer; anything that is not the shape is dropped, a bad repo name too. */
export function toRepos(body: unknown): RepoView[] {
  const list = obj(body)["repos"];
  return (Array.isArray(list) ? list : []).map(obj).flatMap((r): RepoView[] => {
    const repo = text(r["repo"]), state = text(r["state"]);
    if (repo === undefined || !REPO.test(repo) || state === undefined || !STATES.includes(state)) return [];
    const agents = (Array.isArray(r["agents"]) ? r["agents"] : []).flatMap((a) => toAgent(a) ?? []);
    return [{ repo, state: state as RepoState, agents, ...some("readAt", text(r["readAt"])) }];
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

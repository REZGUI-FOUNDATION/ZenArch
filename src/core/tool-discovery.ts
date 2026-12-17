// Find the tools that are already on this computer (P6-144, design docs/design/P6-139-nothing-silent.md part 2).
// Three signs, in this order: a known loopback address answers (GET only, short limit, no key, redirects refused);
// a known command is on the PATH (the folders are looked at, the command is NEVER run); the tool's own data folder
// exists in the home (existence only). Only existence, names and counts are read: the names and number of the
// companies of an agent company tool that answers without a key, and the number of recent Claude Code sessions from
// the file names ZenArch already lists. Never a key, a conversation or a file body. The signs are in tool-signs.ts.
import { statSync } from "node:fs";
import path from "node:path";
import { listTranscripts } from "../adapters/claude-code/watcher.ts";
import { loadCatalog } from "../adapters/catalog.ts";
import { claudeConfigDir, claudeProjectsDir, defaultEnv, findOnPath } from "../adapters/claude-code/discover.ts";
import type { Env } from "../adapters/claude-code/discover.ts";
import { get } from "./gateway-discovery.ts";
import type { ToolSpec } from "./tool-signs.ts";
import { EXTRA_ENTRIES, TOOL_SPECS } from "./tool-signs.ts";

export type Found = "running" | "installed" | "absent";
export type Via = "address" | "command" | "folder";
export type ToolState = "ready" | "needs" | "error" | "absent";
/** Why a tool is not ready, a short stable word the page turns into a sentence. */
export type ToolCode = "start" | "adapter" | "refused" | "slow" | "redirect" | "too-large" | "bad-answer";

export interface ToolRow {
  id: string;
  name: string;
  role: string;
  found: Found;
  via: Via[];
  /** An adapter exists. False means "found, not supported yet". */
  supported: boolean;
  connected: boolean;
  state: ToolState;
  needs?: string;
  code?: ToolCode;
  /** The loopback address that answered. */
  address?: string;
  /** The tool's own page. */
  url: string;
  detail?: { companies?: string[]; count?: number };
}

export interface SearchOptions {
  specs?: readonly ToolSpec[];
  env?: Env;
  /** Test hook, default 2.5 s: a closed port refuses at once, so only a program that is there but slow uses it. */
  timeoutMs?: number;
  now?: Date;
  /** Whether ZenArch is connected to this tool (the server knows; the terminal knows only Claude Code). */
  connected?: (id: string, address: string | undefined) => boolean;
}

const WORDS: Record<ToolCode, string> = {
  start: "start it, then search again",
  adapter: "found, not supported yet: no adapter",
  refused: "it asks for a sign-in, and ZenArch uses no key",
  slow: "it answered too slowly",
  redirect: "it answered with a redirect, which ZenArch refuses",
  "too-large": "its answer was too large",
  "bad-answer": "its answer was not what ZenArch reads",
};
const PROBE_MS = 2500;
const MAX_BODY = 1024 * 1024;
const WEEK_MS = 7 * 86_400_000;
const MAX_COMPANIES = 50;
const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

const isDir = (p: string): boolean => {
  try {
    return statSync(p).isDirectory();
  } catch {
    // silent: a folder that cannot be looked at is a folder that is not there
    return false;
  }
};

function entryOf(id: string): { name: string; role: string; url: string } | undefined {
  const c = loadCatalog().find((e) => e.id === id);
  if (c !== undefined) return { name: c.name, role: c.role, url: c.url };
  return EXTRA_ENTRIES.find((e) => e.id === id);
}

interface Facts { running?: string; commands: boolean; folder?: string; code?: ToolCode; detail?: ToolRow["detail"] }

/** The names and number of the companies, when the tool answers without a key. */
async function companies(origin: string, ms: number): Promise<Pick<Facts, "code" | "detail">> {
  const a = await get(new URL("/api/companies", origin), MAX_BODY, ms);
  if (a === "absent" || a === "slow") return { code: "slow" };
  if (a === "redirect" || a === "too-large") return { code: a };
  if (a.status === 401 || a.status === 403) return { code: "refused" };
  let list: unknown;
  try {
    list = a.status === 200 ? JSON.parse(a.body) : undefined;
  } catch {
    // silent: an answer that is not JSON gives the code bad-answer just below
    list = undefined;
  }
  if (!Array.isArray(list)) return { code: "bad-answer" };
  const live = (list as Record<string, unknown>[]).filter((c) => typeof c?.["id"] === "string" && (c["status"] === undefined || c["status"] === "active"));
  const names = live.map((c) => (typeof c["name"] === "string" ? c["name"].slice(0, 60) : "")).filter((n) => n !== "");
  return { detail: { count: live.length, companies: names.slice(0, MAX_COMPANIES) } };
}

/** The number of Claude Code sessions touched in the last week: file names and times only. */
function recentSessions(projectsDir: string, now: Date): number | undefined {
  const found = listTranscripts(projectsDir);
  if (found === undefined) return undefined;
  return [...found.mtimes.values()].filter((t) => now.getTime() - t <= WEEK_MS).length;
}

function build(spec: ToolSpec, f: Facts, o: SearchOptions): ToolRow {
  const entry = entryOf(spec.id);
  if (entry === undefined) throw new Error(`tool ${spec.id} is in no catalog`);
  const via: Via[] = [];
  if (f.running !== undefined) via.push("address");
  if (f.commands) via.push("command");
  if (f.folder !== undefined) via.push("folder");
  const found: Found = f.running !== undefined ? "running" : via.length > 0 ? "installed" : "absent";
  const connected = found === "absent" ? false : (o.connected?.(spec.id, f.running) ?? false);
  const row: ToolRow = { id: spec.id, name: entry.name, role: entry.role, found, via, supported: spec.supported, connected, state: "absent", url: entry.url };
  if (f.running !== undefined) row.address = f.running;
  if (f.detail !== undefined) row.detail = f.detail;
  if (found === "absent") return row;
  const why = (code: ToolCode, state: ToolState): ToolRow => ({ ...row, state, code, needs: WORDS[code] });
  if (!spec.supported) return why("adapter", "needs");
  if (connected) return { ...row, state: "ready" };
  if (f.code === "refused") return why("refused", "needs");
  if (f.code !== undefined) return why(f.code, "error");
  // Something to start first: a tool with an address that does not answer is installed, not running.
  if (spec.addresses.length > 0 && found !== "running") return why("start", "needs");
  return { ...row, state: "ready" };
}

async function addressOf(spec: ToolSpec, ms: number, origin?: string): Promise<string | undefined> {
  for (const s of spec.addresses) {
    const base = origin ?? s.origin;
    const a = await get(new URL(s.path, base), 16 * 1024, ms);
    if (typeof a === "object" && a.status === 200 && s.sign(a.body)) return new URL(base).origin;
  }
  return undefined;
}

async function look(spec: ToolSpec, o: SearchOptions, only?: { origin?: string; folder?: string }): Promise<ToolRow> {
  const env = o.env ?? defaultEnv();
  const ms = o.timeoutMs ?? PROBE_MS;
  const f: Facts = { commands: false };
  if (only?.folder === undefined) {
    const at = await addressOf(spec, ms, only?.origin);
    if (at !== undefined) f.running = at;
    if (only?.origin === undefined) {
      const extra = spec.id === "claude-code" ? [path.join(env.home, ".local", "bin")] : [];
      f.commands = spec.commands.some((c) => findOnPath(c.name, env, extra) !== undefined);
    }
  }
  if (only?.origin === undefined) {
    const own = spec.id === "claude-code" ? claudeConfigDir(env) : undefined;
    const dir = only?.folder ?? (own !== undefined && isDir(own) ? own : spec.folders.map((d) => path.join(env.home, ...d.parts)).find(isDir));
    if (dir !== undefined && isDir(dir)) f.folder = dir;
  }
  if (f.running !== undefined && spec.id === "paperclip") Object.assign(f, await companies(f.running, ms));
  if (spec.id === "claude-code" && f.folder !== undefined) {
    const projects = only?.folder === undefined ? claudeProjectsDir(env) : path.join(f.folder, "projects");
    const n = recentSessions(projects, o.now ?? new Date());
    if (n !== undefined) f.detail = { count: n };
  }
  return build(spec, f, o);
}

/** Look for every tool of the catalog and every gateway ZenArch has an adapter for, all at once. */
export async function searchTools(o: SearchOptions = {}): Promise<ToolRow[]> {
  return Promise.all((o.specs ?? TOOL_SPECS).map((s) => look(s, o)));
}

export class NotFound extends Error {
  override name = "NotFound";
}

/** "By hand": one address. Only a loopback http address (or ws, for a gateway) is asked; the answer is the row, or NotFound. */
export async function checkAddress(address: string, o: SearchOptions = {}): Promise<ToolRow> {
  let url: URL;
  try {
    url = new URL(address.trim());
  } catch {
    // silent: the caller gets NotFound with the reason below
    throw new NotFound("this is not an address (try http://127.0.0.1:3100)");
  }
  if (url.protocol === "ws:") url.protocol = "http:";
  if (url.protocol !== "http:" || !LOOPBACK.has(url.hostname)) throw new NotFound("only an http address on this computer is looked at (127.0.0.1 or localhost)");
  for (const spec of o.specs ?? TOOL_SPECS) {
    if (spec.addresses.length === 0) continue;
    const row = await look(spec, o, { origin: url.origin });
    if (row.found === "running") return row;
  }
  throw new NotFound("nothing ZenArch knows answered at this address");
}

/** "By hand": one folder. It must exist and be the data folder of a known tool; only its existence is read. */
export async function checkFolder(folder: string, o: SearchOptions = {}): Promise<ToolRow> {
  if (!path.isAbsolute(folder)) throw new NotFound("give the whole path of the folder");
  const dir = path.resolve(folder);
  if (!isDir(dir)) throw new NotFound("this folder does not exist");
  const norm = (p: string): string => p.replaceAll("\\", "/").replace(/\/+$/, "").toLowerCase();
  const spec = (o.specs ?? TOOL_SPECS).find((s) => s.folders.some((d) => norm(dir).endsWith(`/${d.parts.join("/")}`.toLowerCase())));
  if (spec === undefined) throw new NotFound("this is not the data folder of a tool ZenArch knows");
  return look(spec, o, { folder: dir });
}

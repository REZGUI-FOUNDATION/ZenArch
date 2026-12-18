// Headless Claude (board amendment of rule 4, 18/12/2026): the cockpit chat and plans run the user's own installed,
// unmodified `claude` binary in its official non-interactive mode, signed in with the user's own login. This file is the
// pure part: where the binary is, the argument list, the environment it gets, the stream-json lines it prints, what a
// failure means, and the small store of session ids per chat thread. The process part is claude-run.ts.
// Docs used (read 18/12/2026):
//   https://code.claude.com/docs/en/headless : `-p`; `--output-format stream-json` with `--verbose` and
//     `--include-partial-messages` streams `stream_event` lines whose `event.delta.type` is `text_delta`; find each `result`
//     message by `type`; check `is_error` before `result` (a failed sign-in or a rate limit ends with `is_error: true` and
//     `subtype: "success"`); "Some failures inside the run, such as missing authentication, print as the result on stdout";
//     `--resume <session id>` continues a conversation; `system/api_retry` carries `error` (`authentication_failed`,
//     `rate_limit`, ...); a `-p` run in Manual mode denies a call that needs approval unless a `--permission-prompt-tool`
//     approves it.
//   https://code.claude.com/docs/en/cli-reference : `--permission-mode` (default, acceptEdits, plan, auto, dontAsk,
//     bypassPermissions), `--permission-prompt-tool mcp__<server>__<tool>`, `--mcp-config`, `--strict-mcp-config`,
//     `--append-system-prompt`, `--max-turns` (print mode only), `--tools ""` (no built-in tool), `--no-session-persistence`.
//   https://code.claude.com/docs/en/errors : "Not logged in · Please run /login"; "You've hit your session limit · resets ...".
// Never: a credential file read, a token, ANTHROPIC_BASE_URL, the Agent SDK packages, a shell.
import { readFileSync, statSync } from "node:fs";
import path from "node:path";
import { findOnPath } from "../adapters/claude-code/discover.ts";
import type { Env } from "../adapters/claude-code/discover.ts";
import { readDoc, writeDoc } from "./control.ts";
import { cleanClaudeEnv } from "./launch.ts";

/** The permission modes a run may start in: the allow-list of the cockpit (manual is Claude Code's alias of default). */
export const RUN_MODES = ["default", "acceptEdits", "plan", "auto", "bypassPermissions"] as const;
export type RunMode = (typeof RUN_MODES)[number];

/** The MCP server name ZenArch gives its permission tool in a run, and the tool's full name. */
export const PERMISSION_SERVER = "zenarch_permission";
export const PERMISSION_TOOL = `mcp__${PERMISSION_SERVER}__zenarch_permission`;

/** Why a run failed, as the cockpit names it (one problem code each, problems-table.ts). */
export type FailCode = "claude-missing" | "claude-signin" | "claude-limit" | "claude-failed" | "claude-slow" | "stopped" | "claude-busy";
/** `stopped` (the person asked) and `claude-busy` (a reply runs already; nothing was stored) are no problem. */
export const FAIL_PROBLEM: Readonly<Record<Exclude<FailCode, "stopped" | "claude-busy">, string>> = {
  "claude-missing": "ZEN-CLAUDE-01", "claude-signin": "ZEN-CLAUDE-02", "claude-limit": "ZEN-CLAUDE-03", "claude-failed": "ZEN-CLAUDE-04", "claude-slow": "ZEN-CLAUDE-05",
};

/** How to start the binary: the program and the arguments before ZenArch's own (a test runs node with a fake script). */
export interface ClaudeBin { program: string; prefix: string[] }

function isFile(p: string): boolean {
  try {
    return statSync(p).isFile();
  } catch {
    // silent: a path that cannot be read is no binary
    return false;
  }
}

/**
 * The `claude` binary on the PATH (then ~/.local/bin, the native installer's folder). On Windows a command shim (`.cmd`,
 * `.ps1`, no extension) cannot run without a shell, so the npm package's own `bin` entry next to it is used, and only when
 * it is an `.exe`. Undefined when there is none: the cockpit says "Claude Code is not installed".
 */
export function findClaude(e: Env): ClaudeBin | undefined {
  const found = findOnPath("claude", e, [path.join(e.home, ".local", "bin")]);
  if (found === undefined) return undefined;
  if (e.platform !== "win32" || found.toLowerCase().endsWith(".exe")) return { program: found, prefix: [] };
  const pkg = path.join(path.dirname(found), "node_modules", "@anthropic-ai", "claude-code");
  try {
    const bin = (JSON.parse(readFileSync(path.join(pkg, "package.json"), "utf8")) as { bin?: unknown }).bin;
    const rel = typeof bin === "string" ? bin : typeof bin === "object" && bin !== null ? (bin as Record<string, unknown>)["claude"] : undefined;
    if (typeof rel === "string" && rel.toLowerCase().endsWith(".exe")) {
      const exe = path.resolve(pkg, rel);
      if (exe.startsWith(pkg + path.sep) && isFile(exe)) return { program: exe, prefix: [] };
    }
  } catch {
    // silent: no readable package next to the shim means no binary ZenArch can start without a shell
  }
  return undefined;
}

/** Kept although cleanClaudeEnv drops it: the user's own Git Bash path, which Claude Code on Windows needs (docs: setup). */
const KEEP = "CLAUDE_CODE_GIT_BASH_PATH";

/**
 * The environment of a run: the server's own, cleaned by cleanClaudeEnv (launch.ts: no CLAUDECODE, no CLAUDE_CODE_*), and with
 * no ANTHROPIC_* either, so the run uses the user's own sign-in and never a key, a token or a base URL. ZENARCH_HOME is set and
 * the decision hook is told to stand aside (ZENARCH_DECIDE_WAIT_MS=0): in a run the permission tool asks the cockpit, so one
 * request makes one card.
 */
export function runEnv(env: Readonly<Record<string, string | undefined>>, home: string, extra: Record<string, string> = {}): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, v] of Object.entries(cleanClaudeEnv(env as NodeJS.ProcessEnv))) if (v !== undefined && !k.toUpperCase().startsWith("ANTHROPIC_")) out[k] = v;
  const bash = Object.entries(env).find(([k]) => k.toUpperCase() === KEEP);
  if (bash?.[1] !== undefined) out[bash[0]] = bash[1];
  return { ...out, ZENARCH_HOME: home, ZENARCH_DECIDE_WAIT_MS: "0", ...extra };
}

export interface RunArgs {
  prompt: string;
  /** The session id Claude returned before: the conversation goes on. */
  resume?: string | undefined;
  mode?: RunMode | undefined;
  /** The `--mcp-config` JSON of the permission tool; without it the run has no permission host. */
  mcpConfig?: string | undefined;
  appendSystem?: string | undefined;
  /** "" turns every built-in tool off (plans and the connect check need none). */
  tools?: string | undefined;
  maxTurns?: number | undefined;
  /** No session file: a plan or a check leaves nothing to resume. */
  noPersist?: boolean | undefined;
}

const SESSION = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const isSessionId = (v: unknown): v is string => typeof v === "string" && SESSION.test(v);

/** The argument list of one run (no shell ever sees it). The prompt is last; a leading dash is padded so it is never a flag. */
export function runArgs(a: RunArgs): string[] {
  const out = ["-p", "--output-format", "stream-json", "--verbose", "--include-partial-messages"];
  if (a.resume !== undefined) {
    if (!isSessionId(a.resume)) throw new Error("the session id is not a UUID");
    out.push("--resume", a.resume);
  }
  if (a.mode !== undefined && a.mode !== "default") out.push("--permission-mode", a.mode);
  // `--allowedTools` and `--mcp-config` take several values, so each is followed by a flag, never by the prompt.
  if (a.mcpConfig !== undefined) out.push("--allowedTools", `mcp__${READ_SERVER}`, "--mcp-config", a.mcpConfig, "--strict-mcp-config", "--permission-prompt-tool", PERMISSION_TOOL);
  if (a.appendSystem !== undefined && a.appendSystem !== "") out.push("--append-system-prompt", a.appendSystem);
  if (a.tools !== undefined) out.push("--tools", a.tools);
  if (a.maxTurns !== undefined) out.push("--max-turns", String(a.maxTurns));
  if (a.noPersist === true) out.push("--no-session-persistence");
  out.push(a.prompt.startsWith("-") ? ` ${a.prompt}` : a.prompt);
  return out;
}

/** ZenArch's own read-only MCP server in a run: zenarch_health, zenarch_situation_report and the other read tools. */
export const READ_SERVER = "zenarch";

/**
 * The `--mcp-config` JSON of one run: `zenarch mcp --permission` (the permission tool) and `zenarch mcp` (ZenArch's read
 * tools, which the bundled skill tells Claude to use), both with the same node, CLI and home. `--strict-mcp-config` stays,
 * so no other server loads. The read server is never a channel (ZENARCH_CHAT=0), so it has no write tool; `--allowedTools` lets its read tools run with no card.
 */
export function permissionConfig(node: string, cli: string, home: string, env: Record<string, string>): string {
  return JSON.stringify({ mcpServers: {
    [PERMISSION_SERVER]: { type: "stdio", command: node, args: [cli, "mcp", "--permission", "--home", home], env },
    [READ_SERVER]: { type: "stdio", command: node, args: [cli, "mcp", "--home", home], env: { ZENARCH_HOME: home, ZENARCH_CHAT: "0" } },
  } });
}

/** What one line of stream-json means to the cockpit. Unknown lines are undefined and are skipped. */
export type RunEvent =
  | { kind: "init"; sessionId: string; model?: string }
  | { kind: "delta"; text: string }
  | { kind: "text"; text: string }
  | { kind: "tool"; name: string }
  | { kind: "retry"; error: string }
  | { kind: "result"; isError: boolean; subtype: string; text: string; sessionId?: string };

const obj = (v: unknown): Record<string, unknown> | undefined => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);

/** One stdout line. Only the main conversation counts: a subagent's lines carry a `parent_tool_use_id`. */
export function parseLine(line: string): RunEvent | undefined {
  let v: unknown;
  try {
    v = JSON.parse(line);
  } catch {
    // silent: a line that is not JSON (a warning) is not part of the stream
    return undefined;
  }
  const o = obj(v);
  if (o === undefined) return undefined;
  if (o["parent_tool_use_id"] !== undefined && o["parent_tool_use_id"] !== null) return undefined;
  const sid = typeof o["session_id"] === "string" ? o["session_id"] : undefined;
  if (o["type"] === "system" && o["subtype"] === "init" && sid !== undefined) return { kind: "init", sessionId: sid, ...(typeof o["model"] === "string" ? { model: o["model"] } : {}) };
  if (o["type"] === "system" && o["subtype"] === "api_retry") return { kind: "retry", error: typeof o["error"] === "string" ? o["error"] : "unknown" };
  if (o["type"] === "stream_event") {
    const d = obj(obj(o["event"])?.["delta"]);
    return d?.["type"] === "text_delta" && typeof d["text"] === "string" ? { kind: "delta", text: d["text"] } : undefined;
  }
  if (o["type"] === "assistant") {
    const content = obj(o["message"])?.["content"];
    if (!Array.isArray(content)) return undefined;
    const tool = content.map(obj).find((b) => b?.["type"] === "tool_use" && typeof b["name"] === "string");
    if (tool !== undefined) return { kind: "tool", name: tool["name"] as string };
    const text = content.map(obj).filter((b) => b?.["type"] === "text" && typeof b["text"] === "string").map((b) => b?.["text"] as string).join("");
    return text === "" ? undefined : { kind: "text", text };
  }
  if (o["type"] === "result") {
    return { kind: "result", isError: o["is_error"] === true, subtype: typeof o["subtype"] === "string" ? o["subtype"] : "", text: typeof o["result"] === "string" ? o["result"] : "", ...(sid === undefined ? {} : { sessionId: sid }) };
  }
  return undefined;
}

/**
 * Why a run failed, from Claude's own words only (its result, its retry events, its exit and stderr), never from a
 * credential file. A sign-in problem and a usage limit have their own code; everything else is "claude-failed".
 */
export function failureOf(f: { result?: { isError: boolean; subtype: string; text: string } | undefined; retries: readonly string[]; exitCode: number | null; stderr: string; spawnError?: string | undefined }): FailCode | undefined {
  if (f.spawnError === "ENOENT") return "claude-missing";
  if (f.result !== undefined && !f.result.isError && f.result.subtype === "success") return undefined;
  const words = `${f.result?.text ?? ""}\n${f.stderr}`;
  if (/not logged in|please run \/login|invalid api key|authentication required|sign in again/i.test(words) || f.retries.some((r) => r === "authentication_failed" || r === "oauth_org_not_allowed")) return "claude-signin";
  if (/you've hit your .*limit|usage limit|limit reached|rate limit/i.test(words) || f.retries.includes("rate_limit")) return "claude-limit";
  return "claude-failed";
}

/** A short safe line of a failure for the screen and the log: Claude's own words, cut, never a path of the home. */
export function failureText(text: string, stderr: string): string {
  const raw = (text.trim() !== "" ? text : stderr).replace(/\s+/g, " ").trim();
  return raw.slice(0, 300) || "Claude Code stopped with no words";
}

// The store: control/claude-headless.json { v: 1, threads: { <thread>: <session id> }, check?: { ok, at, code? } }.
export const STORE_DOC = "claude-headless";
export interface CheckState { ok: boolean; at: string; code?: FailCode | undefined }
interface Store { v: 1; threads: Record<string, string>; check?: CheckState }

function readStore(home: string): Store {
  let d: unknown;
  try {
    d = readDoc(home, STORE_DOC);
  } catch {
    // silent: a damaged store loses only the thread links: the next message starts a new Claude conversation
    d = undefined;
  }
  const o = obj(d);
  const threads: Record<string, string> = {};
  for (const [k, v] of Object.entries(obj(o?.["threads"]) ?? {})) if (isSessionId(v)) threads[k] = v;
  const c = obj(o?.["check"]);
  const check = c !== undefined && typeof c["ok"] === "boolean" && typeof c["at"] === "string" ? { ok: c["ok"], at: c["at"], ...(typeof c["code"] === "string" ? { code: c["code"] as FailCode } : {}) } : undefined;
  return { v: 1, threads, ...(check === undefined ? {} : { check }) };
}

export const sessionOf = (home: string, thread: string): string | undefined => readStore(home).threads[thread];

export function saveSession(home: string, thread: string, session: string | undefined): void {
  const s = readStore(home);
  if (session === undefined) delete s.threads[thread];
  else s.threads[thread] = session;
  writeDoc(home, STORE_DOC, s);
}

export const lastCheck = (home: string): CheckState | undefined => readStore(home).check;

export function saveCheck(home: string, check: CheckState): void {
  const s: Store = { ...readStore(home), check };
  writeDoc(home, STORE_DOC, s);
}

// /api/chat/claude (board amendment of rule 4, 18/12/2026): the cockpit chat with the user's own Claude Code, headless, with
// no terminal. The same NDJSON stream as /api/chat/local ({ message }, { delta }, { reply }, { error, code }, and here also { activity }: what Claude is doing now) and the same
// thread store, so the chat panel draws both the same way. One `claude -p` process per message; the conversation goes on
// with the session id Claude returned (`--resume`), kept per thread in control/claude-headless.json. Permission requests of
// a run come back as decision cards (src/mcp/permission.ts). Every run is a `claude.run` signal: event bus, audit, journal.
// POST /api/chat/claude/check runs the one small check of the connect screen; GET /api/chat/claude/state reads its result.
import { randomUUID } from "node:crypto";
import { homedir } from "node:os";
import { REPLY_LANGUAGE } from "../core/assistant-skill.ts";
import { AuditLog } from "../core/audit.ts";
import { activityOf, sameActivity } from "../core/claude-activity.ts";
import type { Activity } from "../core/claude-activity.ts";
import { appendFromZenarch, appendInbox, appendOutbox, MAX_TEXT, readMessages } from "../core/chat.ts";
import { FAIL_PROBLEM, findClaude, lastCheck, permissionConfig, RUN_MODES, runArgs, runEnv, saveCheck, saveSession, sessionOf } from "../core/claude-headless.ts";
import type { ClaudeBin, FailCode, RunMode } from "../core/claude-headless.ts";
import { CLAUDE_RUN, runClaude, takeSlot } from "../core/claude-run.ts";
import { listPending } from "../core/decisions.ts";
import { readFolders } from "../core/launch.ts";
import { saveSettings } from "../core/local-model.ts";
import { clearProblem, reportProblem } from "../core/problem-log.ts";
import { recordSignal } from "../core/signals.ts";
import { SECURITY_HEADERS } from "./guard.ts";
import type { Route } from "./http.ts";
import { resolveFiles } from "./local-attach.ts";
import type { Upload } from "../core/uploads.ts";
import { DEFAULT_THREAD, isThreadId, LOCAL, threadSession } from "./local-threads.ts";
import { readJsonWrite, reply } from "./write.ts";

export const CLAUDE_CHAT_PATHS = ["/api/chat/claude", "/api/chat/claude/check"] as const;

export interface ClaudeChatDeps {
  /** The binary; the default looks on the PATH each time (an install while ZenArch runs is seen at once). */
  bin?: () => ClaudeBin | undefined;
  /** How the run starts `zenarch mcp --permission`: node and the CLI entry. */
  node?: string;
  cli?: string;
  limitMs?: number;
  silenceMs?: number;
  maxRuns?: number;
  env?: NodeJS.ProcessEnv;
}

/** What Claude is told about where it runs. Its own system prompt stays; this is appended (docs: --append-system-prompt). */
export const CHAT_SYSTEM = [
  "You are answering in the ZenArch cockpit chat, a local web page, through Claude Code run headless on this person's own login.",
  "The person cannot see a terminal: everything they need must be in your reply text.",
  "When you need a permission, ZenArch shows the person a card with Allow and Deny; a deny says why in its message. Do not retry a denied action the same way.",
  "To see ZenArch's state, call its eight read tools: zenarch_situation_report (overview of sessions and agents), zenarch_needs_you (what waits for the person), zenarch_pending_decisions (permission requests waiting now), zenarch_recent_activity (the newest activity first), zenarch_agents (every agent and its heartbeat), zenarch_open_problems (problem codes open now), zenarch_help (search the ZenArch handbook), zenarch_health (open problems and stop switch, from files; the live state of each part is on the Health page or in `zenarch repair`).",
  "Facts: ZenArch's data home is ~/.zenarch (or ZENARCH_HOME); the cockpit is http://127.0.0.1:3700 by default; safe read-only commands are `zenarch status`, `zenarch doctor`, `zenarch tools`, `zenarch repair` without --yes and `zenarch help`.",
  "ZenArch is open source at https://github.com/REZGUI-FOUNDATION/ZenArch: a change to its code goes there as a pull request, never into the installed package files.",
  "ZenArch's data home is protected on purpose: a refusal to change its control state, decisions or audit log is the protection working, not a fault to get around.",
  REPLY_LANGUAGE,
].join(" ");

const HELLO = { en: "English", ar: "Arabic" } as const;
export const helloPrompt = (lang: "en" | "ar"): string => `Greet the person in ${HELLO[lang]}, in at most three short sentences: say that you are Claude, running through their own Claude Code, and one thing they can ask you. Nothing else.`;

/** A sign of life at most this often while Claude prints lines that change nothing on the screen (a long thought). */
export const ALIVE_MS = 5000;

/**
 * P6-163: `{ activity }` lines in the chat stream, what Claude is doing now. A new one when it changes; the same one again
 * at most every ALIVE_MS while lines keep coming, so the page tells "working" from "nothing has come for a minute".
 */
export function liveActivity(send: (v: unknown) => void, now: () => number = Date.now): (raw: string) => void {
  let last: Activity = { kind: "thinking" };
  let sentAt = Number.NEGATIVE_INFINITY;
  return (raw) => {
    const a = activityOf(raw);
    if (a !== undefined && !sameActivity(a, last)) last = a;
    else if (now() - sentAt < ALIVE_MS) return;
    sentAt = now();
    send({ activity: last });
  };
}

/** True while a permission card of this run waits for the person: the silence clock of the run stands still (P6-163). */
export function cardOpen(home: string, session: string): boolean {
  try {
    return listPending(home).some((p) => p.session_id === session);
  } catch {
    // silent: an unreadable decisions folder holds no card; the clock runs as usual
    return false;
  }
}

const asObject = (b: unknown): Record<string, unknown> => (typeof b === "object" && b !== null && !Array.isArray(b) ? (b as Record<string, unknown>) : {});
/** The cockpit's word for the default mode is "manual" (claude-choice.ts); Claude Code takes both. */
const modeOf = (v: unknown): RunMode | undefined | null => (v === undefined ? undefined : v === "manual" ? "default" : (RUN_MODES as readonly unknown[]).includes(v) ? (v as RunMode) : null);

export function claudeChatRoute(home: string, deps: ClaudeChatDeps = {}): Route {
  /** The threads with a reply running now. */
  const busyThreads = new Set<string>();
  let audit: AuditLog | undefined;
  const log = (action: string, target: string, detail: unknown): void => {
    audit ??= new AuditLog(home);
    audit.append({ actor: "board", action, target, detail });
  };
  const env = deps.env ?? process.env;
  const bin = deps.bin ?? (() => findClaude({ env, home: homedir(), platform: process.platform }));
  const record = (payload: { phase: "start" | "end"; purpose: "chat" | "check"; thread: string; mode: string; code?: string }): Promise<void> =>
    recordSignal(home, CLAUDE_RUN, payload, { actor: "board", target: `claude:${payload.thread}` }).then(() => undefined, (e: unknown) => console.error("[zenarch] claude.run not recorded:", e));
  /** The folder a run works in: the last folder the person used for a chat, else the home folder. */
  const folder = (): string => readFolders(home)[0] ?? homedir();
  const mcpFor = (cwd: string, mode: string, session: string): string | undefined =>
    deps.cli === undefined ? undefined : permissionConfig(deps.node ?? process.execPath, deps.cli, home, { ZENARCH_HOME: home, ZENARCH_RUN_CWD: cwd, ZENARCH_RUN_MODE: mode, ZENARCH_RUN_SESSION: session });
  const failed = (code: FailCode): void => {
    if (code !== "stopped" && code !== "claude-busy") reportProblem(FAIL_PROBLEM[code], { part: "claude" });
  };

  const check = async (req: Parameters<Route>[0], res: Parameters<Route>[1]): Promise<true> => {
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const lang = asObject(body)["lang"] === "ar" ? "ar" : "en";
    const b = bin();
    const at = new Date().toISOString();
    if (b === undefined) {
      saveCheck(home, { ok: false, at, code: "claude-missing" });
      failed("claude-missing");
      return reply(res, 200, { ok: false, code: "claude-missing", error: "Claude Code is not installed on this PC" });
    }
    void record({ phase: "start", purpose: "check", thread: "check", mode: "default" });
    const out = await runClaude({ bin: b, args: runArgs({ prompt: helloPrompt(lang), appendSystem: CHAT_SYSTEM, tools: "", maxTurns: 1, noPersist: true }), cwd: folder(), env: runEnv(env, home), limitMs: Math.min(deps.limitMs ?? 120_000, 120_000) }, "check");
    void record({ phase: "end", purpose: "check", thread: "check", mode: "default", ...(out.ok ? {} : { code: out.code }) });
    log("chat.claude.check", "claude", { ok: out.ok, ...(out.ok ? {} : { code: out.code }) });
    if (!out.ok || out.text === "") {
      const code: FailCode = out.ok ? "claude-failed" : out.code;
      saveCheck(home, { ok: false, at, code });
      failed(code);
      return reply(res, 200, { ok: false, code, error: out.ok ? "Claude answered with no words" : out.error });
    }
    saveCheck(home, { ok: true, at });
    for (const code of Object.values(FAIL_PROBLEM)) clearProblem(code, "claude");
    saveSettings(home, { choice: "claude" });
    // The hello and ZenArch's own check open a new thread, as the local model's connect does (P6-128).
    const thread = readMessages(home, LOCAL, 1).length > 0 ? randomUUID().replace(/-/g, "").slice(0, 12) : DEFAULT_THREAD;
    const session = threadSession(thread);
    appendOutbox(home, session, undefined, out.text.slice(0, MAX_TEXT));
    const rows = [{ id: "model", state: "ok" as const, more: "Claude (your own Claude Code)" }];
    appendFromZenarch(home, session, `ZenArch check: Claude answered through your own Claude Code, with no terminal.`, { kind: "check", rows });
    return reply(res, 200, { ok: true, thread, text: out.text });
  };

  return async (req, res, url) => {
    if (url.pathname === "/api/chat/claude/state") {
      const b = bin();
      return reply(res, 200, { installed: b !== undefined, check: lastCheck(home) ?? null });
    }
    if (url.pathname === "/api/chat/claude/check") {
      if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
      return check(req, res);
    }
    if (url.pathname !== "/api/chat/claude") return false;
    if (req.method === "GET" || req.method === "HEAD") {
      const thread = url.searchParams.get("thread") ?? DEFAULT_THREAD;
      if (!isThreadId(thread)) return reply(res, 400, { error: "invalid thread" });
      return reply(res, 200, { enabled: bin() !== undefined, model: "", thread, messages: readMessages(home, threadSession(thread)) });
    }
    const raw = await readJsonWrite(req, res);
    if (raw === undefined) return true;
    const body = asObject(raw);
    const thread = body["thread"] ?? DEFAULT_THREAD;
    if (!isThreadId(thread)) return reply(res, 400, { error: "invalid thread" });
    const text = body["text"];
    if (typeof text !== "string" || text.trim() === "" || text.length > MAX_TEXT) return reply(res, 400, { error: `text must be 1 to ${MAX_TEXT} characters` });
    const mode = modeOf(body["mode"]);
    if (mode === null) return reply(res, 400, { error: `mode is one of manual, ${RUN_MODES.join(", ")}` });
    const found = resolveFiles(home, LOCAL, body["files"]);
    if ("error" in found) return reply(res, 400, { error: found.error });
    // One chat run per thread, and a few at once (SLOTS.chat). A message that comes meanwhile is not stored and raises no
    // problem: 409 claude-busy, and the page keeps it in its queue until the reply ends (P6-163, audit item 2.2).
    const free = busyThreads.has(thread) ? undefined : takeSlot("chat", deps.maxRuns);
    if (free === undefined) return reply(res, 409, { error: "Claude is still answering; send this when the reply ends", code: "claude-busy" });
    busyThreads.add(thread);
    const done = (): void => {
      busyThreads.delete(thread);
      free();
    };
    try {
      return await send(res, { thread, text, mode, uploads: found.uploads, again: body["again"] === true }, free);
    } finally {
      done();
    }
  };

  async function send(res: Parameters<Route>[1], m: { thread: string; text: string; mode: RunMode | undefined; uploads: Upload[]; again: boolean }, free: () => void): Promise<true> {
    const { thread, text, mode } = m;
    const found = { uploads: m.uploads };
    const b = bin();
    const session = threadSession(thread);
    // "Try again" of a message the thread already holds with no reply after it: the same message runs again, never a copy.
    const last = m.again ? readMessages(home, session, 1).at(-1) : undefined;
    const sent = last?.dir === "in" && last.text === text ? last : appendInbox(home, session, text, randomUUID(), found.uploads.map((u) => ({ id: u.id, name: u.name, size: u.size, kind: u.kind })));
    const id = sent.id;
    log("chat.claude.send", thread, { message: id, length: text.length, mode: mode ?? "default", files: found.uploads.length });
    res.writeHead(200, { ...SECURITY_HEADERS, "content-type": "application/x-ndjson; charset=utf-8" });
    const line = (v: unknown): void => {
      if (!res.destroyed) res.write(`${JSON.stringify(v)}\n`);
    };
    line({ message: sent });
    if (b === undefined) {
      failed("claude-missing");
      saveCheck(home, { ok: false, at: new Date().toISOString(), code: "claude-missing" });
      line({ error: "Claude Code is not installed on this PC", code: "claude-missing" });
      return res.end(), true;
    }
    const abort = new AbortController();
    res.on("close", () => {
      if (!res.writableFinished) abort.abort();
    });
    const cwd = folder();
    const resume = sessionOf(home, thread);
    // The files go as paths: Claude reads them with its own tools, and a read outside the folder asks the person first.
    const prompt = found.uploads.length === 0 ? text : `${text}\n\nAttached files (read them with your Read tool):\n${found.uploads.map((u) => `- ${u.path}`).join("\n")}`;
    const run = mode ?? "default";
    void record({ phase: "start", purpose: "chat", thread, mode: run });
    const live = liveActivity(line);
    const runSession = resume ?? `headless-${thread}`;
    const out = await runClaude({ bin: b, args: runArgs({ prompt, resume, mode, mcpConfig: mcpFor(cwd, run, runSession), appendSystem: CHAT_SYSTEM }), cwd, env: runEnv(env, home), signal: abort.signal, limitMs: deps.limitMs, silenceMs: deps.silenceMs, paused: () => cardOpen(home, runSession), onEvent: (e) => e.kind === "delta" && line({ delta: e.text }), onLine: live }, free);
    void record({ phase: "end", purpose: "chat", thread, mode: run, ...(out.ok ? {} : { code: out.code }) });
    if (out.sessionId !== undefined && out.sessionId !== resume) saveSession(home, thread, out.sessionId);
    log("chat.claude.reply", thread, { message: id, ok: out.ok, ...(out.ok ? { length: out.text.length } : { code: out.code }) });
    // The health part `model` reads the last check: a reply proves Claude answers, a sign-in, install or limit fault that it does not.
    if (out.ok && out.text !== "") saveCheck(home, { ok: true, at: new Date().toISOString() });
    else if (!out.ok && (out.code === "claude-signin" || out.code === "claude-missing" || out.code === "claude-limit")) saveCheck(home, { ok: false, at: new Date().toISOString(), code: out.code });
    if (out.ok && out.text !== "") {
      for (const code of Object.values(FAIL_PROBLEM)) clearProblem(code, "claude");
      line({ reply: appendOutbox(home, session, id, out.text.slice(0, MAX_TEXT)) });
    } else if (out.ok) line({ error: "Claude answered with no words", code: "claude-failed" });
    else {
      failed(out.code);
      // What arrived before a stop, the silence limit or a crash is kept in the thread, marked as cut off; the page offers
      // Continue, which resumes the same Claude session (P6-163, audit item 2.1).
      if (out.text.trim() !== "" && out.code !== "claude-busy") line({ reply: appendOutbox(home, session, id, out.text.trim().slice(0, MAX_TEXT), { cut: true }) });
      // A resume that Claude could not find starts a new conversation next time instead of failing for ever.
      if (out.code === "claude-failed" && resume !== undefined && /no conversation found|session.*not found/i.test(out.error)) saveSession(home, thread, undefined);
      line({ error: out.error, code: out.code });
    }
    res.end();
    return true;
  }
}

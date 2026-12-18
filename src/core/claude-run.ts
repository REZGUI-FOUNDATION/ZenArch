// The process part of headless Claude (claude-headless.ts has the pure part and the doc citations). One process per message:
// spawned with an argument list, no shell, windowsHide, in the chat's folder; stdout read line by line as stream-json; the
// Stop button and the silence limit end the whole process tree. A cap on runs at once (1 by default: a weak PC).
import { spawn, spawnSync } from "node:child_process";
import { createInterface } from "node:readline";
import { z } from "zod";
import { failureOf, failureText, parseLine } from "./claude-headless.ts";
import type { ClaudeBin, FailCode, RunEvent } from "./claude-headless.ts";
import { defineEvent } from "./events.ts";

/** One headless run starting or ending (rule 14: event bus, audit, journal through recordSignal). No text, no path. */
export const CLAUDE_RUN = defineEvent("claude.run", z.object({
  phase: z.enum(["start", "end"]), purpose: z.enum(["chat", "check", "plan"]), thread: z.string().max(64), mode: z.string().max(40), code: z.string().max(40).optional(),
}));

/**
 * A run is ended when it prints no stdout line for this long (P6-163, audit 18/12/2026 item 1.2). Any stream-json line counts,
 * a subagent's too, so a long piece of work that keeps printing goes on. The clock stands still while the run waits on a
 * permission card (`paused`).
 */
export const SILENCE_MS = 5 * 60_000;
/** And in any case after this long from the start (the ceiling), cards included. */
export const RUN_LIMIT_MS = 60 * 60_000;
/** The silence clock is looked at this often (a small part of the silence limit in tests). */
const tickOf = (silence: number): number => Math.min(5000, Math.max(20, Math.floor(silence / 4)));
/** Runs at once, for the whole server. */
export const MAX_RUNS = 1;
const MAX_STDERR = 4000;

export interface RunInput {
  bin: ClaudeBin;
  args: string[];
  cwd: string;
  env: Record<string, string>;
  signal?: AbortSignal | undefined;
  /** The ceiling from the start (RUN_LIMIT_MS by default). */
  limitMs?: number | undefined;
  /** The longest time with no stdout line (SILENCE_MS by default). */
  silenceMs?: number | undefined;
  /** True while the run waits on the person (a permission card is open): the silence clock does not run. */
  paused?: (() => boolean) | undefined;
  onEvent?: ((e: RunEvent) => void) | undefined;
  /** Every stdout line as it came, for what Claude is doing now (claude-activity.ts). */
  onLine?: ((line: string) => void) | undefined;
}

export type RunOutcome =
  | { ok: true; text: string; sessionId?: string | undefined }
  | { ok: false; code: FailCode; error: string; text: string; sessionId?: string | undefined };

let running = 0;
/** Runs now, for the health of the server and the tests. */
export const runsNow = (): number => running;

/** End a process and every process it started. Windows has no process groups here: taskkill /T does it. */
export function killTree(pid: number | undefined): void {
  if (pid === undefined) return;
  try {
    if (process.platform === "win32") spawnSync("taskkill", ["/pid", String(pid), "/t", "/f"], { stdio: "ignore", windowsHide: true });
    else process.kill(-pid, "SIGTERM");
  } catch {
    // silent: the process ended already
  }
}

/** Run once. Never throws: a run that cannot start, fails, is stopped or is too slow is an outcome with its code. */
export async function runClaude(input: RunInput, max = MAX_RUNS): Promise<RunOutcome> {
  if (running >= max) return { ok: false, code: "claude-failed", error: "another Claude reply is still running", text: "" };
  running++;
  try {
    return await once(input);
  } finally {
    running--;
  }
}

function once(input: RunInput): Promise<RunOutcome> {
  return new Promise((resolve) => {
    let text = "";
    let deltas = false;
    let sessionId: string | undefined;
    let result: Extract<RunEvent, { kind: "result" }> | undefined;
    const retries: string[] = [];
    let stderr = "";
    let spawnError: string | undefined;
    let ended: "stopped" | "slow" | undefined;
    if (input.signal?.aborted === true) return resolve({ ok: false, code: "stopped", error: "stopped", text: "" });
    const child = spawn(input.bin.program, [...input.bin.prefix, ...input.args], { cwd: input.cwd, env: input.env, shell: false, windowsHide: true, stdio: ["ignore", "pipe", "pipe"], detached: process.platform !== "win32" });
    const stop = (why: "stopped" | "slow"): void => {
      if (ended !== undefined) return;
      ended = why;
      killTree(child.pid);
    };
    const onAbort = (): void => stop("stopped");
    input.signal?.addEventListener("abort", onAbort, { once: true });
    const timer = setTimeout(() => stop("slow"), input.limitMs ?? RUN_LIMIT_MS);
    const silence = input.silenceMs ?? SILENCE_MS;
    let heard = Date.now();
    const quiet = setInterval(() => {
      if (input.paused?.() === true) heard = Date.now();
      else if (Date.now() - heard >= silence) stop("slow");
    }, tickOf(silence));
    child.on("error", (e: NodeJS.ErrnoException) => {
      spawnError = e.code ?? "error";
    });
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (d: string) => {
      if (stderr.length < MAX_STDERR) stderr = (stderr + d).slice(0, MAX_STDERR);
    });
    const lines = createInterface({ input: child.stdout, crlfDelay: Infinity });
    lines.on("line", (line) => {
      heard = Date.now();
      input.onLine?.(line);
      const e = parseLine(line);
      if (e === undefined) return;
      const add = (piece: string): void => {
        text += piece;
        input.onEvent?.({ kind: "delta", text: piece });
      };
      if (e.kind === "init") sessionId = e.sessionId;
      else if (e.kind === "delta") {
        deltas = true;
        return add(e.text);
      } else if (e.kind === "text") {
        // With partial messages the deltas carried this text already; without them the whole message is the piece.
        if (!deltas) add(e.text);
        return;
      } else if (e.kind === "tool") {
        // A new assistant message after a tool starts a new paragraph of the reply.
        if (text !== "" && !text.endsWith("\n\n")) add("\n\n");
      } else if (e.kind === "retry") retries.push(e.error);
      else {
        result = e;
        if (e.sessionId !== undefined) sessionId = e.sessionId;
      }
      input.onEvent?.(e);
    });
    child.on("close", (exitCode) => {
      clearTimeout(timer);
      clearInterval(quiet);
      input.signal?.removeEventListener("abort", onAbort);
      const sid = sessionId === undefined ? {} : { sessionId };
      if (ended === "stopped") return resolve({ ok: false, code: "stopped", error: "stopped", text, ...sid });
      if (ended === "slow") return resolve({ ok: false, code: "claude-slow", error: "Claude printed nothing for too long, or worked past the longest time", text, ...sid });
      const code = failureOf({ result, retries, exitCode, stderr, spawnError });
      if (code === undefined) {
        const final = result?.text !== undefined && result.text.trim() !== "" && text.trim() === "" ? result.text : text;
        return resolve({ ok: true, text: final.trim(), ...sid });
      }
      resolve({ ok: false, code, error: spawnError !== undefined ? `Claude Code could not be started (${spawnError})` : failureText(result?.text ?? "", stderr), text, ...sid });
    });
  });
}

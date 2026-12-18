// Planning through Claude (board trial 18/12/2026: Plans said "No model is connected" while Claude was the assistant).
// When the assistant is Claude, the plan is written by one headless run of the person's own Claude Code (board amendment
// of rule 4, 18/12/2026; claude-headless.ts): no tool, one turn, no session kept. Only when Claude Code cannot be found
// and a channel chat session proved it answers (chat-ready.ts) does the request go to that interactive session through its
// inbox, written to a file in the ZenArch home, and the session answers with `zenarch_reply`. Never the Agent SDK.
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import path from "node:path";
import { AuditLog } from "./audit.ts";
import { appendInbox, isLive, readMessages } from "./chat.ts";
import { readySession } from "./chat-ready.ts";
import { GatewayError } from "./local-model-client.ts";
import type { ChatTurn } from "./local-model-client.ts";
import { readSettings } from "./local-model.ts";
import { connectedModel } from "./planner.ts";
import type { Complete } from "./planner.ts";
import { resolveInside } from "./paths.ts";
import { findClaude, runArgs, runEnv } from "./claude-headless.ts";
import type { ClaudeBin, FailCode } from "./claude-headless.ts";
import { runClaude } from "./claude-run.ts";
import type { ErrorCode } from "./local-model-client.ts";

/** How long a plan waits for the session's answer. */
export const PLAN_WAIT_MS = 3 * 60_000;
const POLL_MS = 500;

export interface SessionOptions {
  timeoutMs?: number;
  pollMs?: number;
  now?: () => number;
  sleep?: (ms: number) => Promise<void>;
}

const delay = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** The request as a Markdown file for the session to read. */
export function requestText(turns: readonly ChatTurn[], tag: string): string {
  const body = turns.map((t) => `## ${t.role}\n\n${t.content}`).join("\n\n");
  return `# ZenArch planning request ${tag}\n\nYou are asked to write a plan. Follow the system part below. Answer with ONE call of the zenarch_reply tool (chat_id of the channel message) whose text starts with "${tag}:" and then the JSON object only, with no other words.\n\n${body}\n`;
}

/** Send the turns to `session` and wait for its answer (the text after the tag). Throws GatewayError: unreachable, slow or stopped. */
export function sessionComplete(home: string, session: string, signal?: AbortSignal, o: SessionOptions = {}): Complete {
  const now = o.now ?? Date.now;
  const sleep = o.sleep ?? delay;
  return async (turns) => {
    if (!isLive(home, session)) throw new GatewayError("unreachable", "the Claude chat session ended");
    const tag = `PLAN-${randomUUID().slice(0, 8)}`;
    const dir = resolveInside(home, "plan-requests");
    mkdirSync(dir, { recursive: true, mode: 0o700 });
    const file = path.join(dir, `${tag}.md`);
    writeFileSync(file, requestText(turns, tag), { mode: 0o600 });
    const text = `ZenArch planning request ${tag}. Read ${file} and answer as it says: one zenarch_reply call, text starting with "${tag}:" and then the JSON object only.`;
    const sent = appendInbox(home, session, text);
    new AuditLog(home).append({ actor: "board", action: "plan.ask-session", target: session, detail: { message: sent.id, length: text.length } });
    const until = now() + (o.timeoutMs ?? PLAN_WAIT_MS);
    const prefix = `${tag}:`;
    for (;;) {
      const hit = readMessages(home, session, 400).find((m) => m.dir === "out" && m.from === undefined && m.at >= sent.at && m.text.trimStart().startsWith(prefix));
      if (hit !== undefined) return hit.text.trimStart().slice(prefix.length).trim();
      if (signal?.aborted === true) throw new GatewayError("stopped", "planning was stopped");
      if (!isLive(home, session)) throw new GatewayError("unreachable", "the Claude chat session ended");
      if (now() >= until) throw new GatewayError("slow", "the Claude chat did not answer in time");
      await sleep(o.pollMs ?? POLL_MS);
    }
  };
}

/** A failed headless run in the words of the planner (planner.ts shows them with its own codes). */
const PLAN_ERROR: Readonly<Record<FailCode, ErrorCode>> = {
  "claude-missing": "no-model", "claude-signin": "key-refused", "claude-limit": "quota", "claude-failed": "gateway-error", "claude-slow": "slow", stopped: "stopped", "claude-busy": "gateway-error",
};

/** One headless run per call: the system turn is appended to Claude Code's own prompt, the rest is the prompt. */
export function headlessComplete(home: string, bin: ClaudeBin, signal?: AbortSignal, env: NodeJS.ProcessEnv = process.env, limitMs = PLAN_WAIT_MS): Complete {
  return async (turns) => {
    const words = (c: ChatTurn["content"]): string => (typeof c === "string" ? c : c.map((p) => (p.type === "text" ? p.text : "")).join(""));
    const system = turns.filter((t) => t.role === "system").map((t) => words(t.content)).join("\n\n");
    const rest = turns.filter((t) => t.role !== "system");
    const prompt = rest.length === 1 ? words(rest[0]!.content) : rest.map((t) => `## ${t.role}\n\n${words(t.content)}`).join("\n\n");
    const out = await runClaude({ bin, args: runArgs({ prompt, appendSystem: system, tools: "", maxTurns: 1, noPersist: true }), cwd: homedir(), env: runEnv(env, home), signal, limitMs }, "plan");
    if (!out.ok) throw new GatewayError(PLAN_ERROR[out.code], out.error);
    if (out.text === "") throw new GatewayError("empty", "Claude answered with no words");
    return out.text;
  };
}

/** Who writes the plan: headless Claude when Claude is the assistant and Claude Code is installed; else a ready channel chat;
 * else the connected local gateway. With none, connectedModel throws "no-model" and the screen shows the connect button. */
export function planComplete(home: string, signal?: AbortSignal, o: SessionOptions & { bin?: () => ClaudeBin | undefined } = {}): Complete {
  const s = readSettings(home);
  if (s.choice === "claude") {
    const bin = (o.bin ?? (() => findClaude({ env: process.env, home: homedir(), platform: process.platform })))();
    if (bin !== undefined) return headlessComplete(home, bin, signal);
    const session = readySession(home, (o.now ?? Date.now)());
    if (session !== undefined) return sessionComplete(home, session, signal, o);
  }
  return connectedModel(home, signal);
}

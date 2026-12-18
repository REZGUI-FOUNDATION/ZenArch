// Planning through a Claude chat (board trial 18/12/2026: Plans said "No model is connected" while Claude was the assistant).
// When the assistant is Claude and a chat session proved it answers (chat-ready.ts), the planning request goes to that
// interactive session through its inbox, the same channel path as the cockpit chat, and the session answers with
// `zenarch_reply`. This is the person's own interactive Claude Code, never `claude -p` or the Agent SDK (rule 4).
// The request is longer than a chat message, so it is written to a file in the ZenArch home and the message names it.
import { randomUUID } from "node:crypto";
import { mkdirSync, writeFileSync } from "node:fs";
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

/** Who writes the plan: a ready Claude chat when Claude is the assistant, else the connected local gateway. With no
 * chat that answers and no gateway, connectedModel throws "no-model" and the screen shows the connect button. */
export function planComplete(home: string, signal?: AbortSignal, o: SessionOptions = {}): Complete {
  const s = readSettings(home);
  if (s.choice === "claude") {
    const session = readySession(home, (o.now ?? Date.now)());
    if (session !== undefined) return sessionComplete(home, session, signal, o);
  }
  return connectedModel(home, signal);
}

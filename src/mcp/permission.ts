// The permission tool of headless Claude runs (board amendment of rule 4, 18/12/2026). A run has no terminal, so Claude Code
// sends each permission request to the MCP tool named by `--permission-prompt-tool` (docs: https://code.claude.com/docs/en/cli-reference,
// and https://code.claude.com/docs/en/errors "Permission prompt tool returned an invalid result": answer with ONE text block
// whose text is {"behavior":"allow"} or {"behavior":"deny","message":"..."}, and no structuredContent).
// The request takes the same road as the decision hook (docs/decisions.md): the policy engine first (a choice of the human
// allows, the deny lists refuse), else a decision card in the cockpit, and only an answer signed by the server counts.
// Unlike the hook there is no native prompt to fall back to, so no answer in time is a deny, never an allow.
// The input fields are tool_name, input and tool_use_id [TO VERIFY: no doc page lists them; `tool_input` is read too].
import { randomUUID } from "node:crypto";
import { existsSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { engineAnswer, logRefused, pendingRequest, verifiedOutput, writePending } from "../sensors/decide.mjs";
import { readKey } from "../sensors/answer-mac.mjs";
import { appendInbox } from "../sensors/policy-inbox.mjs";
import { LONGEST_WAIT_MS } from "../core/decisions-clean.ts";
import type { ActionTool, ToolSet } from "./protocol.ts";

export const PERMISSION_TOOL_NAME = "zenarch_permission";
const MAX_MESSAGE = 500;

export interface PermissionContext {
  home: string;
  /** The folder of the run, its permission mode and its session or thread, from the run's environment. */
  cwd: string;
  mode: string;
  session: string;
  waitMs?: number;
  pollMs?: number;
}

export type Answer = { behavior: "allow" } | { behavior: "deny"; message: string };

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

/** The context from the environment the run gave this process (claude-headless.ts permissionConfig). */
export function contextFromEnv(home: string, env: NodeJS.ProcessEnv = process.env): PermissionContext {
  return { home, cwd: env["ZENARCH_RUN_CWD"] ?? process.cwd(), mode: env["ZENARCH_RUN_MODE"] ?? "default", session: env["ZENARCH_RUN_SESSION"] ?? "headless" };
}

/** Decide one request: the engine, else the card and its signed answer. Never throws: any failure is a deny. */
export async function decide(ctx: PermissionContext, args: Record<string, unknown>): Promise<Answer> {
  const tool = typeof args["tool_name"] === "string" ? args["tool_name"] : "unknown";
  const input = args["input"] ?? args["tool_input"] ?? {};
  if (tool === "AskUserQuestion") return { behavior: "deny", message: "ZenArch: ask the person in your reply text instead; the cockpit chat has no question form." };
  const payload = JSON.stringify({ hook_event_name: "PermissionRequest", session_id: ctx.session, cwd: ctx.cwd, permission_mode: ctx.mode, tool_name: tool, tool_input: input });
  try {
    const engine = engineAnswer(payload, ctx.home);
    if (engine !== undefined) {
      try {
        if (engine.entry !== undefined) appendInbox(ctx.home, engine.entry);
      } catch {
        // silent: the engine's answer still holds; only its inbox line is lost
      }
      const d = engine.output.hookSpecificOutput.decision;
      return d.behavior === "allow" ? { behavior: "allow" } : { behavior: "deny", message: d.message ?? "ZenArch: refused by the policy" };
    }
    const wait = Math.min(ctx.waitMs ?? LONGEST_WAIT_MS, LONGEST_WAIT_MS);
    const id = randomUUID();
    const record = pendingRequest(payload, id, new Date(), wait);
    if (record === undefined) return { behavior: "deny", message: "ZenArch: the request could not be read" };
    record.pid = process.pid;
    const pending = path.join(ctx.home, "decisions", "pending", `${id}.json`);
    const answer = path.join(ctx.home, "decisions", "answers", `${id}.json`);
    writePending(ctx.home, record);
    const done = (a: Answer): Answer => {
      for (const f of [pending, answer]) rmSync(f, { force: true });
      return a;
    };
    const deadline = Date.now() + wait;
    for (;;) {
      if (!existsSync(pending)) return done({ behavior: "deny", message: "ZenArch: this request is over" });
      if (existsSync(answer)) {
        const r = verifiedOutput(readFileSync(answer, "utf8"), id, readKey(ctx.home));
        if (r.reason !== undefined) {
          logRefused(ctx.home, id, r.reason);
          return done({ behavior: "deny", message: "ZenArch: the answer was not signed by the cockpit" });
        }
        const d = r.output.hookSpecificOutput.decision;
        return done(d.behavior === "allow" ? { behavior: "allow" } : { behavior: "deny", message: (d.message ?? "The person said no in ZenArch.").slice(0, MAX_MESSAGE) });
      }
      if (Date.now() >= deadline) return done({ behavior: "deny", message: "ZenArch: nobody answered in the cockpit in time, so this was not run. Say what you wanted to do in your reply." });
      await sleep(ctx.pollMs ?? 250);
    }
  } catch {
    // silent: no terminal to fall back to: a request ZenArch cannot handle is refused, and Claude is told
    return { behavior: "deny", message: "ZenArch could not ask the person, so this was not run" };
  }
}

/** The tool set of `zenarch mcp --permission`: one write tool, nothing else. */
export function permissionTools(ctx: PermissionContext, version: string): ToolSet {
  const tool: ActionTool = {
    name: PERMISSION_TOOL_NAME,
    title: "Ask the person in ZenArch",
    description: "Used by Claude Code as its --permission-prompt-tool in a ZenArch chat run. Not for direct use.",
    inputSchema: { type: "object", properties: { tool_name: { type: "string" }, input: { type: "object" }, tool_use_id: { type: "string" } }, required: ["tool_name"] },
    annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: false },
    run: async (args) => JSON.stringify(await decide(ctx, args)),
  };
  return { version, tools: [], actions: [tool], instructions: "Claude Code calls this tool for each permission request of a ZenArch chat run; the person answers in the ZenArch cockpit. Do not call it yourself." };
}

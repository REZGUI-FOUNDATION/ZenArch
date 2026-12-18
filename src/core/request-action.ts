// requestAction (P3-004, P3-040): the one path down for every action, whoever asks. The envelope is checked
// (actions.ts), then `action.request` goes on the event bus (bail: a guard may refuse, never allow), then the
// limits of a bot (bot-limits.ts: refuse, never allow), then the policy engine decides, then the audit log takes
// one line, and only after an allow does the core handler run.
// A refused action writes nothing but its audit line. Damaged policy settings refuse: nothing is guessed.
// An ask from the human's own request is the human's answer; an ask from any other source stops the action
// (board answer Q11 of phase 3: the human allows the kind in the autonomy rules or acts from the browser).
import { z } from "zod";
import { checkEnvelope } from "./actions.ts";
import type { ActionEnvelope, ActionKind } from "./actions.ts";
import { AuditLog } from "./audit.ts";
import { readTrustedProjects } from "./autonomy-store.ts";
import type { Source } from "./control.ts";
import { delegateChild } from "./delegate.ts";
import { withBotLimits } from "./bot-limits.ts";
import { defineEvent, EventBus } from "./events.ts";
import { handoffHandler } from "./handoff.ts";
import { askHandler } from "./ask.ts";
import { auditOf, decideRepoAct } from "./repo-act.ts";
import { decideRepair } from "./repair/levels.ts";
import { decideShare } from "./repair/share-policy.ts";
import { reportHandler } from "./report.ts";
import { createTask, editTask, moveTask, readTasks } from "./tasks.ts";
import { reviewTask } from "./send-back.ts";
import { rootOf, treeApproved } from "./tree-approvals.ts";
import { releaseLock, takeLock } from "../sensors/locks.mjs";
import { evaluate } from "../sensors/policy-engine.mjs";
import type { PolicyDecision } from "../sensors/policy-engine.mjs";
import { loadPolicySettings } from "../sensors/policy-settings.mjs";
import { classify } from "../sensors/risk.mjs";

/** The bus payload: what is asked, never the parameter values (a report can be 64 KiB). */
export const ACTION_REQUEST = defineEvent("action.request", z.object({
  kind: z.string(), target: z.string(), source: z.object({ kind: z.string(), id: z.string().optional() }), fields: z.array(z.string()),
}));
/** What a bus guard returns to refuse; undefined lets the next guard decide. */
export interface GuardRefusal { refuse: string }

export type Handler = (home: string, action: ActionEnvelope, now: Date) => unknown;
export type ActionOutcome =
  | { outcome: "done"; rule: string; result: unknown }
  | { outcome: "refused" | "asks"; rule: string; why: string }
  | { outcome: "failed"; rule: string; why: string };

export interface ActionContext { home: string; bus?: EventBus; now?: Date; handlers?: Partial<Record<ActionKind, Handler>> }

const holder = (s: Source): string => (s.id ?? s.kind).replace(/^session:/, "");

/** The core handlers. A kind with no handler is refused before the bus (`ctx.handlers` may leave one out). */
export const HANDLERS: Partial<Record<ActionKind, Handler>> = {
  "task.create": (home, a, now) => {
    const { status, ...fields } = a.params;
    return createTask(home, a.source, fields, status === "ready" ? { status: "ready" } : {}, now);
  },
  "task.edit": (home, a, now) => editTask(home, a.source, a.target, a.params, now),
  "task.move": (home, a, now) => moveTask(home, a.source, a.target, a.params["status"], now),
  "task.handoff": handoffHandler,
  "task.report": reportHandler,
  "task.ask": askHandler,
  "task.delegate": delegateChild,
  "task.review": (home, a, now) => reviewTask(home, a.source, { task: a.target, verdict: a.params["verdict"], reasons: a.params["reasons"] }, now),
  "lock.take": (home, a, now) => {
    const got = takeLock(home, a.target, holder(a.source), now);
    if (!got.ok) throw new Error("another session holds this file");
    return got.lock;
  },
  "lock.release": (home, a) => {
    if (!releaseLock(home, a.target, a.source.kind === "human" ? undefined : holder(a.source))) throw new Error("no lock of yours on this file");
    return true;
  },
};

const actorOf = (s: unknown): string => {
  const o = (typeof s === "object" && s !== null ? s : {}) as Record<string, unknown>;
  const kind = typeof o["kind"] === "string" ? o["kind"].slice(0, 20) : "unknown";
  return typeof o["id"] === "string" ? `${kind}:${o["id"].slice(0, 200)}` : kind;
};

// The project of a task action, for the autonomy rules and the trusted list.
function projectOf(home: string, a: ActionEnvelope): string | undefined {
  if (a.kind === "task.create") return typeof a.params["project"] === "string" ? a.params["project"] : undefined;
  if (!a.kind.startsWith("task.")) return undefined;
  return readTasks(home).tasks.find((t) => t.id === a.target)?.project;
}

function decide(home: string, a: ActionEnvelope, now: Date): PolicyDecision {
  if (a.kind === "repair.run") return decideRepair(home, a, now);
  if (a.kind === "repair.share") return decideShare(home, a);
  if (a.kind === "repo.act") return decideRepoAct(home, a);
  const loaded = loadPolicySettings(home);
  if (loaded.damaged.length > 0) return { decision: "deny", level: "L4", kind: "call-mcp-tool", rule: "settings", why: `Refused: the ${loaded.damaged.join(", ")} settings are damaged.` };
  const project = projectOf(home, a);
  const trusted = project !== undefined && readTrustedProjects(home).includes(project);
  const input = a.kind.startsWith("lock.") ? { path: a.target } : { task: a.target, ...a.params };
  const tool = `mcp__zenarch__${a.kind.replace(".", "_")}`;
  return withBotLimits(home, a.source, classify({ tool, input }), () =>
    evaluate({ source: a.source.kind, ...(a.source.id === undefined ? {} : { agent: a.source.id }), ...(project === undefined ? {} : { project }), trusted, mode: "normal", tool, input, data: home }, loaded.settings));
}

/** Ask ZenArch to do one action. Never throws for a refusal or a failed handler; the outcome says what happened. */
export async function requestAction(input: unknown, ctx: ActionContext): Promise<ActionOutcome> {
  const { home } = ctx;
  const now = ctx.now ?? new Date();
  const audit = new AuditLog(home);
  const o = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const write = (action: string, target: unknown, detail: Record<string, unknown>, actor = actorOf(o["source"])) =>
    audit.append({ actor, action, target: typeof target === "string" && target !== "" ? target.slice(0, 1000) : String(o["kind"] ?? "action").slice(0, 40), detail }, { at: now });

  const env = checkEnvelope(input);
  if ("error" in env) {
    write("action.deny", o["target"], { kind: typeof o["kind"] === "string" ? o["kind"].slice(0, 40) : null, rule: "params", why: env.error });
    return { outcome: "refused", rule: "params", why: env.error };
  }
  const base = { kind: env.kind, source: env.source };
  const handler = (ctx.handlers ?? HANDLERS)[env.kind];
  if (handler === undefined) {
    const why = `the action ${env.kind} is not available yet`;
    write("action.deny", env.target, { ...base, rule: "no-handler", why });
    return { outcome: "refused", rule: "no-handler", why };
  }

  let verdict: { decision: "allow" | "ask" | "deny"; rule: string; why: string; level?: string };
  try {
    const bus = ctx.bus ?? new EventBus();
    const refusal = await bus.bail<z.infer<typeof ACTION_REQUEST.schema>, GuardRefusal>(ACTION_REQUEST, { kind: env.kind, target: env.target, source: env.source, fields: Object.keys(env.params) });
    verdict = refusal !== undefined ? { decision: "deny", rule: "guard", why: `Refused: ${String(refusal.refuse).slice(0, 300)}.` } : decide(home, env, now);
  } catch {
    verdict = { decision: "deny", rule: "error", why: "Refused: the policy check failed." };
  }
  // Board Q7: an agent's first child task in a tree asks the human, whatever the autonomy rules say (P7-014).
  if (verdict.decision === "allow" && env.kind === "task.delegate" && env.source.kind !== "human" && !treeApproved(home, rootOf(home, env.target))) {
    verdict = { decision: "ask", rule: "tree", why: "The first child task of this tree waits for the human to approve the tree." };
  }
  if (verdict.decision === "ask" && env.source.kind === "human") verdict = { ...verdict, decision: "allow", why: `${verdict.why} The human asked for it.` };

  const detail = { ...base, ...(env.kind === "repo.act" ? auditOf(env) : {}), rule: verdict.rule, why: verdict.why, ...(verdict.level === undefined ? {} : { level: verdict.level }) };
  if (verdict.decision !== "allow") {
    write(`action.${verdict.decision}`, env.target, detail);
    return { outcome: verdict.decision === "ask" ? "asks" : "refused", rule: verdict.rule, why: verdict.why };
  }
  // Audit first: when the audit log refuses the line, the handler does not run.
  write("action.allow", env.target, detail);
  try {
    return { outcome: "done", rule: verdict.rule, result: await handler(home, env, now) };
  } catch (error) {
    const why = error instanceof Error ? error.message.slice(0, 300) : "the action failed";
    try {
      write("action.fail", env.target, { ...base, why });
    } catch {
      // silent: the failure stands even when the audit log cannot take the second line.
    }
    return { outcome: "failed", rule: verdict.rule, why };
  }
}

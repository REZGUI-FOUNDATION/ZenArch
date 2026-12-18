// The planning request (P7-090, P7-092): the goal, the handbook page on plans and what ZenArch knows go to the
// person's own connected model through the loopback client (the same path as the cockpit chat, never a new one).
// The answer is parsed (a fenced block is fine), checked against the plan schema, and asked again once with
// the errors. Then the code ZEN-PLAN-01 speaks. ZenArch bundles no model: no model connected is a plain error.
import { describeRule, readBudgets } from "./budget-store.ts";
import { theHandbook } from "./handbook.ts";
import { chatCompletion, codeOf, GatewayError, listModels } from "./local-model-client.ts";
import type { ChatTurn } from "./local-model-client.ts";
import { readKey, readSettings } from "./local-model.ts";
import { chooseModel } from "./model-choice.ts";
import { parsePlan } from "./plan.ts";
import type { Plan } from "./plan.ts";
import { clearProblem, reportProblem } from "./problem-log.ts";
import { gateTurns } from "./send-gate.ts";
import { DESTINATIONS } from "./sensitivity.ts";
import { readLeadCap } from "./limits.ts";
import { readTeams } from "./teams.ts";
import { readTools } from "./tool-store.ts";

export const PLAN_CODE = "ZEN-PLAN-01";
const MAX_FACT_ROWS = 40;

/** What the model is told about this ZenArch: counts and names only. */
export interface PlanFacts { agents: { id: string; name: string; mayLead: boolean }[]; teams: { id: string; name: string; members: number }[]; tools: string[]; leadCap: number; budgets: string[] }
/** A register row as the planner needs it. The server passes the register view. */
export interface RegisterLine { id: string; name: string; mayLead: boolean; ended?: boolean }

export function planFacts(home: string, register: readonly RegisterLine[]): PlanFacts {
  const teams = readTeams(home);
  return {
    agents: register.filter((r) => r.ended !== true).slice(0, MAX_FACT_ROWS).map((r) => ({ id: r.id, name: r.name, mayLead: r.mayLead })),
    teams: Object.entries(teams).slice(0, MAX_FACT_ROWS).map(([id, t]) => ({ id, name: t.name, members: t.members.length })),
    tools: Object.keys(readTools(home).addresses).slice(0, MAX_FACT_ROWS),
    leadCap: readLeadCap(home),
    budgets: readBudgets(home).slice(0, MAX_FACT_ROWS).map(describeRule),
  };
}

/** The ids a step's `who.id` may name. */
export const knownIds = (f: PlanFacts): { ids: ReadonlySet<string> } => ({ ids: new Set([...f.agents.map((a) => a.id), ...f.teams.map((t) => t.id)]) });

/** The handbook page on plans, whole. Empty when the handbook is missing. */
export function plansPage(): string {
  return theHandbook().filter((p) => p.page === "plans").map((p) => `## ${p.heading}\n${p.text}`).join("\n");
}

export function planningTurns(goal: string, facts: PlanFacts, page: string = plansPage()): ChatTurn[] {
  const lines = [
    `Lead cap: ${facts.leadCap} lead(s) at once.`,
    `Agents: ${facts.agents.length === 0 ? "none known" : facts.agents.map((a) => `${a.id} (${a.name}${a.mayLead ? ", may lead" : ""})`).join("; ")}.`,
    `Teams: ${facts.teams.length === 0 ? "none" : facts.teams.map((t) => `${t.id} (${t.name}, ${t.members} members)`).join("; ")}.`,
    `Tools found: ${facts.tools.length === 0 ? "none" : facts.tools.join(", ")}.`,
    `Budgets: ${facts.budgets.length === 0 ? "none set" : facts.budgets.join("; ")}.`,
  ];
  const system = [
    "You write a plan for the goal the user gives. Answer with ONE JSON object only: { \"goal\": string, \"steps\": [ { \"id\", \"title\", \"role\", \"who\": { \"kind\", \"id\"? }, \"after\": [ids], \"check\": { \"kind\", \"detail\" }, \"limits\": { \"minutes\", \"attempts\" } } ] }. No other text.",
    "Write every title and check detail in the language of the goal (an Arabic goal gets Arabic steps); keep ids, roles, kinds, paths and commands as they are.",
    "Use who.kind \"any\" when you do not know a fitting agent. Never invent an agent id: use only the ids below.",
    page, "What ZenArch knows:", ...lines,
  ].join("\n");
  return [{ role: "system", content: system }, { role: "user", content: goal }];
}

/** The first JSON object in a model answer, from a fenced block or the first brace to the last. Pure. */
export function jsonOf(text: string): unknown {
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(text);
  const body = fenced?.[1] ?? text;
  const a = body.indexOf("{");
  const b = body.lastIndexOf("}");
  if (a < 0 || b <= a) throw new Error("no JSON object in the answer");
  return JSON.parse(body.slice(a, b + 1)) as unknown;
}

export type Complete = (turns: ChatTurn[]) => Promise<string>;
export type PlanResult = { plan: Plan; facts: PlanFacts } | { error: string; code: string; connect?: true };

/** The model the person connected, called through the shared client. Throws GatewayError("no-model") when none is on. */
export function connectedModel(home: string, signal?: AbortSignal): Complete {
  return async (turns) => {
    const s = readSettings(home).local;
    if (!s.enabled || s.endpoint === "") throw new GatewayError("no-model", "no model is connected");
    const key = readKey(home);
    const model = s.model !== "" ? s.model : chooseModel(await listModels(s.endpoint, key));
    if (model === undefined) throw new GatewayError("no-model", "the gateway lists no model to use");
    return chatCompletion({ endpoint: s.endpoint, key, model, messages: turns, onDelta: () => undefined, ...(signal === undefined ? {} : { signal }) });
  };
}

/**
 * Ask for a plan. One retry with the errors, then ZEN-PLAN-01. The request passes the send gate (P4-030) like
 * the assistant's: a held goal is not sent. A model that is not connected gives `connect: true`.
 */
export async function planGoal(home: string, goal: string, o: { facts: PlanFacts; complete?: Complete; page?: string }): Promise<PlanResult> {
  const complete = o.complete ?? connectedModel(home);
  const gated = gateTurns(planningTurns(goal, o.facts, o.page), DESTINATIONS["local-model"]!);
  if (gated.held.length > 0) return { error: "the goal or the facts hold protected data, so nothing was sent to the model", code: "held" };
  const known = knownIds(o.facts);
  const turns: ChatTurn[] = gated.turns;
  let errors: string[] = [];
  for (let attempt = 0; attempt < 2; attempt++) {
    let answer: string;
    try {
      answer = await complete(turns);
    } catch (e) {
      const code = codeOf(e);
      return { error: e instanceof Error ? e.message.slice(0, 200) : "the model did not answer", code, ...(code === "no-model" ? { connect: true as const } : {}) };
    }
    try {
      const r = parsePlan(jsonOf(answer), known);
      if ("plan" in r) {
        clearProblem(PLAN_CODE);
        return { plan: r.plan, facts: o.facts };
      }
      errors = r.errors;
    } catch (e) {
      errors = [e instanceof Error ? e.message.slice(0, 200) : "the answer is not JSON"];
    }
    turns.push({ role: "assistant", content: answer.slice(0, 8000) }, { role: "user", content: `That plan was refused:\n- ${errors.join("\n- ")}\nAnswer again with the whole corrected JSON object only.` });
  }
  reportProblem(PLAN_CODE, { detail: errors[0] ?? "no usable plan" });
  return { error: `the model gave no usable plan: ${errors.slice(0, 3).join("; ")}`, code: PLAN_CODE };
}

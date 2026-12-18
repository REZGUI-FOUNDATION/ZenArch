// The plan routes (P7-094, design docs/design/P7-090-zenarch-leads.md, contracts in docs/plans.md).
// POST /api/plan streams the plan as it is made; accept, change, stop and answer are the person's writes; GET
// /api/plans and /api/plans/<id> are what the board draws. The token check runs first (http.ts), every POST
// passes readJsonWrite (same origin, JSON, 16 KiB) and carries the human source, each is audited, and a paired
// phone is refused here. The model call is the shared loopback client (core/planner.ts), never a new path.
import { AuditLog } from "../core/audit.ts";
import { readFolders } from "../core/launch.ts";
import { readOperations } from "../core/operations.ts";
import { planFacts, planGoal } from "../core/planner.ts";
import type { Complete, RegisterLine } from "../core/planner.ts";
import { planComplete } from "../core/plan-session.ts";
import { stagesOf } from "../core/plan.ts";
import { acceptPlan, answerPlan, changePlan, godmodeOn, planView, plansView, proposePlan, stopPlan } from "../core/plan-service.ts";
import type { StepAnswer } from "../core/plan-service.ts";
import { fillRecipe, listRecipes, saveRecipe } from "../core/recipes.ts";
import { SECURITY_HEADERS } from "./guard.ts";
import type { Route } from "./http.ts";
import { phoneOf } from "./phone-request.ts";
import { readJsonWrite, reply } from "./write.ts";

export const PLAN_PATHS = ["/api/plan", "/api/plan/accept", "/api/plan/change", "/api/plan/stop", "/api/plan/answer", "/api/plan/recipes", "/api/plans"] as const;
const PLAN_ID = /^op-[0-9a-f]{8}$/;
const ANSWERS: readonly string[] = ["resume", "retry", "pass", "fail"];

export interface PlanRouteDeps {
  /** The register rows, names only (the server passes its register view). */
  register: () => RegisterLine[];
  /** Wake the runner now (after accept, change or an answer). */
  kick?: () => void;
  /** A plan changed: tell the live stream. */
  changed?: () => void;
  /** The model call; defaults to the person's connected local model. Tests pass a fake. */
  complete?: (signal: AbortSignal) => Complete;
}

const asObject = (b: unknown): Record<string, unknown> => (typeof b === "object" && b !== null && !Array.isArray(b) ? (b as Record<string, unknown>) : {});

export function planRoute(home: string, deps: PlanRouteDeps): Route {
  let audit: AuditLog | undefined;
  let planning = false;
  const log = (action: string, target: string, detail: unknown): void => {
    audit ??= new AuditLog(home);
    audit.append({ actor: "board", action, target, detail });
  };
  const after = (): void => {
    deps.changed?.();
    deps.kick?.();
  };
  const fail = (res: Parameters<Route>[1], e: unknown, status = 409): true => reply(res, status, { error: e instanceof Error ? e.message.slice(0, 300) : "the change failed" });

  return async (req, res, url) => {
    const p = url.pathname;
    const isPlans = p === "/api/plans" || p.startsWith("/api/plans/");
    if (!isPlans && !(PLAN_PATHS as readonly string[]).includes(p)) return false;
    if (phoneOf.get(req) !== undefined) return reply(res, 403, { error: "plans are handled on the PC" });
    const read = req.method === "GET" || req.method === "HEAD";
    if (isPlans) {
      if (!read) return reply(res, 405, { error: "GET only" });
      if (p === "/api/plans") return reply(res, 200, { plans: plansView(home) });
      const id = p.slice("/api/plans/".length);
      const op = PLAN_ID.test(id) ? readOperations(home).operations.find((o) => o.id === id && o.planned === true) : undefined;
      return op === undefined ? reply(res, 404, { error: "no such plan" }) : reply(res, 200, { plan: planView(home, op) });
    }
    if (p === "/api/plan/recipes" && read) return reply(res, 200, listRecipes(home));
    if (read) return reply(res, 405, { error: "POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = asObject(body);

    if (p === "/api/plan/recipes") {
      try {
        const saved = saveRecipe(home, b);
        log("plan.recipe.save", saved.id, { steps: saved.steps.length });
        return reply(res, 200, { recipe: saved });
      } catch (e) {
        return fail(res, e, 400);
      }
    }
    if (p === "/api/plan") {
      const goal = b["goal"];
      if (typeof goal !== "string" || goal.trim() === "" || goal.length > 2000) return reply(res, 400, { error: "the goal is 1 to 2000 characters" });
      const folders = readFolders(home);
      const project = b["project"] === undefined ? undefined : typeof b["project"] === "number" ? folders[b["project"]] : undefined;
      if (b["project"] !== undefined && project === undefined) return reply(res, 400, { error: "project is the index of a folder you opened before" });
      if (b["recipe"] !== undefined && typeof b["recipe"] !== "string") return reply(res, 400, { error: "recipe is a recipe id" });
      if (planning) return reply(res, 409, { error: "a plan is still being made" });
      planning = true;
      const abort = new AbortController();
      res.on("close", () => {
        if (!res.writableFinished) abort.abort();
      });
      try {
        res.writeHead(200, { ...SECURITY_HEADERS, "content-type": "application/x-ndjson; charset=utf-8" });
        const line = (v: unknown): void => {
          if (!res.destroyed) res.write(`${JSON.stringify(v)}\n`);
        };
        // Godmode (the bar of the UI, sent as `godmode: true`) starts the plan at once, but only while the policy lets godmode work.
        const godmode = b["godmode"] === true && godmodeOn(home);
        const facts = planFacts(home, deps.register());
        let plan;
        if (typeof b["recipe"] === "string") {
          // A recipe is a plan already: no model is asked (P7-096).
          const filled = fillRecipe(home, b["recipe"], goal);
          if ("error" in filled) {
            line({ error: filled.error, code: "recipe" });
            res.end();
            return true;
          }
          plan = filled.plan;
        } else {
          line({ step: "asking" });
          const done = await planGoal(home, goal, { facts, complete: deps.complete?.(abort.signal) ?? planComplete(home, abort.signal) });
          if ("error" in done) {
            line({ error: done.error, code: done.code, ...(done.connect === true ? { connect: true } : {}) });
            res.end();
            return true;
          }
          plan = done.plan;
        }
        const id = proposePlan(home, plan, project);
        log("plan.create", id, { goalLength: goal.length, steps: plan.steps.length, godmode, recipe: typeof b["recipe"] === "string" ? b["recipe"] : null });
        let accepted = false;
        if (godmode) {
          acceptPlan(home, id);
          log("plan.accept", id, { by: "godmode" });
          accepted = true;
        }
        line({ plan, planId: id, stages: stagesOf(plan), mode: godmode ? "godmode" : "normal", accepted });
        res.end();
        after();
      } finally {
        planning = false;
      }
      return true;
    }

    const id = b["planId"];
    if (typeof id !== "string" || !PLAN_ID.test(id)) return reply(res, 400, { error: "planId is the id of a plan" });
    try {
      if (p === "/api/plan/accept") {
        const op = acceptPlan(home, id);
        log("plan.accept", id, { by: "person" });
        after();
        return reply(res, 200, { plan: planView(home, op) });
      }
      if (p === "/api/plan/stop") {
        const op = stopPlan(home, id);
        log("plan.stop", id, { state: op.state });
        after();
        return reply(res, 200, { plan: planView(home, op) });
      }
      if (p === "/api/plan/change") {
        const out = changePlan(home, id, b["plan"], b["confirm"] === true);
        if ("needsConfirm" in out) return reply(res, 409, { needsConfirm: true, changes: out.changes, error: "the plan was accepted: confirm the change" });
        log("plan.change", id, { changes: out.changes.length });
        after();
        return reply(res, 200, { plan: planView(home, out.op), changes: out.changes });
      }
      if (p === "/api/plan/answer") {
        const answer = b["answer"];
        if (typeof answer !== "string" || !ANSWERS.includes(answer)) return reply(res, 400, { error: "answer is resume, retry, pass or fail" });
        const step = b["step"];
        if (step !== undefined && typeof step !== "string") return reply(res, 400, { error: "step is a step id" });
        const op = answerPlan(home, id, { answer: answer as StepAnswer, ...(step === undefined ? {} : { step }), ...(b["who"] === undefined ? {} : { who: b["who"] }), ...(b["reason"] === undefined ? {} : { reason: b["reason"] }) });
        log("plan.answer", id, { answer, step: step ?? null });
        after();
        return reply(res, 200, { plan: planView(home, op) });
      }
    } catch (e) {
      return fail(res, e, /no such plan/.test(String((e as Error).message)) ? 404 : (e as Error).name === "BadPlan" ? 400 : 409);
    }
    return false;
  };
}

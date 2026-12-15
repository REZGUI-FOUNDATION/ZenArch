// The install wizard's routes (task P5-050; design docs/design/P5-005-install.md, board Q12).
// GET /api/recipes lists the bundled recipes with every step's exact command, and the current run.
// POST /api/recipes/run starts one (one run at a time); POST /api/recipes/step answers the step that waits
// for the human (`yes` true or false). Both writes pass the shared write checks and need `confirm: true`.
// The runner (core/recipe-run.ts) audits every step; "zenarch" in a recipe means this ZenArch's own CLI.
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

import { checkRecipe, type Recipe } from "../core/recipe.ts";
import { type PlannedStep, planRecipe, runProgram, runRecipe, type RunResult, type StepResult } from "../core/recipe-run.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export const RECIPES_PATH = "/api/recipes";
export const RUN_PATH = "/api/recipes/run";
export const STEP_PATH = "/api/recipes/step";

const EXT = import.meta.url.endsWith(".ts") ? ".ts" : ".js";
const CLI = fileURLToPath(new URL(`../cli/zenarch${EXT}`, import.meta.url));
/** Bundled recipes, by id. A recipe from a third-party plugin comes later (only from accepted plugins). */
const BUNDLED: Record<string, URL> = { "claude-code": new URL("../adapters/claude-code/recipe.json", import.meta.url) };

export function loadRecipe(id: string): Recipe | undefined {
  const file = Object.hasOwn(BUNDLED, id) ? BUNDLED[id] : undefined;
  if (file === undefined) return undefined;
  const recipe: unknown = JSON.parse(readFileSync(file, "utf8"));
  return checkRecipe(recipe).length === 0 ? (recipe as Recipe) : undefined;
}

/** "zenarch" runs this ZenArch's CLI with the same Node; any other program runs as named. */
export function runSelf(cmd: string, args: string[]): Promise<{ code: number; output: string }> {
  return cmd === "zenarch" ? runProgram(process.execPath, [CLI, ...args]) : runProgram(cmd, args);
}

interface RunState { recipe: string; steps: StepResult[]; waiting?: PlannedStep; result?: RunResult; error?: string }

export function recipesRoute(home: string, run: (cmd: string, args: string[]) => Promise<{ code: number; output: string }> = runSelf): Route {
  let state: RunState | undefined;
  let answer: ((yes: boolean) => void) | undefined;
  return async (req, res, url) => {
    if (url.pathname !== RECIPES_PATH && url.pathname !== RUN_PATH && url.pathname !== STEP_PATH) return false;
    if (req.method === "GET" && url.pathname === RECIPES_PATH) {
      const list = Object.keys(BUNDLED).flatMap((id) => {
        const r = loadRecipe(id);
        return r === undefined ? [] : [{ id, name: r.name, tool: r.tool, questions: r.questions, steps: r.steps.map(({ id: s, kind, title, cmd, args, undo }) => ({ id: s, kind, title, cmd, args, undo })) }];
      });
      return reply(res, 200, { recipes: list, run: state ?? null });
    }
    if (req.method !== "POST") return reply(res, 405, { error: "GET or POST" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
    if (b["confirm"] !== true) return reply(res, 400, { error: "confirm first" });
    if (url.pathname === STEP_PATH) {
      if (answer === undefined || state?.waiting === undefined || b["step"] !== state.waiting.id) return reply(res, 409, { error: "no step waits for that answer" });
      const go = answer;
      answer = undefined;
      go(b["yes"] === true);
      return reply(res, 200, { ok: true });
    }
    if (state !== undefined && state.result === undefined && state.error === undefined) return reply(res, 409, { error: "a recipe is already running" });
    const id = typeof b["id"] === "string" ? b["id"] : "";
    const recipe = loadRecipe(id);
    if (recipe === undefined) return reply(res, 404, { error: "unknown recipe" });
    const raw = typeof b["answers"] === "object" && b["answers"] !== null ? (b["answers"] as Record<string, unknown>) : {};
    const answers: Record<string, string> = {};
    for (const q of recipe.questions) {
      const v = raw[q.id];
      if (typeof v !== "string" || v.length > 500 || (q.kind === "choice" && !q.choices?.includes(v))) return reply(res, 400, { error: `answer ${q.id} is missing or not allowed` });
      answers[q.id] = v;
    }
    const current: RunState = { recipe: id, steps: [] };
    state = current;
    const plan = planRecipe(recipe, answers);
    void runRecipe(home, recipe, answers, {
      run: async (cmd, args) => {
        const r = await run(cmd, args);
        const step = plan.find((p) => p.cmd === cmd && p.args.join("\u0000") === args.join("\u0000") && !current.steps.some((s) => s.id === p.id));
        if (step !== undefined) current.steps.push({ id: step.id, kind: step.kind, outcome: r.code === 0 ? "ok" : "failed", code: r.code });
        return r;
      },
      confirm: (step) => new Promise<boolean>((resolve) => {
        current.waiting = step;
        answer = (yes) => {
          delete current.waiting;
          resolve(yes);
        };
      }),
    }).then(
      (result) => void (current.result = result),
      (e: Error) => void (current.error = e.message.slice(0, 300)),
    );
    return reply(res, 200, { started: id, steps: plan });
  };
}

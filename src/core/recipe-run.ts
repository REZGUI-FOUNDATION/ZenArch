// The install recipe runner (task P5-035, design docs/design/P5-005-install.md; board 15/12/2026, Q12:
// the human confirms each step that changes the PC, `check` and `test` steps run without asking).
// A recipe must pass checkRecipe() first. Each step runs its program directly with filled arguments (never
// a shell) and is audited with its exact command and exit code. A failed or refused step stops the run and
// the undo commands of the steps already done run in reverse (they put back what the human approved, so
// they are not asked again). "Ready" only when every step, the test steps included, passed.
import { execFile } from "node:child_process";

import { redact } from "../sensors/secrets.mjs";
import { AuditLog } from "./audit.ts";
import { checkRecipe, fillArgs, type Recipe } from "./recipe.ts";

export interface PlannedStep { id: string; kind: Recipe["steps"][number]["kind"]; title: string; cmd: string; args: string[] }
export interface StepResult { id: string; kind: PlannedStep["kind"]; outcome: "ok" | "failed" | "refused"; code?: number; output?: string }
export interface RunResult { ready: boolean; steps: StepResult[]; undone: string[] }

export interface RunDeps {
  /** Run a program without a shell; resolves with its exit code and output. */
  run?(cmd: string, args: string[]): Promise<{ code: number; output: string }>;
  /** Show the step's exact command and wait for the human; true means go. */
  confirm(step: PlannedStep): Promise<boolean>;
}

export const OUTPUT_MAX = 2000;
const changesPc = (kind: PlannedStep["kind"]) => kind === "install" || kind === "configure";

/** Run a program with execFile (no shell), 5 minutes at most. */
export function runProgram(cmd: string, args: string[]): Promise<{ code: number; output: string }> {
  return new Promise((resolve) => {
    execFile(cmd, args, { shell: false, timeout: 5 * 60_000, maxBuffer: 1024 * 1024, windowsHide: true }, (error, stdout, stderr) => {
      const code = error === null ? 0 : typeof (error as { code?: unknown }).code === "number" ? ((error as { code: number }).code) : 1;
      resolve({ code, output: `${stdout}${stderr}${error !== null && code === 1 && stdout === "" && stderr === "" ? error.message : ""}` });
    });
  });
}

/** The steps as the human will see them: exact program and arguments, answers filled. Pure. */
export function planRecipe(recipe: Recipe, answers: Readonly<Record<string, string>>): PlannedStep[] {
  return recipe.steps.map((s) => ({ id: s.id, kind: s.kind, title: s.title, cmd: s.cmd, args: fillArgs(s.args, answers) }));
}

export async function runRecipe(home: string, input: unknown, answers: Readonly<Record<string, string>>, deps: RunDeps): Promise<RunResult> {
  const problems = checkRecipe(input);
  if (problems.length > 0) throw new Error(`recipe refused: ${problems.join("; ")}`);
  const recipe = input as Recipe;
  const audit = new AuditLog(home);
  const run = deps.run ?? runProgram;
  const note = (action: string, detail: Record<string, unknown>) => audit.append({ actor: "human", action, target: recipe.name, detail });
  const steps: StepResult[] = [];
  const done: Recipe["steps"] = [];
  let ok = true;
  for (const [i, step] of planRecipe(recipe, answers).entries()) {
    if (changesPc(step.kind) && !(await deps.confirm(step))) {
      steps.push({ id: step.id, kind: step.kind, outcome: "refused" });
      note("recipe.refused", { step: step.id });
      ok = false;
      break;
    }
    const r = await run(step.cmd, step.args);
    const output = redact(r.output.slice(-OUTPUT_MAX)).text;
    note("recipe.step", { step: step.id, kind: step.kind, cmd: step.cmd, args: redact(step.args.join("\u0000")).text.split("\u0000"), code: r.code });
    steps.push({ id: step.id, kind: step.kind, outcome: r.code === 0 ? "ok" : "failed", code: r.code, output });
    if (r.code !== 0) {
      ok = false;
      break;
    }
    done.push(recipe.steps[i]!);
  }
  const undone: string[] = [];
  if (!ok) {
    for (const s of [...done].reverse()) {
      if (s.undo === undefined) continue;
      const args = fillArgs(s.undo.args, answers);
      const r = await run(s.undo.cmd, args);
      note("recipe.undo", { step: s.id, cmd: s.undo.cmd, code: r.code });
      undone.push(s.id);
    }
  }
  note(ok ? "recipe.ready" : "recipe.failed", { steps: steps.length, undone });
  return { ready: ok, steps, undone };
}

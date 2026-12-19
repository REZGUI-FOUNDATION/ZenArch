// The install wizard's view of /api/recipes (task P5-037), pure so it can be tested without a browser.
// "Ready" shows only when the server's run result says ready, which the runner sets only when every test
// step passed (core/recipe-run.ts). Anything that does not parse is dropped, never guessed.

export interface WizardStep { id: string; kind: string; title: string; cmd: string; args: string[]; undo?: { cmd: string; args: string[] } }
export interface WizardQuestion { id: string; text: string; kind: "choice" | "text"; choices?: string[] }
export interface WizardRecipe { id: string; name: string; tool: string; questions: WizardQuestion[]; steps: WizardStep[] }
export interface StepDone { id: string; outcome: "ok" | "failed" | "refused"; code?: number }
export interface WizardRun { recipe: string; steps: StepDone[]; waiting?: { id: string }; result?: { ready: boolean; steps: StepDone[]; undone: string[] }; error?: string }
export interface WizardView { recipes: WizardRecipe[]; run?: WizardRun }

export type Stage = "idle" | "running" | "waiting" | "ready" | "failed";
export type StepState = "pending" | "waiting" | "ok" | "failed" | "refused" | "undone" | "skipped";

const str = (v: unknown): v is string => typeof v === "string";
const obj = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const strs = (v: unknown): v is string[] => Array.isArray(v) && v.every(str);
const OUTCOMES = new Set(["ok", "failed", "refused"]);

function command(v: unknown): { cmd: string; args: string[] } | undefined {
  return obj(v) && str(v["cmd"]) && strs(v["args"]) ? { cmd: v["cmd"], args: v["args"] } : undefined;
}

function done(v: unknown): StepDone[] {
  if (!Array.isArray(v)) return [];
  return v.flatMap((s) => (obj(s) && str(s["id"]) && OUTCOMES.has(String(s["outcome"])) ? [{ id: s["id"], outcome: s["outcome"] as StepDone["outcome"], ...(typeof s["code"] === "number" ? { code: s["code"] } : {}) }] : []));
}

export function parseWizard(raw: unknown): WizardView {
  if (!obj(raw) || !Array.isArray(raw["recipes"])) return { recipes: [] };
  const recipes = raw["recipes"].flatMap((r): WizardRecipe[] => {
    if (!obj(r) || !str(r["id"]) || !str(r["name"]) || !str(r["tool"]) || !Array.isArray(r["steps"]) || !Array.isArray(r["questions"])) return [];
    const steps = r["steps"].flatMap((s): WizardStep[] => {
      const c = command(s);
      if (!obj(s) || c === undefined || !str(s["id"]) || !str(s["kind"]) || !str(s["title"])) return [];
      const undo = command(s["undo"]);
      return [{ id: s["id"], kind: s["kind"], title: s["title"], ...c, ...(undo ? { undo } : {}) }];
    });
    const questions = r["questions"].flatMap((q): WizardQuestion[] => (obj(q) && str(q["id"]) && str(q["text"]) && (q["kind"] === "choice" || q["kind"] === "text")
      ? [{ id: q["id"], text: q["text"], kind: q["kind"], ...(strs(q["choices"]) ? { choices: q["choices"] } : {}) }] : []));
    return [{ id: r["id"], name: r["name"], tool: r["tool"], questions, steps }];
  });
  const r = raw["run"];
  if (!obj(r) || !str(r["recipe"])) return { recipes };
  const run: WizardRun = { recipe: r["recipe"], steps: done(r["steps"]) };
  if (obj(r["waiting"]) && str(r["waiting"]["id"])) run.waiting = { id: r["waiting"]["id"] };
  const res = r["result"];
  if (obj(res) && typeof res["ready"] === "boolean") run.result = { ready: res["ready"], steps: done(res["steps"]), undone: strs(res["undone"]) ? res["undone"] : [] };
  if (str(r["error"])) run.error = r["error"];
  return { recipes, run };
}

export function stage(run: WizardRun | undefined): Stage {
  if (run === undefined) return "idle";
  if (run.result !== undefined) return run.result.ready ? "ready" : "failed";
  if (run.error !== undefined) return "failed";
  return run.waiting !== undefined ? "waiting" : "running";
}

/** `installed`: the tool already holds what the recipe sets up (no run yet), so its steps read as done, not "waiting its turn". */
export function stepState(id: string, run: WizardRun | undefined, installed = false): StepState {
  if (run === undefined) return installed ? "ok" : "pending";
  if (run.result?.undone.includes(id)) return "undone";
  if (run.waiting?.id === id) return "waiting";
  const seen = (run.result?.steps ?? run.steps).find((s) => s.id === id);
  return seen?.outcome ?? (run.result !== undefined || run.error !== undefined ? "skipped" : "pending");
}

/** The exact command line shown to the human, so nothing runs that they did not see. */
export const commandLine = (c: { cmd: string; args: string[] }): string => [c.cmd, ...c.args.map((a) => (/^[\w./:=@-]+$/.test(a) ? a : JSON.stringify(a)))].join(" ");

/** Claude Code already holds every ZenArch sensor and they work: the Health page's own check, never a guess. */
export function sensorsInstalled(parts: readonly { part: string; state: string; evidence: Record<string, unknown> }[] | undefined): boolean {
  const p = parts?.find((x) => x.part === "sensors");
  return p?.state === "ok" && p.evidence["entries"] === "installed";
}

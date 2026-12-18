// Plan recipes (P7-096): a plan with the goal words left as blanks, kept in `control/recipes.json`. A recipe is
// a plan already, so filling one asks no model. Three come with ZenArch (from the design of P7-090); the person
// may save more from a plan. A blank is `{goal}` in a step title or a check detail. Pure parts: `blank`, `fill`.
import { randomBytes } from "node:crypto";
import { readDoc, writeDoc } from "./control.ts";
import { parsePlan, PlanSchema } from "./plan.ts";
import type { Plan, PlanStep } from "./plan.ts";

export const RECIPES_DOC = "recipes";
export const MAX_RECIPES = 50;
export const MAX_NAME = 60;
/** The goal as it reads inside a step title: a short form, never more than this many characters. */
const MAX_BLANK = 60;
const BLANK = "{goal}";

export interface Recipe { id: string; name: string; builtin: boolean; steps: PlanStep[] }

const step = (id: string, title: string, role: PlanStep["role"], after: string[], kind: PlanStep["check"]["kind"], detail = "", who: PlanStep["who"] = { kind: "any" }): PlanStep => ({ id, title, role, who, after, check: { kind, detail }, limits: { minutes: 60, attempts: 2 } });

/** The three that come with ZenArch. */
export const BUILTIN_RECIPES: readonly Recipe[] = Object.freeze([
  { id: "build-app", name: "Build a small app", builtin: true, steps: [
    step("understand", `Understand what is wanted: ${BLANK}`, "research", [], "human"),
    step("design", `Design ${BLANK}`, "design", ["understand"], "human"),
    step("build", `Build ${BLANK}`, "build", ["design"], "tests"),
    step("test", `Test ${BLANK}`, "test", ["build"], "tests"),
    step("review", `Review ${BLANK}`, "review", ["test"], "review"),
    step("report", `Write the report on ${BLANK}`, "write", ["review"], "file", "REPORT.md"),
  ] },
  { id: "fix-bug", name: "Find and fix a bug", builtin: true, steps: [
    step("reproduce", `Reproduce the bug: ${BLANK}`, "test", [], "tests"),
    step("cause", `Find the cause of ${BLANK}`, "research", ["reproduce"], "human"),
    step("fix", `Fix ${BLANK}`, "build", ["cause"], "tests"),
    step("test", `Test the fix of ${BLANK}`, "test", ["fix"], "tests"),
    step("review", `Review the fix of ${BLANK}`, "review", ["test"], "review"),
  ] },
  { id: "research", name: "Research a topic", builtin: true, steps: [
    step("questions", `List the questions about ${BLANK}`, "research", [], "human"),
    step("sources", `Find the sources on ${BLANK}`, "research", ["questions"], "human"),
    step("summary", `Write a summary of ${BLANK}, with its sources`, "write", ["sources"], "file", "SUMMARY.md"),
    step("review", `Review the summary of ${BLANK}`, "review", ["summary"], "review"),
  ] },
]);

/** The goal in a short form for a title: the first line, cut at a word. Pure. */
export function shortGoal(goal: string): string {
  const one = goal.split(/\r?\n/)[0]!.replace(/\s+/g, " ").trim();
  if (one.length <= MAX_BLANK) return one;
  const cut = one.slice(0, MAX_BLANK - 1);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), 20))}…`;
}

const replaceAll = (text: string, from: string, to: string): string => (from === "" ? text : text.split(from).join(to));

/** The steps with the goal words turned into blanks: the whole goal, or its short form, wherever they stand. Pure. */
export function blank(steps: readonly PlanStep[], goal: string): PlanStep[] {
  const forms = [...new Set([goal.trim(), shortGoal(goal)])].filter((f) => f !== "").sort((a, b) => b.length - a.length);
  const turn = (t: string): string => forms.reduce((acc, f) => replaceAll(acc, f, BLANK), t);
  return steps.map((s) => ({ ...s, title: turn(s.title), check: { ...s.check, detail: turn(s.check.detail) } }));
}

/** The plan of a recipe for a goal: each blank takes the goal's short form. Checked like any plan. Pure. */
export function fill(recipe: Pick<Recipe, "steps">, goal: string): { plan: Plan } | { error: string } {
  const short = shortGoal(goal);
  const put = (t: string): string => replaceAll(t, BLANK, short);
  const r = parsePlan({ goal, steps: recipe.steps.map((s) => ({ ...s, title: put(s.title), check: { ...s.check, detail: put(s.check.detail) } })) });
  return "plan" in r ? r : { error: `the recipe does not fit this goal: ${r.errors.slice(0, 2).join("; ")}` };
}

function saved(home: string): { recipes: Recipe[]; damaged: boolean } {
  try {
    const doc = readDoc(home, RECIPES_DOC);
    if (doc === undefined) return { recipes: [], damaged: false };
    const list = (doc as { recipes?: unknown }).recipes;
    if (!Array.isArray(list)) return { recipes: [], damaged: true };
    const out: Recipe[] = [];
    for (const r of list.slice(0, MAX_RECIPES)) {
      const o = (typeof r === "object" && r !== null ? r : {}) as Record<string, unknown>;
      const plan = PlanSchema.safeParse({ goal: "recipe", steps: o["steps"] });
      if (typeof o["id"] === "string" && /^r-[0-9a-f]{8}$/.test(o["id"]) && typeof o["name"] === "string" && o["name"].length <= MAX_NAME && plan.success) out.push({ id: o["id"], name: o["name"], builtin: false, steps: plan.data.steps });
    }
    return { recipes: out, damaged: out.length !== list.length };
  } catch {
    return { recipes: [], damaged: true }; // silent: a damaged file shows the built-in recipes and says so; it is never overwritten (writeDoc refuses)
  }
}

/** The built-in recipes, then the saved ones. `damaged` is true when the file could not be read whole. */
export function listRecipes(home: string): { recipes: Recipe[]; damaged: boolean } {
  const s = saved(home);
  return { recipes: [...BUILTIN_RECIPES.map((r) => ({ ...r, steps: r.steps.map((x) => ({ ...x })) })), ...s.recipes], damaged: s.damaged };
}

/** Fill a recipe by id for a goal. */
export function fillRecipe(home: string, id: string, goal: string): { plan: Plan } | { error: string } {
  const found = listRecipes(home).recipes.find((r) => r.id === id);
  return found === undefined ? { error: "no such recipe" } : fill(found, goal);
}

/** Save a plan as a recipe: `{ name, plan, goal? }`. The goal words (default: the plan's goal) become blanks. Returns it. */
export function saveRecipe(home: string, input: unknown): Recipe {
  const o = (typeof input === "object" && input !== null ? input : {}) as Record<string, unknown>;
  const name = o["name"];
  if (typeof name !== "string" || name.trim() === "" || name.length > MAX_NAME || /[\u0000-\u001f\u007f]/.test(name)) throw new Error(`the name is 1 to ${MAX_NAME} characters on one line`);
  const parsed = parsePlan(o["plan"]);
  if ("errors" in parsed) throw new Error(parsed.errors.slice(0, 3).join("; "));
  const goal = typeof o["goal"] === "string" && o["goal"].trim() !== "" ? o["goal"] : parsed.plan.goal;
  const now = saved(home);
  if (now.damaged) throw new Error("the recipes file is damaged: nothing was saved");
  if (now.recipes.length >= MAX_RECIPES) throw new Error(`at most ${MAX_RECIPES} saved recipes`);
  const recipe: Recipe = { id: `r-${randomBytes(4).toString("hex")}`, name: name.trim(), builtin: false, steps: blank(parsed.plan.steps, goal) };
  writeDoc(home, RECIPES_DOC, { v: 1, recipes: [...now.recipes.map(({ id, name: n, steps }) => ({ id, name: n, steps })), { id: recipe.id, name: recipe.name, steps: recipe.steps }] } as { v: number });
  return recipe;
}

// Install recipes (task P5-034, design docs/design/P5-005-install.md). A recipe is data inside a plugin: the
// questions to ask and the steps to run, each a program with fixed arguments. An answer can only fill a
// whole argument ("{answer:<id>}"), never part of one, and no step goes through a shell, so an answer can
// never become a command. checkRecipe() refuses what AGENTS.md rule 4 forbids before anything runs; a human
// still reviews each command on screen (the runner, P5-035).
import { z } from "zod";

const Id = z.string().regex(/^[a-z][a-z0-9-]{0,39}$/);
const Arg = z.string().max(500);
const Command = z.object({ cmd: z.string().min(1).max(200), args: z.array(Arg).max(40) }).strict();
const Question = z.object({ id: Id, text: z.string().min(1).max(300), kind: z.enum(["choice", "text"]), choices: z.array(z.string().min(1).max(100)).min(2).max(20).optional() }).strict();
const Step = Command.extend({ id: Id, kind: z.enum(["check", "install", "configure", "test"]), title: z.string().min(1).max(200), undo: Command.optional() }).strict();
export const RecipeSchema = z.object({ v: z.literal(1), name: z.string().min(1).max(80), tool: z.string().min(1).max(80), questions: z.array(Question).max(20), steps: z.array(Step).min(1).max(50) }).strict();
export type Recipe = z.infer<typeof RecipeSchema>;

const PLACEHOLDER = /\{answer:([a-z][a-z0-9-]{0,39})\}/g;
const SHELLS = new Set(["sh", "bash", "zsh", "dash", "fish", "cmd", "cmd.exe", "powershell", "powershell.exe", "pwsh", "pwsh.exe"]);
/** Text a recipe may never carry (rule 4): non-interactive agent modes, model proxies, skipped permissions. */
const FORBIDDEN: [RegExp, string][] = [
  [/ANTHROPIC_BASE_URL/i, "overrides ANTHROPIC_BASE_URL (model proxy)"],
  [/ANTHROPIC_API_KEY|ANTHROPIC_AUTH_TOKEN|CLAUDE_CODE_OAUTH_TOKEN/i, "handles an Anthropic key or token"],
  [/--dangerously-skip-permissions/, "skips permissions"],
  [/^--print$|^-p$/, "runs an agent in print (non-interactive) mode"],
  [/claude-agent-sdk|@anthropic-ai\/claude-code-sdk/i, "uses the Agent SDK"],
];
const SECRET_QUESTION = /\b(api[ _-]?key|token|password|secret|passphrase)\b/i;

/** Problems that stop a recipe, each a plain sentence; none means it may be shown to the human. */
export function checkRecipe(input: unknown): string[] {
  const parsed = RecipeSchema.safeParse(input);
  if (!parsed.success) return parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "recipe"}: ${i.message}`);
  const r = parsed.data;
  const problems: string[] = [];
  const ids = new Set(r.questions.map((q) => q.id));
  if (ids.size !== r.questions.length) problems.push("two questions share an id");
  if (new Set(r.steps.map((s) => s.id)).size !== r.steps.length) problems.push("two steps share an id");
  for (const q of r.questions) {
    if (SECRET_QUESTION.test(q.text)) problems.push(`question ${q.id} asks for a secret; ZenArch never asks for keys or tokens`);
    if (q.kind === "choice" && q.choices === undefined) problems.push(`question ${q.id} is a choice with no choices`);
  }
  const commands = r.steps.flatMap((s) => [{ at: `step ${s.id}`, c: { cmd: s.cmd, args: s.args } }, ...(s.undo ? [{ at: `undo of ${s.id}`, c: s.undo }] : [])]);
  for (const { at, c } of commands) {
    const base = c.cmd.split(/[\\/]/).at(-1)!.toLowerCase();
    if (SHELLS.has(base)) problems.push(`${at} runs a shell (${base}); a step names its program directly`);
    if (/\s/.test(c.cmd)) problems.push(`${at}: the program name has spaces; put arguments in args`);
    for (const text of [c.cmd, ...c.args]) for (const [re, why] of FORBIDDEN) if (re.test(text)) problems.push(`${at} ${why}`);
    for (const a of c.args) {
      const found = [...a.matchAll(PLACEHOLDER)];
      if (found.length > 0 && !(found.length === 1 && found[0]![0] === a)) problems.push(`${at}: an answer must fill a whole argument`);
      for (const f of found) if (!ids.has(f[1]!)) problems.push(`${at} uses unknown answer ${f[1]}`);
    }
  }
  for (const s of r.steps) if ((s.kind === "install" || s.kind === "configure") && s.undo === undefined) problems.push(`step ${s.id} changes the PC and has no undo`);
  if (!r.steps.some((s) => s.kind === "test")) problems.push("a recipe needs at least one test step: \"ready\" means its tests passed");
  return [...new Set(problems)];
}

/** The arguments with answers filled in; each answer becomes exactly one argument. Pure. */
export function fillArgs(args: readonly string[], answers: Readonly<Record<string, string>>): string[] {
  return args.map((a) => {
    const m = /^\{answer:([a-z][a-z0-9-]{0,39})\}$/.exec(a);
    if (m === null) return a;
    const v = answers[m[1]!];
    if (v === undefined) throw new Error(`no answer for ${m[1]}`);
    return v;
  });
}

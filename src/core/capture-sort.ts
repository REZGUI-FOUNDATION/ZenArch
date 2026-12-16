// Sorting a capture into a project (task P6-065, board Q6: A; design docs/design/P6-061-capture.md, "Sorting").
// The human picks the project; ZenArch only suggests one, first match wins: a rule in control document
// capture-rules.json for a link's host name, then the newest folder the human opened from ZenArch, then none.
// Rules and sorting are changed by the human only, and each change is audited. Nothing is fetched or read.
import { writeFileSync } from "node:fs";
import { z } from "zod";

import { AuditLog } from "./audit.ts";
import { type Capture, readCapture } from "./captures.ts";
import { readDoc, type Source, writeDoc } from "./control.ts";
import { readFolders } from "./launch.ts";
import { resolveInside } from "./paths.ts";
import { MAX_PROJECT } from "./tasks.ts";

export const CAPTURE_RULES_DOC = "capture-rules";
export const MAX_RULES = 100;
const DOMAIN = /^(?=.{1,253}$)([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)*[a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?$/;
const CONTROL = /[\u0000-\u001f\u007f]/;

const Rule = z.object({ domain: z.string().regex(DOMAIN), project: z.string().min(1).max(MAX_PROJECT) }).strict();
const Doc = z.object({ v: z.literal(1), rules: z.array(Rule).max(MAX_RULES) });
export type CaptureRule = z.infer<typeof Rule>;

/** Thrown for a change that is not allowed; `status` is the HTTP status a route sends. */
export class SortRefused extends Error {
  override name = "SortRefused";
  readonly status: 400 | 403 | 404;
  /** The reason for the screen, when a screen can cause it. */
  readonly code: string | undefined;
  constructor(message: string, status: 400 | 403 | 404 = 400, code?: string) {
    super(message);
    this.code = code;
    this.status = status;
  }
}

/** The saved rules; empty when the file is missing. A damaged file throws: nothing is guessed. */
export function listCaptureRules(home: string): CaptureRule[] {
  const raw = readDoc(home, CAPTURE_RULES_DOC);
  if (raw === undefined) return [];
  const parsed = Doc.safeParse(raw);
  if (!parsed.success) throw new Error("the capture rules are damaged");
  return parsed.data.rules;
}

function save(home: string, rules: CaptureRule[]): void {
  const doc: z.infer<typeof Doc> = { v: 1, rules };
  writeDoc(home, CAPTURE_RULES_DOC, doc);
}

function whoOf(home: string, source: Source, what: string, now: Date): string {
  const who = `${source.kind}${source.id ? `:${source.id}` : ""}`;
  if (source.kind === "human") return who;
  new AuditLog(home).append({ actor: who, action: "policy.refused", detail: { reason: `only the human ${what}` } }, { at: now });
  throw new SortRefused(`only the human ${what}, not ${source.kind}`, 403);
}

function projectProblem(project: unknown): string | undefined {
  if (typeof project !== "string" || project.trim() === "" || project.length > MAX_PROJECT || CONTROL.test(project)) return "the project is a folder name on one line";
  return undefined;
}

/** Add or replace the rule for one host name. Returns the rules. */
export function addCaptureRule(home: string, source: Source, domain: unknown, project: unknown, now: Date = new Date()): CaptureRule[] {
  const who = whoOf(home, source, "changes the capture rules", now);
  const d = typeof domain === "string" ? domain.trim().toLowerCase().replace(/\.$/, "") : "";
  if (!DOMAIN.test(d)) throw new SortRefused("a rule names one host name, like example.org");
  const problem = projectProblem(project);
  if (problem !== undefined) throw new SortRefused(problem);
  const rest = listCaptureRules(home).filter((r) => r.domain !== d);
  if (rest.length >= MAX_RULES) throw new SortRefused(`at most ${MAX_RULES} rules`);
  const rules = [...rest, { domain: d, project: project as string }];
  save(home, rules);
  new AuditLog(home).append({ actor: who, action: "capture.rule.add", target: d, detail: { project } }, { at: now });
  return rules;
}

/** Remove the rule for one host name. Returns the rules. */
export function removeCaptureRule(home: string, source: Source, domain: unknown, now: Date = new Date()): CaptureRule[] {
  const who = whoOf(home, source, "changes the capture rules", now);
  const d = typeof domain === "string" ? domain.trim().toLowerCase().replace(/\.$/, "") : "";
  const before = listCaptureRules(home);
  const rules = before.filter((r) => r.domain !== d);
  if (rules.length === before.length) throw new SortRefused("no rule for this host name", 404);
  save(home, rules);
  new AuditLog(home).append({ actor: who, action: "capture.rule.remove", target: d }, { at: now });
  return rules;
}

/** The rule whose host name is the link's host or a parent of it; the longest match wins. */
function ruleFor(rules: readonly CaptureRule[], url: string): CaptureRule | undefined {
  if (!URL.canParse(url)) return undefined;
  const host = new URL(url).hostname.toLowerCase().replace(/\.$/, "");
  return rules.filter((r) => host === r.domain || host.endsWith(`.${r.domain}`)).sort((a, b) => b.domain.length - a.domain.length)[0];
}

/** The project ZenArch suggests for this capture, and why; undefined when it has none. */
export function suggestProject(home: string, capture: Capture): { project: string; why: "rule" | "last-opened" } | undefined {
  const rule = capture.kind === "link" && capture.url !== undefined ? ruleFor(listCaptureRules(home), capture.url) : undefined;
  if (rule !== undefined) return { project: rule.project, why: "rule" };
  const last = readFolders(home)[0];
  return last === undefined ? undefined : { project: last, why: "last-opened" };
}

/** Put a capture in a project, or take it out of one (null). Moving it again is allowed. */
export function sortCapture(home: string, source: Source, id: unknown, project: unknown, now: Date = new Date()): Capture {
  const who = whoOf(home, source, "sorts a capture", now);
  const capture = readCapture(home, id);
  if (capture === undefined) throw new SortRefused("no such capture", 404, "capture-gone");
  if (project !== null) {
    const problem = projectProblem(project);
    if (problem !== undefined) throw new SortRefused(problem, 400, "capture-project");
  }
  const { project: _old, ...rest } = capture;
  const next: Capture = project === null ? rest : { ...rest, project: project as string };
  writeFileSync(resolveInside(home, `captures/${capture.id}/${capture.id}.json`), JSON.stringify(next), { mode: 0o600 });
  new AuditLog(home).append({ actor: who, action: "capture.sort", target: capture.id, detail: { project: project ?? null } }, { at: now });
  return next;
}

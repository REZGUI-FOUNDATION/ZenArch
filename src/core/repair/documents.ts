// The repairs of a damaged control document (P6-098). The damaged file is always kept, in control/damaged/, and the
// undo puts it back byte for byte. What may replace it:
//   own      a document ZenArch writes by itself (budget-stops, secrets-audited): made again from the facts
//   safe     a policy document: a value that `isStrict` proves is no looser than the safe reading of the damaged one
//   uncut    a harmless document whose damaged text is the beginning of the last good copy: the copy
//   restore  anything else: the last good copy, and only after the human said yes
import { closeSync, existsSync, fsyncSync, mkdirSync, openSync, readFileSync, rmSync, writeSync } from "node:fs";
import { replaceFile } from "../../sensors/replace-file.mjs";
import { randomBytes } from "node:crypto";

import { loadPolicySettings, parsePolicy } from "../../sensors/policy-settings.mjs";
import { auditBetween } from "../audit-read.ts";
import { parseAutonomy } from "../autonomy-store.ts";
import { CONTROL_DIR, parseDoc } from "../control.ts";
import { isCut, OWN_DOCS, readCopy } from "../control-copies.ts";
import { resolveInside } from "../paths.ts";
import type { Step, StepContext, Undo } from "./steps.ts";

/** Documents that neither protect anything nor open anything: what they hold changes only what ZenArch shows. */
export const HARMLESS_DOCS: readonly string[] = Object.freeze(["quiet-hours", "evals", "capture-rules"]);

const docOf = (ctx: StepContext): string => {
  const name = /^control:([a-z][a-z0-9-]{0,31})$/.exec(ctx.part)?.[1];
  if (name === undefined) throw new Error("this step repairs a control document");
  return name;
};

/**
 * The proof that a new policy document is no looser than the safe reading: stopped, godmode off, no rule that
 * allows, no trust, no remembered approval. A field this function does not know fails. Pure.
 */
export function isStrict(doc: string, value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const v = value as Record<string, unknown>;
  const only = (...keys: string[]) => Object.keys(v).every((k) => k === "v" || keys.includes(k));
  if (doc === "halt") return v["halted"] === true && only("halted", "since", "by");
  if (doc === "policy") return v["godmode"] === false && parsePolicy(v as never) !== undefined && only("state", "since", "godmode");
  if (doc === "approvals") return Array.isArray(v["approvals"]) && v["approvals"].length === 0 && only("approvals");
  if (doc === "autonomy") return Array.isArray(v["rules"]) && v["rules"].every((r: { decision?: unknown }) => r.decision === "ask" || r.decision === "deny") && only("rules");
  return false;
}

/** The strict value of each policy document. Throws when the last good copy is needed and is not there. */
function strictValue(home: string, doc: string, now: Date): { v: 1 } & Record<string, unknown> {
  if (doc === "halt") return { v: 1, halted: true, since: now.toISOString(), by: "automation:repair" };
  if (doc === "approvals") return { v: 1, approvals: [] };
  const copy = readCopy(home, doc)?.value;
  if (doc === "policy") {
    // Whether the human had turned the policy on is kept; without a copy it watches, as a damaged one is read.
    const had = copy === undefined ? undefined : parsePolicy(copy as never);
    return { v: 1, state: had?.state ?? "watching", since: had?.since ?? now.toISOString(), godmode: false };
  }
  if (doc === "autonomy" && copy !== undefined) return { v: 1, rules: parseAutonomy(copy).rules.filter((r) => r.decision !== "allow") };
  throw new Error("no last good copy");
}

/** Move the damaged file aside and, when there is one, write the new text in its place. */
function replace(home: string, name: string, text: string | undefined, now: Date, copy?: string): Undo {
  const file = resolveInside(home, `${CONTROL_DIR}/${name}.json`);
  mkdirSync(resolveInside(home, `${CONTROL_DIR}/damaged`), { recursive: true, mode: 0o700 });
  const aside = resolveInside(home, `${CONTROL_DIR}/damaged/${name}-${now.toISOString().replace(/[:.]/g, "-")}-${randomBytes(3).toString("hex")}.json`);
  const put = (to: string, data: Buffer | string): void => {
    const fd = openSync(`${to}.tmp`, "w", 0o600);
    try {
      writeSync(fd, data as string);
      fsyncSync(fd);
    } finally {
      closeSync(fd);
    }
    replaceFile(`${to}.tmp`, to);
  };
  const old = readFileSync(file);
  // Looked at again at the last moment: the human may have repaired it by hand since the check.
  if (parseDoc(old.toString("utf8")) !== undefined && !loadPolicySettings(home, now).damaged.includes(name)) throw new Error("the document is sound again");
  put(aside, old);
  if (!readFileSync(aside).equals(old)) throw new Error("the copy of the damaged file is not whole");
  // The strict version will become the last good copy, so what the human had is kept beside the damaged file.
  if (copy !== undefined) put(aside.replace(/\.json$/, "-copy.json"), copy);
  if (text === undefined) rmSync(file);
  else put(file, text);
  return () => put(file, old);
}

const pretty = (value: object): string => `${JSON.stringify(value, null, 2)}\n`;

export const DOCUMENT_STEPS: Readonly<Record<string, Step>> = Object.freeze({
  "document.own": (ctx: StepContext) => {
    const name = docOf(ctx);
    if (!OWN_DOCS.includes(name)) throw new Error("not a document of ZenArch's own");
    const now = ctx.now();
    if (name === "budget-stops") return replace(ctx.home, name, undefined, now); // written again in seconds (budget-stop.ts)
    // The secrets already audited are in the audit log itself, so none is audited twice.
    const ids = auditBetween(ctx.home, new Date(now.getTime() - 2 * 86_400_000), now).filter((e) => e.action === "secret.written").map((e) => (e.detail as { record?: unknown } | undefined)?.record).filter((id) => typeof id === "string");
    return replace(ctx.home, name, pretty({ v: 1, ids }), now);
  },
  "document.safe": (ctx: StepContext) => {
    const name = docOf(ctx);
    const value = strictValue(ctx.home, name, ctx.now());
    if (!isStrict(name, value)) throw new Error("not proven strict");
    return replace(ctx.home, name, pretty(value), ctx.now(), readCopy(ctx.home, name)?.text);
  },
  "document.uncut": (ctx: StepContext) => {
    const name = docOf(ctx);
    const copy = readCopy(ctx.home, name);
    if (!HARMLESS_DOCS.includes(name) || copy === undefined || !isCut(readFileSync(resolveInside(ctx.home, `${CONTROL_DIR}/${name}.json`), "utf8"), copy.text)) throw new Error("not a cut of the last good copy");
    return replace(ctx.home, name, copy.text, ctx.now());
  },
  "document.restore": (ctx: StepContext) => {
    const name = docOf(ctx);
    const copy = readCopy(ctx.home, name);
    if (copy === undefined || name === "halt") throw new Error("no last good copy");
    return replace(ctx.home, name, copy.text, ctx.now());
  },
});

/** What a repair could use, for the evidence of the check. Read only. */
export function copyFacts(home: string, name: string, now: Date): { copy: boolean; cut: boolean; copyHours: number } {
  const copy = readCopy(home, name);
  if (copy === undefined) return { copy: false, cut: false, copyHours: -1 };
  const file = resolveInside(home, `${CONTROL_DIR}/${name}.json`);
  const text = existsSync(file) ? readFileSync(file, "utf8") : "";
  return { copy: true, cut: parseDoc(text) === undefined && isCut(text, copy.text), copyHours: Math.max(0, Math.round((now.getTime() - copy.at.getTime()) / 3_600_000)) };
}

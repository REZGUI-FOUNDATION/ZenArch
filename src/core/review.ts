// Review settings (P7-020, P7-027): the control document `review.json`, { v: 1, on, testCommands, reviewers }.
// Off by default: until the human turns the gate on, the checks only show and "done" works as in phase 3.
// `testCommands` add to the default list of review-checks.ts; `reviewers` maps a project folder to the
// reviewer ZenArch proposes for it (never picks alone). Only the human changes it; each change is audited
// (`review.change`, the names of the fields, never their values). A wrong-shaped document reads as the defaults.
import { AuditLog } from "./audit.ts";
import { readDoc, writeDoc } from "./control.ts";
import type { Source } from "./control.ts";

export const REVIEW_DOC = "review";
export const MAX_TEST_COMMANDS = 20;
export const MAX_COMMAND = 200;
export const MAX_REVIEWERS = 200;
const MAX_FOLDER = 500;
const REGISTER_ID = /^(session:[A-Za-z0-9-]{1,100}|agent:[^\s/]{1,200}\/[^\s]{1,200})$/;
const CONTROL = /[\u0000-\u001f\u007f]/;

export interface ReviewSettings { on: boolean; testCommands: string[]; reviewers: Record<string, string> }
export interface ReviewPatch { on?: unknown; testCommands?: unknown; reviewers?: unknown }

export const DEFAULT_REVIEW: Readonly<ReviewSettings> = Object.freeze({ on: false, testCommands: [], reviewers: {} });

const isCommand = (v: unknown): v is string => typeof v === "string" && v.trim() !== "" && v.length <= MAX_COMMAND && !CONTROL.test(v);
const isFolder = (k: string): boolean => k !== "" && k.length <= MAX_FOLDER && !CONTROL.test(k);

function checkCommands(v: unknown): string[] | undefined {
  if (!Array.isArray(v) || v.length > MAX_TEST_COMMANDS || !v.every(isCommand)) return undefined;
  return [...new Set(v.map((c: string) => c.trim().replace(/\s+/g, " ")))];
}

function checkReviewers(v: unknown): Record<string, string> | undefined {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return undefined;
  const entries = Object.entries(v);
  if (entries.length > MAX_REVIEWERS || !entries.every(([k, id]) => isFolder(k) && typeof id === "string" && REGISTER_ID.test(id))) return undefined;
  return Object.fromEntries(entries) as Record<string, string>;
}

/** The settings of a parsed document; each field that does not check falls back to its default. Pure. */
export function parseReview(doc: unknown): ReviewSettings {
  const d = typeof doc === "object" && doc !== null ? (doc as Record<string, unknown>) : {};
  return { on: d["on"] === true, testCommands: checkCommands(d["testCommands"]) ?? [], reviewers: checkReviewers(d["reviewers"]) ?? {} };
}

export function readReview(home: string): ReviewSettings {
  return parseReview(readDoc(home, REVIEW_DOC));
}

/** Change some fields; only the human may. Returns the new settings. */
export function setReview(home: string, source: Source, patch: ReviewPatch, now: Date = new Date()): ReviewSettings {
  if (source.kind !== "human") throw new Error("only the human changes the review settings");
  const next = readReview(home);
  const fields: string[] = [];
  if (patch.on !== undefined) {
    if (typeof patch.on !== "boolean") throw new Error("on is true or false");
    next.on = patch.on;
    fields.push("on");
  }
  if (patch.testCommands !== undefined) {
    const c = checkCommands(patch.testCommands);
    if (c === undefined) throw new Error(`at most ${MAX_TEST_COMMANDS} test commands, each 1 to ${MAX_COMMAND} characters on one line`);
    next.testCommands = c;
    fields.push("testCommands");
  }
  if (patch.reviewers !== undefined) {
    const r = checkReviewers(patch.reviewers);
    if (r === undefined) throw new Error(`reviewers map a folder to a register id, at most ${MAX_REVIEWERS}`);
    next.reviewers = r;
    fields.push("reviewers");
  }
  if (fields.length === 0) throw new Error("nothing to change");
  const doc = { v: 1, ...next };
  writeDoc(home, REVIEW_DOC, doc);
  new AuditLog(home).append({ actor: "board", action: "review.change", detail: { fields, on: next.on } }, { at: now });
  return next;
}

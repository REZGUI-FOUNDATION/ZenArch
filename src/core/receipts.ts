// Receipts (P3-008, P3-057): what a finished action left behind, in the control log `receipts`. The lead's
// claim and ZenArch's proof are separate fields: the claim is kept as given and never counts as proof; the
// proof is filled only from signals ZenArch recorded itself (P3-058). The fold is pure.
import { randomBytes } from "node:crypto";
import { appendRecord, readRecords } from "./control.ts";
import type { ControlRecord, Source } from "./control.ts";
import type { CheckResult } from "./review-checks.ts";

export const RECEIPT_LOG = "receipts";
/** The only source a receipt record may carry: a record from any other source is a problem, never a receipt. */
const WRITER: Source = { kind: "automation", id: "zenarch" };

export interface Claim {
  /** The lead's summary, as given (at most 1000 characters). Untrusted: shown escaped. */
  summary: string;
  /** The lead's Markdown report, as given. Untrusted: shown escaped, never as proof. */
  report?: string;
}

export interface Proof {
  /** Files the session edited, from file-edit tool events of the journal. */
  files: { path: string; exists: boolean }[];
  /** Shell commands of the session: ok is a PostToolUse event, failed a PostToolUseFailure one. */
  commands: { command: string; ok: boolean }[];
  /** The commit range of the project folder, when its head moved. */
  diff?: { from: string; to: string };
}

export interface Receipt {
  id: string;
  task?: string;
  action: string;
  askedBy: Source;
  ran: { kind: string; target: string };
  claim?: Claim;
  proof: Proof;
  /** What changed, in a few words. */
  effect: string;
  /** The native undo of the tool, shown to copy, never run; "none" when there is none. */
  undo: string;
  /** A review receipt (P7-022): the checks by rule and the verdict of the reviewer that did not do the work. */
  review?: Review;
  at: string;
}

export interface Review { checks: CheckResult[]; verdict?: "pass" | "fail"; by?: string }

export type ReceiptInput = Omit<Receipt, "id" | "at">;

export const MAX_SUMMARY = 1000;
export const MAX_REPORT = 64 * 1024;
const MAX_ITEMS = 500;
const MAX_TEXT = 2000;
const SHA = /^[0-9a-f]{40}([0-9a-f]{24})?$/;

const isText = (v: unknown, max = MAX_TEXT): v is string => typeof v === "string" && v.length <= max;
const obj = (v: unknown): Record<string, unknown> | undefined => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);

/** True when the proof holds at least one item a done gate can accept (files, commands or a diff). Pure. */
export function hasProof(proof: Proof): boolean {
  return proof.files.length > 0 || proof.commands.length > 0 || proof.diff !== undefined;
}

function checkProof(v: unknown): Proof | undefined {
  const p = obj(v);
  if (p === undefined || !Array.isArray(p["files"]) || !Array.isArray(p["commands"]) || p["files"].length > MAX_ITEMS || p["commands"].length > MAX_ITEMS) return undefined;
  const files = p["files"].map(obj);
  const commands = p["commands"].map(obj);
  if (files.some((f) => f === undefined || !isText(f["path"]) || f["path"] === "" || typeof f["exists"] !== "boolean")) return undefined;
  if (commands.some((c) => c === undefined || !isText(c["command"]) || typeof c["ok"] !== "boolean")) return undefined;
  const out: Proof = {
    files: files.map((f) => ({ path: f!["path"] as string, exists: f!["exists"] as boolean })),
    commands: commands.map((c) => ({ command: c!["command"] as string, ok: c!["ok"] as boolean })),
  };
  if (p["diff"] !== undefined) {
    const d = obj(p["diff"]);
    if (d === undefined || typeof d["from"] !== "string" || typeof d["to"] !== "string" || !SHA.test(d["from"]) || !SHA.test(d["to"])) return undefined;
    out.diff = { from: d["from"], to: d["to"] };
  }
  return out;
}

const CHECK_IDS = ["test-ran", "diff-exists", "paths-in-folder"];
const RESULTS = ["pass", "fail", "not-recorded"];

function checkReview(v: unknown): Review | undefined | "bad" {
  if (v === undefined) return undefined;
  const r = obj(v);
  if (r === undefined || !Array.isArray(r["checks"]) || r["checks"].length > CHECK_IDS.length) return "bad";
  const checks = r["checks"].map(obj);
  if (checks.some((c) => c === undefined || !CHECK_IDS.includes(c["id"] as string) || !RESULTS.includes(c["result"] as string) || !isText(c["why"]))) return "bad";
  if ((r["verdict"] !== undefined && r["verdict"] !== "pass" && r["verdict"] !== "fail") || (r["by"] !== undefined && !isText(r["by"], 200))) return "bad";
  const out: Review = { checks: checks.map((c) => ({ id: c!["id"], result: c!["result"], why: c!["why"] }) as CheckResult) };
  if (r["verdict"] !== undefined) out.verdict = r["verdict"] as "pass" | "fail";
  if (r["by"] !== undefined) out.by = r["by"] as string;
  return out;
}

function checkClaim(v: unknown): Claim | undefined | "bad" {
  if (v === undefined) return undefined;
  const c = obj(v);
  if (c === undefined || !isText(c["summary"], MAX_SUMMARY) || (c["report"] !== undefined && !isText(c["report"], MAX_REPORT))) return "bad";
  return c["report"] === undefined ? { summary: c["summary"] } : { summary: c["summary"], report: c["report"] as string };
}

/** The checked receipt fields, or a plain sentence saying what is wrong. Pure. */
export function checkReceipt(v: unknown): ReceiptInput | { error: string } {
  const r = obj(v);
  if (r === undefined) return { error: "the receipt is not an object" };
  const ran = obj(r["ran"]);
  const askedBy = obj(r["askedBy"]);
  if (!isText(r["action"], 100) || r["action"] === "") return { error: "the action is a short name" };
  if (r["task"] !== undefined && (typeof r["task"] !== "string" || !/^t-[0-9a-f]{8}$/.test(r["task"]))) return { error: "the task is a task id" };
  if (askedBy === undefined || !["human", "agent", "automation", "device"].includes(askedBy["kind"] as string) || (askedBy["id"] !== undefined && !isText(askedBy["id"], 200))) return { error: "askedBy is a source" };
  if (ran === undefined || !isText(ran["kind"], 100) || !isText(ran["target"])) return { error: "ran is { kind, target }" };
  const proof = checkProof(r["proof"]);
  if (proof === undefined) return { error: "the proof is { files, commands, diff? }" };
  const claim = checkClaim(r["claim"]);
  if (claim === "bad") return { error: `the claim is { summary (at most ${MAX_SUMMARY} characters), report? }` };
  if (!isText(r["effect"]) || !isText(r["undo"])) return { error: "effect and undo are short texts" };
  const review = checkReview(r["review"]);
  if (review === "bad") return { error: "the review is { checks, verdict?, by? }" };
  const out: ReceiptInput = { action: r["action"], askedBy: askedBy["id"] === undefined ? { kind: askedBy["kind"] as Source["kind"] } : { kind: askedBy["kind"] as Source["kind"], id: askedBy["id"] as string }, ran: { kind: ran["kind"] as string, target: ran["target"] as string }, proof, effect: r["effect"], undo: r["undo"] };
  if (r["task"] !== undefined) out.task = r["task"] as string;
  if (claim !== undefined) out.claim = claim;
  if (review !== undefined) out.review = review;
  return out;
}

/** The receipts from the log, oldest first, and the records that could not be applied. Pure. */
export function foldReceipts(records: readonly ControlRecord[]): { receipts: Receipt[]; problems: string[] } {
  const receipts: Receipt[] = [];
  const problems: string[] = [];
  const seen = new Set<string>();
  for (const r of records) {
    const byZenArch = r.source.kind === "automation" && r.source.id === WRITER.id;
    const checked = r.op !== "receipt.write" ? { error: "unknown change" } : !byZenArch ? { error: "only ZenArch writes receipts" } : checkReceipt(r.data);
    if ("error" in checked || seen.has(r.id)) { problems.push(`seq ${r.seq}: ${"error" in checked ? checked.error : "duplicate receipt"}`); continue; }
    seen.add(r.id);
    receipts.push({ id: r.id, ...checked, at: r.ts });
  }
  return { receipts, problems };
}

export function readReceipts(home: string): { receipts: Receipt[]; problems: string[] } {
  const read = readRecords(home, RECEIPT_LOG);
  const folded = foldReceipts(read.records);
  return { receipts: folded.receipts, problems: [...read.problems, ...folded.problems] };
}

/** Write a receipt; returns it. Only ZenArch writes receipts: the source is the automation that built it. */
export function writeReceipt(home: string, input: unknown, now?: Date): Receipt {
  const checked = checkReceipt(input);
  if ("error" in checked) throw new Error(checked.error);
  const id = `r-${randomBytes(4).toString("hex")}`;
  const rec = appendRecord(home, RECEIPT_LOG, { source: WRITER, op: "receipt.write", id, data: checked }, now);
  return { id, ...checked, at: rec.ts };
}

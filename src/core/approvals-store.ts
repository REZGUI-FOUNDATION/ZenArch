// Remembered approvals, "always allow" (P2-113, contract docs/design/P2-030-policy-engine.md, board answer 4).
// One document, <home>/control/approvals.json: `{ v: 1, approvals: [{ id, project, tool, command, ts }] }`.
// An approval matches only the same tool and the same command text in the same project, in normal mode. The
// project is the last part of the session's folder, the value the policy hook passes (src/sensors/policy.mjs).
// It is never saved for L3 or L4, and only the human source saves or removes one: any other source is
// refused, audited (`policy.refused`) and nothing is written. Each change is audited as `policy.change` with
// the id and the tool; the command text stays out of the audit log.
// The request on a card was redacted and cut by the hook, so a command with a secret or a very long one may
// never match the live request again: then the engine asks, as before. Nothing is ever widened by mistake.
import { randomBytes } from "node:crypto";
import { homedir } from "node:os";
import path from "node:path";
import { z } from "zod";

import { AuditLog } from "./audit.ts";
import { readDoc, type Source, writeDoc } from "./control.ts";
import { commandText, evaluate } from "../sensors/policy-engine.mjs";

export const APPROVALS_DOC = "approvals";
export const MAX_APPROVALS = 500;

const Approval = z.object({ id: z.string().regex(/^ap-[0-9a-f]{8}$/), project: z.string().min(1).max(1000), tool: z.string().min(1).max(200), command: z.string().min(1).max(10_000), ts: z.string() }).strict();
const Doc = z.object({ v: z.literal(1), approvals: z.array(Approval).max(MAX_APPROVALS) });
export type Approval = z.infer<typeof Approval>;

/** Thrown when an approval may not be saved; the message says why. */
export class ApprovalRefused extends Error {
  override name = "ApprovalRefused";
}

/** The saved approvals; none when the file is missing. A damaged file throws: nothing is guessed. */
export function readApprovals(home: string): Approval[] {
  const raw = readDoc(home, APPROVALS_DOC);
  if (raw === undefined) return [];
  const parsed = Doc.safeParse(raw);
  if (!parsed.success) throw new Error("the remembered approvals are damaged");
  return parsed.data.approvals;
}

function save(home: string, approvals: Approval[]): void {
  const doc: z.infer<typeof Doc> = { v: 1, approvals };
  writeDoc(home, APPROVALS_DOC, doc);
}

function human(audit: AuditLog, source: Source, now: Date): string {
  const who = `${source.kind}${source.id ? `:${source.id}` : ""}`;
  if (source.kind !== "human") {
    audit.append({ actor: who, action: "policy.refused", detail: { reason: "only the human saves or removes an approval" } }, { at: now });
    throw new ApprovalRefused(`only the human saves or removes an approval, not ${source.kind}`);
  }
  return who;
}

/** Remember "always allow" for one request: `{ tool, input, cwd }` as the card holds it. Returns the approval. */
export function addApproval(home: string, source: Source, request: { tool: string; input: unknown; cwd?: string | undefined }, now: Date = new Date(), userHome: string = homedir()): Approval {
  const audit = new AuditLog(home);
  const who = human(audit, source, now);
  if (request.cwd === undefined || request.cwd === "") throw new ApprovalRefused("the request names no project folder");
  const command = commandText(request.tool, request.input);
  if (command === "") throw new ApprovalRefused("the request has no command text to match");
  const project = path.basename(request.cwd);
  const { level } = evaluate({ tool: request.tool, input: request.input, cwd: request.cwd, project, home: userHome, data: home });
  if (level === "L3" || level === "L4") throw new ApprovalRefused(`"always allow" is never offered for ${level}`);
  const before = readApprovals(home);
  const same = before.find((a) => a.project === project && a.tool === request.tool && a.command === command);
  if (same !== undefined) return same;
  if (before.length >= MAX_APPROVALS) throw new ApprovalRefused(`at most ${MAX_APPROVALS} approvals; remove one in Settings first`);
  const approval: Approval = { id: `ap-${randomBytes(4).toString("hex")}`, project, tool: request.tool, command: command.slice(0, 10_000), ts: now.toISOString() };
  save(home, [...before, approval]);
  audit.append({ actor: who, action: "policy.change", detail: { list: "approvals", op: "add", id: approval.id, tool: approval.tool, level } }, { at: now });
  return approval;
}

/** Forget one approval by id. Returns the list after. */
export function removeApproval(home: string, source: Source, id: string, now: Date = new Date()): Approval[] {
  const audit = new AuditLog(home);
  const who = human(audit, source, now);
  const before = readApprovals(home);
  const gone = before.find((a) => a.id === id);
  if (gone === undefined) throw new ApprovalRefused("that approval is no longer saved");
  const after = before.filter((a) => a.id !== id);
  save(home, after);
  audit.append({ actor: who, action: "policy.change", detail: { list: "approvals", op: "remove", id, tool: gone.tool } }, { at: now });
  return after;
}

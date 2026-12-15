// The policy inbox (P2-037, contract docs/design/P2-030-policy-engine.md): the policy and decision hooks
// append one line per decision they act on; the server moves the lines to the hash-chained audit log, which
// keeps one writer. A line holds the time, session, tool, level, kind, rule, mode and decision: never the
// command text, a path or a file's content. Zero dependencies.
import { mkdirSync } from "node:fs";
import path from "node:path";
import { appendLine } from "./append-line.mjs";

/** The inbox file under the data home. The `policy` folder is protected by deny case D2. */
export const inboxFile = (data) => path.join(data, "policy", "inbox.jsonl");

const pick = (v, n) => (typeof v === "string" ? v.slice(0, n) : undefined);

/** One inbox entry, with only the allowed fields. Pure. */
export function inboxEntry(result, context, now = new Date()) {
  return {
    v: 1,
    ts: now.toISOString(),
    session: pick(context.session, 200),
    tool: pick(context.tool, 200),
    mode: context.mode === "godmode" ? "godmode" : "normal",
    source: pick(context.source, 20) ?? "agent",
    hook: pick(context.hook, 40),
    decision: result.decision,
    level: result.level,
    kind: result.kind,
    rule: pick(result.rule, 200),
    counted: context.counted === true ? true : undefined,
  };
}

/** Append one entry. Throws on a write error; the caller decides what that means. */
export function appendInbox(data, entry) {
  mkdirSync(path.dirname(inboxFile(data)), { recursive: true, mode: 0o700 });
  appendLine(inboxFile(data), `${JSON.stringify(entry)}\n`);
}

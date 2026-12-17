// A route that failed (P6-140): the answer carries { error, code, ref }. The ref is a short random id. It is also in the
// server log with the stack, which only the owner can read, so a person can give the ref and nobody else needs the stack.
// The register gets the code and the ref only: never the message, which can hold a path.
import { randomBytes } from "node:crypto";

import { DamagedDocument } from "../core/control.ts";
import { reportProblem } from "../core/problem-log.ts";
import { redact } from "../sensors/secrets.mjs";

export const newRef = (): string => randomBytes(4).toString("hex");

/** Where a line for the log goes: the standard error, which the log file holds. Replaced in tests. */
export const sink: { write: (line: string) => void } = { write: (line) => void process.stderr.write(`${line}\n`) };

function toLog(line: string): void {
  try {
    sink.write(redact(line).text);
  } catch {
    // silent: a closed log is not a reason to fail the answer
  }
}

/** Record a failed route and return what the answer carries. `e` is the error that was thrown, when there is one. */
export function routeFault(e?: unknown, why?: string): { code: string; ref: string } {
  const ref = newRef();
  const damaged = e instanceof DamagedDocument;
  const code = damaged ? "ZEN-DOC-01" : "ZEN-CORE-02";
  reportProblem(code, { part: damaged ? `control:${e.doc}` : undefined, detail: ref });
  toLog(`[fault ${ref}] ${code} ${e instanceof Error ? (e.stack ?? e.message) : (why ?? "a route answered 500")}`);
  return { code, ref };
}

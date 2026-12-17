// The errors nobody caught (P6-140). A promise that fails with nobody listening is recorded as ZEN-CORE-01 with a ref,
// and the server goes on. An exception that nobody caught leaves the process in a state nobody knows: it is recorded,
// then the process ends with code 1, as it did before, so the guardian sees a crash (a wanted end exits with 0) and
// starts the server again. The stack goes to the server log, never to the register. Installed by `zenarch serve` only.
import { reportProblem } from "../core/problem-log.ts";
import { newRef, sink } from "./fault.ts";
import { redact } from "../sensors/secrets.mjs";

export interface GuardTarget {
  on(event: "unhandledRejection" | "uncaughtException", fn: (e: unknown) => void): unknown;
  off(event: "unhandledRejection" | "uncaughtException", fn: (e: unknown) => void): unknown;
}

function note(kind: string, e: unknown): string {
  const ref = newRef();
  reportProblem("ZEN-CORE-01", { detail: ref });
  try {
    sink.write(redact(`[${kind} ${ref}] ZEN-CORE-01 ${e instanceof Error ? (e.stack ?? e.message) : "a value that is not an error was thrown"}`).text);
  } catch {
    // silent: the log is closed: the register has it
  }
  return ref;
}

/** Install both handlers; the returned function takes them off. `exit` and `target` are for tests. */
export function guardProcess(exit: (code: number) => void = (c) => process.exit(c), target: GuardTarget = process): () => void {
  const rejected = (e: unknown): void => void note("unhandled-rejection", e);
  const thrown = (e: unknown): void => {
    note("uncaught-exception", e);
    exit(1);
  };
  target.on("unhandledRejection", rejected);
  target.on("uncaughtException", thrown);
  return () => {
    target.off("unhandledRejection", rejected);
    target.off("uncaughtException", thrown);
  };
}

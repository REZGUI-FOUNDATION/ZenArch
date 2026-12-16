// The steps a repair may use (P6-096): a fixed list of functions in the core. A step gets the part and nothing from
// the outside; it copies what it changes and returns how to put it back. Their levels are in levels.ts.
import { AuditLog } from "../audit.ts";
import { startSegment } from "../audit-segment.ts";
import type { CheckContext } from "./check.ts";
import { DOCUMENT_STEPS } from "./documents.ts";
import { PART_STEPS } from "./parts.ts";

export interface StepContext extends CheckContext { part: string }
/** Puts back exactly what the step changed. */
export type Undo = () => void | Promise<void>;
export type Step = (ctx: StepContext) => Undo | Promise<Undo>;

export const STEP_FUNCTIONS: Readonly<Record<string, Step>> = Object.freeze({
  /** A new segment of the audit log. It is never taken back: no line of the log is ever deleted. */
  "audit.segment": (ctx: StepContext) => {
    const problem = new AuditLog(ctx.home).problem(ctx.now());
    if (problem === undefined) return () => undefined;
    startSegment(ctx.home, problem, ctx.now(), ctx.live.auditHead);
    return () => {
      throw new Error("an audit segment stays");
    };
  },
  ...DOCUMENT_STEPS,
  ...PART_STEPS,
});

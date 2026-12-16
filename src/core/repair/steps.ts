// The steps a repair may use (P6-096): a fixed list of functions in the core. A step gets the part and nothing from
// the outside; it copies what it changes and returns how to put it back. Their levels are in levels.ts.
import type { CheckContext } from "./check.ts";

export interface StepContext extends CheckContext { part: string }
/** Puts back exactly what the step changed. */
export type Undo = () => void | Promise<void>;
export type Step = (ctx: StepContext) => Undo | Promise<Undo>;

export const STEP_FUNCTIONS: Readonly<Record<string, Step>> = Object.freeze({});

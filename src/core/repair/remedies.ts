// Diagnosis and remedies as plain data (P6-096): from a symptom to a cause, and from a cause to the steps that may
// cure it. A remedy holds names only, so it survives a JSON file (P6-102) and can never carry a command, a path or
// an address. Its level is not written here: the core reads it from the steps (levels.ts). The order of the list is
// the order of the tries.
import type { PartState, Symptom } from "./check.ts";

export interface Remedy {
  id: string;
  symptom: Symptom;
  cause: string;
  /** Only for this part, for example `control:halt`. Without it, for every part with the symptom. */
  part?: string;
  /** Only when the evidence says exactly this. */
  when?: Record<string, string | number | boolean>;
  /** Step names from the core table. None: nothing to do but tell the human. */
  steps: string[];
}

export const REMEDIES: readonly Remedy[] = [
  { id: "audit-segment", symptom: "audit-tail-damaged", cause: "last-line-damaged", steps: ["audit.segment"] },
  // A clock that is a little behind is right again in a moment; only a real step back needs a segment.
  { id: "audit-clock-segment", symptom: "audit-clock-back", cause: "clock-went-back", when: { far: true }, steps: ["audit.segment"] },
  { id: "disk-tell", symptom: "disk-full", cause: "no-space", steps: [] },
  { id: "disk-tell", symptom: "disk-low", cause: "little-space", steps: [] },
];

/** The remedies for what a check found, in order. Plain rules, no model. Pure. */
export function diagnose(p: PartState, remedies: readonly Remedy[] = REMEDIES): Remedy[] {
  return remedies.filter((r) => r.symptom === p.symptom && (r.part === undefined || r.part === p.part) && Object.entries(r.when ?? {}).every(([k, v]) => p.evidence[k] === v));
}

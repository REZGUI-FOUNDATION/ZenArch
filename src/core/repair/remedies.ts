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
  /** Where it comes from, when it is not the core's own: learned on this PC, or shipped from the community (P6-102). Such a repair starts as "asks". */
  origin?: Origin;
  /** What it did elsewhere. It only orders repairs that ask, and never lets one run alone. */
  record?: { tries: number; successes: number };
}
export type Origin = "local" | "community";

export const REMEDIES: readonly Remedy[] = [
  { id: "audit-segment", symptom: "audit-tail-damaged", cause: "last-line-damaged", steps: ["audit.segment"] },
  // A clock that is a little behind is right again in a moment; only a real step back needs a segment.
  { id: "audit-clock-segment", symptom: "audit-clock-back", cause: "clock-went-back", when: { far: true }, steps: ["audit.segment"] },
  // A damaged document. The fixed remedies of the policy documents come first (SAFE_REPAIRS in levels.ts).
  { id: "halt-stopped", symptom: "document-damaged", cause: "document-damaged", part: "control:halt", steps: ["document.safe"] },
  { id: "policy-strict", symptom: "document-damaged", cause: "document-damaged", part: "control:policy", steps: ["document.safe"] },
  { id: "autonomy-strict", symptom: "document-damaged", cause: "document-damaged", part: "control:autonomy", when: { copy: true }, steps: ["document.safe"] },
  { id: "approvals-none", symptom: "document-damaged", cause: "document-damaged", part: "control:approvals", steps: ["document.safe"] },
  { id: "stops-again", symptom: "document-damaged", cause: "document-damaged", part: "control:budget-stops", steps: ["document.own"] },
  { id: "audited-again", symptom: "document-damaged", cause: "document-damaged", part: "control:secrets-audited", steps: ["document.own"] },
  ...["quiet-hours", "evals", "capture-rules"].map((doc): Remedy => ({ id: "document-uncut", symptom: "document-damaged", cause: "write-cut-short", part: `control:${doc}`, when: { cut: true }, steps: ["document.uncut"] })),
  // Anything else may hold a protection, or what the human just typed: ask.
  { id: "document-restore", symptom: "document-damaged", cause: "document-damaged", when: { copy: true }, steps: ["document.restore"] },
  { id: "document-tell", symptom: "document-damaged", cause: "no-good-copy", when: { copy: false }, steps: [] },
  { id: "index-remove", symptom: "index-unreadable", cause: "index-damaged", steps: ["index.remove"] },
  // The entries the human accepted at the setup may come back alone (with both switches); any other entry asks.
  ...(["sensors-missing", "sensors-partial", "sensors-moved"] as const).flatMap((symptom): Remedy[] => [
    { id: "sensors-put-back", symptom, cause: "entries-removed", when: { accepted: "yes" }, steps: ["sensors.restore"] },
    { id: "sensors-install", symptom, cause: "entries-changed", when: { accepted: "changed" }, steps: ["sensors.install"] },
    // No record of a yes: an older version wrote them, and this one wants more. Nobody removed anything.
    { id: "sensors-install", symptom, cause: symptom === "sensors-partial" ? "entries-new" : "entries-removed", when: { accepted: "unknown" }, steps: ["sensors.install"] },
  ]),
  { id: "sensors-tell", symptom: "sensors-silent", cause: "no-event", steps: [] },
  { id: "sensors-other-tell", symptom: "sensors-other-copy", cause: "other-copy", steps: [] },
  { id: "settings-tell", symptom: "settings-unreadable", cause: "settings-not-json", steps: [] },
  { id: "plugin-start", symptom: "plugin-stopped", cause: "crashed-too-often", steps: ["plugin.start"] },
  { id: "adapter-retry", symptom: "adapter-silent", cause: "no-answer", when: { silent: true }, steps: ["adapter.retry"] },
  { id: "adapter-tell", symptom: "adapter-silent", cause: "not-running", when: { silent: true }, steps: [] },
  { id: "model-tell", symptom: "model-none", cause: "no-model", steps: [] },
  { id: "disk-tell", symptom: "disk-full", cause: "no-space", steps: [] },
  { id: "disk-tell", symptom: "disk-low", cause: "little-space", steps: [] },
];

/** The remedies for what a check found, in order. Plain rules, no model. Pure. */
export function diagnose(p: PartState, remedies: readonly Remedy[] = REMEDIES): Remedy[] {
  return remedies.filter((r) => r.symptom === p.symptom && (r.part === undefined || r.part === p.part) && Object.entries(r.when ?? {}).every(([k, v]) => p.evidence[k] === v));
}

// The one table of problems (P6-140, docs/design/P6-139-nothing-silent.md part 1). A fault has four parts: a code
// `ZEN-<AREA>-<NN>`, one plain sentence, what ZenArch does about it, and one button. The rows are in problems-table.ts;
// here are their shape, the lookups and the words that map an old symptom or a gateway error to a code. Pure.
// A code is never reused: a retired code is added to RETIRED and its row removed; a test holds both lists.
import type { ErrorCode } from "./local-model-client.ts";
import type { Symptom } from "./repair/check.ts";
import { ACTIONS, ROWS } from "./problems-table.ts";
import type { Action, Level } from "./problems-table.ts";

export { ACTIONS };
export type { Action, Level };

export const CODE_FORMAT = /^ZEN-[A-Z]{2,8}-\d{2}$/;
/** Codes that were once in the table and are not any more. They are never given again. */
export const RETIRED: readonly string[] = [];

export interface Words { en: string; ar: string }
export interface Problem { code: string; level: Level; sentence: Words; doing: Words; action: Action }

const TABLE = new Map<string, Problem>(ROWS.map(([code, level, action, en, ar, doingEn, doingAr]) => [code, { code, level, action, sentence: { en, ar }, doing: { en: doingEn, ar: doingAr } }]));

export const ALL_PROBLEMS: readonly Problem[] = [...TABLE.values()];
export const isCode = (code: unknown): code is string => typeof code === "string" && TABLE.has(code);
export const problemOf = (code: string): Problem | undefined => TABLE.get(code);

/** The code of a failure of the gateway client, one for each reason. */
export const CHAT_CODE = {
  unreachable: "ZEN-CHAT-01", "key-refused": "ZEN-CHAT-02", "no-model": "ZEN-CHAT-03", quota: "ZEN-CHAT-04", slow: "ZEN-CHAT-05",
  "cut-off": "ZEN-CHAT-06", empty: "ZEN-CHAT-07", stopped: "ZEN-CHAT-08", "gateway-error": "ZEN-CHAT-09", "bad-answer": "ZEN-CHAT-10",
} as const satisfies Record<ErrorCode, string>;

/** The code of a symptom that a check or the guardian named. */
export const SYMPTOM_CODE = {
  "disk-low": "ZEN-DISK-01", "disk-full": "ZEN-DISK-02", "audit-tail-damaged": "ZEN-AUDIT-01", "audit-clock-back": "ZEN-AUDIT-02",
  "document-damaged": "ZEN-DOC-01", "index-unreadable": "ZEN-INDEX-01", "sensors-missing": "ZEN-SENS-01", "sensors-partial": "ZEN-SENS-02",
  "sensors-moved": "ZEN-SENS-03", "sensors-other-copy": "ZEN-SENS-04", "sensors-silent": "ZEN-SENS-05", "settings-unreadable": "ZEN-SENS-06",
  "plugin-stopped": "ZEN-PLUG-01", "adapter-silent": "ZEN-ADAPT-01", "check-failed": "ZEN-CHECK-01", "check-slow": "ZEN-CHECK-02",
  "model-none": "ZEN-MODEL-01", "server-stopped": "ZEN-GUARD-01", "server-frozen": "ZEN-GUARD-02",
} as const satisfies Record<Symptom, string>;

/** The line a terminal ends with: the code and what to type next (P6-143). `type` is a command, or undefined for none. */
export function codeLine(code: string, type?: string): string {
  const p = problemOf(code);
  return `${code}${p === undefined ? "" : `: ${p.doing.en}`}${type === undefined ? "" : ` Type: ${type}`}`;
}

// The Claude model and effort picked under the box (P1-040). Kept in the browser; used when a new Claude chat
// starts (the server allow-lists the same words, P1-039). A running session keeps the model it started with.
export const CLAUDE_MODELS = ["fable", "opus", "sonnet", "haiku"] as const;
export const EFFORTS = ["low", "medium", "high", "xhigh", "max"] as const;
export type ClaudeModel = (typeof CLAUDE_MODELS)[number];
export type Effort = (typeof EFFORTS)[number];
export interface ClaudeChoice { model?: ClaudeModel; effort?: Effort }

const KEY = "zenarch:claude-choice";

/** A stored value, field by field; anything unknown is dropped. Pure. */
export function parseChoice(raw: string | null): ClaudeChoice {
  let v: unknown;
  try {
    v = JSON.parse(raw ?? "{}");
  } catch {
    return {};
  }
  const o = typeof v === "object" && v !== null ? (v as Record<string, unknown>) : {};
  const out: ClaudeChoice = {};
  if ((CLAUDE_MODELS as readonly unknown[]).includes(o["model"])) out.model = o["model"] as ClaudeModel;
  if ((EFFORTS as readonly unknown[]).includes(o["effort"])) out.effort = o["effort"] as Effort;
  return out;
}

export function readChoice(): ClaudeChoice {
  try {
    return parseChoice(localStorage.getItem(KEY));
  } catch {
    return {};
  }
}

export function saveChoice(c: ClaudeChoice): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(c));
  } catch {
    // private mode: the choice lasts for this page only
  }
}

/** The display name of a model alias: "opus" becomes "Opus". Pure. */
export const modelName = (m: ClaudeModel): string => m.charAt(0).toUpperCase() + m.slice(1);

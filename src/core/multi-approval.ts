// Multi-approval (task P10-048, design docs/design/P10-040-many-humans.md, board answer Q23 A of 15/12/2026).
// Pure: settings and answers in, a verdict out. When more than one human may approve, an L3 action needs two
// distinct approvers and an L2 action one; the owner may raise the count per kind of action, never below one and
// never above the number of approvers. The same human answering twice counts once; one deny ends the request.

export type Level = "L0" | "L1" | "L2" | "L3" | "L4";
export interface Answer { human: string; answer: "allow" | "deny"; at: string }
export interface Tally { state: "waiting" | "approved" | "denied"; by: string[]; missing: number; deniedBy?: string }

/** The default number of approvals for a level, with `approvers` humans who may approve (the owner counts). */
export function defaultRequired(level: Level, approvers: number): number {
  if (level === "L4") return Number.POSITIVE_INFINITY;
  if (level === "L3" && approvers > 1) return 2;
  return 1;
}

/**
 * How many approvals one action needs: the default for its level, or the owner's count for its kind when that is
 * higher. A count below one or above the number of approvers is refused with a sentence. Pure.
 */
export function required(level: Level, kind: string, raised: Readonly<Record<string, number>>, approvers: number): number {
  const base = defaultRequired(level, approvers);
  const own = raised[kind];
  return own === undefined ? base : Math.max(base, own);
}

/** Check the owner's counts before they are saved. Pure. */
export function checkRaised(raised: unknown, approvers: number): Record<string, number> | { error: string } {
  if (typeof raised !== "object" || raised === null || Array.isArray(raised)) return { error: "the counts are an object of kind to number" };
  const out: Record<string, number> = {};
  for (const [kind, n] of Object.entries(raised)) {
    if (!/^[a-z][a-z0-9-]{0,39}$/.test(kind)) return { error: `${kind} is not a kind of action` };
    if (typeof n !== "number" || !Number.isInteger(n) || n < 1) return { error: `${kind}: at least one approval` };
    if (n > approvers) return { error: `${kind}: ${n} approvals, but only ${approvers} humans may approve` };
    out[kind] = n;
  }
  return out;
}

/** The verdict of the answers so far, oldest first; only humans in `approvers` count. Pure. */
export function tally(answers: readonly Answer[], need: number, approvers: ReadonlySet<string>): Tally {
  const by: string[] = [];
  for (const a of answers) {
    if (!approvers.has(a.human)) continue;
    if (a.answer === "deny") return { state: "denied", by, missing: 0, deniedBy: a.human };
    if (!by.includes(a.human)) by.push(a.human);
  }
  const missing = Math.max(0, need - by.length);
  return { state: missing === 0 ? "approved" : "waiting", by, missing };
}

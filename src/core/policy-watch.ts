// The first three days of the policy (P2-115, contract docs/design/P2-030-policy-engine.md): the policy starts
// `watching`. The deny lists hold from the first minute; what would have asked is only counted (the hook writes
// `counted: true`). After three days ZenArch shows the counts per rule, and the human turns the policy on.
// It never turns itself on.
import { existsSync, readdirSync, readFileSync } from "node:fs";

import { AuditLog } from "./audit.ts";
import { readDoc, writeDoc } from "./control.ts";
import { resolveInside } from "./paths.ts";
import { POLICY_DOC, readPolicy } from "./policy-store.ts";

export const WATCH_DAYS = 3;
const DAY_MS = 86_400_000;

/** Write the start of the watch once, when there is no policy document yet. True when it wrote one. */
export function ensureWatchStart(home: string, now: Date = new Date()): boolean {
  if (readDoc(home, POLICY_DOC) !== undefined) return false;
  const doc = { v: 1, state: "watching", since: now.toISOString(), godmode: true };
  writeDoc(home, POLICY_DOC, doc);
  new AuditLog(home).append({ actor: "zenarch", action: "policy.watch-start", detail: { since: doc.since } }, { at: now });
  return true;
}

export interface WatchSummary {
  state: "watching" | "on";
  since: string | undefined;
  /** Whole days left in the watch (0 once three days have passed). */
  daysLeft: number;
  /** True once three days have passed: the screen offers to turn the policy on. */
  ready: boolean;
  /** Per rule: how many actions would have asked (counted) and how many were refused. */
  rules: { rule: string; counted: number; denied: number }[];
}

/** The watch and its counts, read from the audit log. */
export function watchSummary(home: string, now: Date = new Date()): WatchSummary {
  const policy = readPolicy(home);
  const since = policy.since;
  const passed = since === undefined ? 0 : now.getTime() - Date.parse(since);
  const daysLeft = Math.max(0, Math.ceil((WATCH_DAYS * DAY_MS - passed) / DAY_MS));
  const counts = new Map<string, { counted: number; denied: number }>();
  const dir = resolveInside(home, "audit");
  const days = existsSync(dir) ? readdirSync(dir).filter((n) => /^\d{4}-\d{2}-\d{2}\.jsonl$/.test(n)).sort() : [];
  for (const name of days) {
    if (since !== undefined && name.slice(0, 10) < since.slice(0, 10)) continue;
    for (const line of readFileSync(resolveInside(home, `audit/${name}`), "utf8").split("\n")) {
      if (!line.includes('"action":"policy.')) continue;
      let e: { action?: unknown; detail?: { rule?: unknown; counted?: unknown } };
      try {
        e = JSON.parse(line) as typeof e;
      } catch {
        continue;
      }
      const rule = typeof e.detail?.rule === "string" ? e.detail.rule : undefined;
      if (rule === undefined) continue;
      const c = counts.get(rule) ?? { counted: 0, denied: 0 };
      if (e.action === "policy.ask" && e.detail?.counted === true) c.counted++;
      else if (e.action === "policy.deny") c.denied++;
      else continue;
      counts.set(rule, c);
    }
  }
  const rules = [...counts].map(([rule, c]) => ({ rule, ...c })).sort((a, b) => b.counted + b.denied - (a.counted + a.denied) || a.rule.localeCompare(b.rule));
  return { state: policy.state, since, daysLeft, ready: policy.state === "watching" && since !== undefined && daysLeft === 0, rules };
}

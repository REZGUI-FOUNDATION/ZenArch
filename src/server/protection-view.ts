// The protection level of each session as the register shows it (P6-151). Reads the policy lines of the audit log
// for the same days as the journal window, the hook entries of the settings file and the policy document;
// then hands everything to the pure `protectionLevels`. Read only.
import { readFileSync } from "node:fs";
import { installedGuards } from "../adapters/claude-code/hooks-installed.ts";
import { auditFiles } from "../core/audit-files.ts";
import type { JournalRecord } from "../core/journal.ts";
import { resolveInside } from "../core/paths.ts";
import { readPolicy } from "../core/policy-store.ts";
import { protectionLevels } from "../core/protection.ts";
import type { PolicyLine, Protection } from "../core/protection.ts";

/** The `policy.*` lines of the audit days from `fromDay` (UTC, `YYYY-MM-DD`) on. A torn line is skipped. */
function policyLines(home: string, fromDay: string): PolicyLine[] {
  const out: PolicyLine[] = [];
  for (const { name, day } of auditFiles(home)) {
    if (day < fromDay) continue;
    for (const line of readFileSync(resolveInside(home, `audit/${name}`), "utf8").split("\n")) {
      if (!line.includes('"action":"policy.')) continue;
      try {
        const e = JSON.parse(line) as { actor?: unknown; action?: unknown; detail?: unknown };
        if (typeof e.actor === "string" && typeof e.action === "string") out.push({ actor: e.actor, action: e.action, detail: e.detail });
      } catch {
        // silent: a line that is not JSON has no answer to count
      }
    }
  }
  return out;
}

/** The level of each session of `records`, by session id. A part that cannot be read is not guessed: it adds nothing. */
export function protectionView(home: string, records: readonly JournalRecord[], from: Date, settingsFile: string | undefined): Map<string, Protection> {
  let lines: PolicyLine[] = [];
  try {
    lines = policyLines(home, from.toISOString().slice(0, 10));
  } catch {
    // silent: an unreadable audit log shows no answers, so no session reads "guarded" by guess
  }
  let godmodeOn = false;
  try {
    godmodeOn = readPolicy(home).godmode;
  } catch {
    // silent: a damaged policy turns godmode off (docs/policy.md)
  }
  const levels = protectionLevels({ records, lines, installed: settingsFile === undefined ? undefined : installedGuards(settingsFile), godmodeOn });
  return new Map([...levels].map(([id, p]) => [id, forUser(p)]));
}

/** The level as the person sees it. Board decision of 18/12/2026 (audit, section 3): the godmode mark "checked with test
 *  payloads only" is not shown; the core keeps the flag (`godmodeTestOnly`, GODMODE_LIVE_CHECKED) until P2-117 is done. */
export function forUser(p: Protection): Protection {
  if (p.godmodeTestOnly === undefined) return p;
  const { godmodeTestOnly: _hidden, ...shown } = p;
  return shown;
}

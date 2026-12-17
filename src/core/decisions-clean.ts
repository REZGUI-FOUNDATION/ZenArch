// Clean the decision folders (P2-006, #177). The hook removes its own pending and answer files when it
// ends, so files stay behind only when it was killed, or when an answer came after the hook gave up.
// A file is removed when it is older than the longest hook wait (120 s) plus a minute of grace, so a hook
// that is still waiting never loses its files. Only plain files in the two folders; links and folders stay.
import { lstatSync, readdirSync, rmSync } from "node:fs";
import { resolveInside } from "./paths.ts";

/** decide.mjs never waits longer than this (MAX_WAIT_MS there). */
export const LONGEST_WAIT_MS = 120_000;
export const GRACE_MS = 60_000;
export const CLEAN_EVERY_MS = 60_000;

/** Remove stale files from decisions/pending and decisions/answers; returns how many were removed. */
export function cleanDecisions(home: string, now: Date = new Date()): number {
  const cutoff = now.getTime() - LONGEST_WAIT_MS - GRACE_MS;
  let removed = 0;
  for (const sub of ["decisions/pending", "decisions/answers"]) {
    let names: string[];
    try {
      names = readdirSync(resolveInside(home, sub));
    } catch {
      // silent: no folder yet: nothing to clean
      continue; // no folder yet
    }
    for (const name of names) {
      try {
        const file = resolveInside(home, `${sub}/${name}`);
        const stat = lstatSync(file);
        if (!stat.isFile() || stat.mtimeMs > cutoff) continue;
        rmSync(file, { force: true });
        removed++;
      } catch {
        // silent: gone already, or refused by resolveInside: leave it
      }
    }
  }
  return removed;
}

/** Clean now, then every minute until stop() is called. The timer never keeps the process alive. */
export function startDecisionCleaner(home: string, everyMs: number = CLEAN_EVERY_MS): { stop(): void } {
  const run = () => {
    try {
      cleanDecisions(home);
    } catch {
      // silent: a cleaning failure never stops the server
    }
  };
  run();
  const timer = setInterval(run, everyMs);
  timer.unref();
  return { stop: () => clearInterval(timer) };
}

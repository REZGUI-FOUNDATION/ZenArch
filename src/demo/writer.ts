// Demo home: writes the seed once, then appends one demo step every few seconds.
// It only ever writes inside the home it is given (the demo command refuses the real one).
import { mkdirSync, writeFileSync } from "node:fs";
import { Journal } from "../core/journal.ts";
import { resolveInside } from "../core/paths.ts";
import { demoRateLimits, demoSeed, demoStep, type DemoRecord } from "./scenario.ts";

export const DEMO_MARKER = "DEMO";

function add(journal: Journal, record: DemoRecord): void {
  journal.append(record.type, record.data, { source: record.source, at: record.at });
}

/** Write the seed records (with their own times), the rate-limits file and the DEMO marker. */
export function seedDemoHome(home: string, now: Date): void {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const journal = new Journal(home);
  for (const record of demoSeed(now)) add(journal, record);
  mkdirSync(resolveInside(home, "sensors"), { recursive: true, mode: 0o700 });
  writeFileSync(resolveInside(home, "sensors/rate-limits.json"), `${JSON.stringify(demoRateLimits(now))}\n`, { mode: 0o600 });
  writeFileSync(resolveInside(home, DEMO_MARKER), "Demo data. Nothing here is real.\n", { mode: 0o600 });
}

/** The seed leaves the permission prompt open; the cycle raises the next one at step 9 and clears it at step 0, so starting at 11 keeps it on screen for a while first. */
export const DEMO_START_STEP = 11;

/** Append demoStep(n, now) every `intervalMs` (default 3 s), from `startStep`. The timer never keeps the process alive. */
export function startDemoWriter(home: string, options: { intervalMs?: number; startStep?: number } = {}): { stop(): void } {
  const journal = new Journal(home);
  let n = options.startStep ?? DEMO_START_STEP;
  const timer = setInterval(() => {
    for (const record of demoStep(n++, new Date())) add(journal, record);
  }, options.intervalMs ?? 3000);
  timer.unref();
  return { stop: () => clearInterval(timer) };
}

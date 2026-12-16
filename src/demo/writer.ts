// Demo home: writes the seed once, then appends one demo step every few seconds.
// It only ever writes inside the home it is given (the demo command refuses the real one).
import { mkdirSync, writeFileSync } from "node:fs";
import { Journal } from "../core/journal.ts";
import { resolveInside } from "../core/paths.ts";
import { createTask, moveTask, openStep, type Assignee } from "../core/tasks.ts";
import { demoRateLimits, demoSeed, demoStep, type DemoRecord } from "./scenario.ts";

export const DEMO_MARKER = "DEMO";

const YOU = { kind: "human" } as const;
const LEAD: Assignee = { kind: "lead", agent: "demo-model" };

/** One fake task in each state of the board, the last one closed by hand so its "no evidence" label shows. */
function seedTasks(home: string, now: Date): void {
  const ago = (minutes: number): Date => new Date(now.getTime() - minutes * 60_000);
  const add = (minutes: number, title: string, goal: string, project: string, assignee: Assignee = YOU): string =>
    createTask(home, YOU, { title, goal, project, assignee }, {}, ago(minutes)).id;
  add(12, "Demo: try a darker header", "Two versions side by side, then pick one.", "shop-site");
  moveTask(home, YOU, add(50, "Demo: list the API errors in one page", "Every error code, what it means, what to do.", "api", LEAD), "ready", ago(45));
  moveTask(home, YOU, add(95, "Demo: make the checkout page faster", "The page opens in under one second on a phone.", "shop-site", LEAD), "doing", ago(90));
  const waiting = add(130, "Demo: publish the release post", "The post is online, with one picture.", "blog", LEAD);
  moveTask(home, YOU, waiting, "waiting", ago(60));
  openStep(home, YOU, waiting, "Choose the picture for the top of the post", ago(59));
  moveTask(home, YOU, add(240, "Demo: check the new sign-in form", "Wrong passwords give a clear message.", "api", LEAD), "review", ago(25));
  moveTask(home, YOU, add(1500, "Demo: rename the old docs folder", "No broken links are left.", "docs"), "done", ago(1400));
}

function add(journal: Journal, record: DemoRecord): void {
  journal.append(record.type, record.data, { source: record.source, at: record.at });
}

/** Write the seed records (with their own times), the rate-limits file and the DEMO marker. */
export function seedDemoHome(home: string, now: Date): void {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const journal = new Journal(home);
  for (const record of demoSeed(now)) add(journal, record);
  seedTasks(home, now);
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

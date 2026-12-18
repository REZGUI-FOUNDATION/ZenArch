// The timer of the plan runner (P7-093, P7-094): every few seconds, and at once on a kick, it ticks each plan that
// can run (core/operation-runner.ts). One round at a time. It tells the live stream when a plan moved. It runs
// no model and no shell line: a step's work is done by the agent it was given to.
import { tickAll } from "../core/operation-runner.ts";
import type { RunnerPorts } from "../core/operation-runner.ts";

export const PLAN_TICK_MS = 5000;

export interface PlanRunner { kick(): void; stop(): void }

export function startPlanRunner(home: string, ports: RunnerPorts, o: { intervalMs?: number; changed?: () => void } = {}): PlanRunner {
  let running = false;
  let again = false;
  const round = async (): Promise<void> => {
    if (running) {
      again = true;
      return;
    }
    running = true;
    try {
      const results = await tickAll(home, ports);
      if (Object.values(results).some((r) => r.started.length + r.checking.length + r.done.length + r.sentBack.length + r.failed.length > 0 || r.paused !== undefined || r.finished === true)) o.changed?.();
    } catch {
      // silent: a tick that fails is tried again at the next one; the operation log keeps the truth
    } finally {
      running = false;
    }
    if (again) {
      again = false;
      void round();
    }
  };
  const timer = setInterval(() => void round(), o.intervalMs ?? PLAN_TICK_MS);
  timer.unref();
  return { kick: () => void round(), stop: () => clearInterval(timer) };
}

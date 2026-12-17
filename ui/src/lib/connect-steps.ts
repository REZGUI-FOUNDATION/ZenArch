// The steps of POST /api/assistant/connect, shown as they really happen (P6-134): one pure reducer over the ndjson lines.
// No timing is made up here: a row moves only when the server says so. The key is never a field of any of these shapes.

export type StepId = "reach" | "model" | "hello" | "check";
export const STEPS: readonly StepId[] = ["reach", "model", "hello", "check"];
export type StepState = "wait" | "now" | "done" | "failed";

export interface CheckRow { id: string; state: "ok" | "weak" | "broken" | "off"; more?: string }
export interface Arrived { thread: string; gatewayId: string; model: string; automatic: boolean }

export interface Run {
  steps: Record<StepId, StepState>;
  /** The model that answers, once chosen. */
  model?: string;
  automatic?: boolean;
  /** The step that failed (the key step counts as the first one) and the server's code. */
  fail?: { step: StepId | "key"; code: string };
  arrived?: Arrived;
  /** The key was sent with this try. */
  sentKey: boolean;
}

export const start = (sentKey: boolean): Run => ({ steps: { reach: "wait", model: "wait", hello: "wait", check: "wait" }, sentKey });

const obj = (v: unknown): Record<string, unknown> | undefined => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);

/** One ndjson line to a line object; undefined for an empty or broken one. */
export function parseLine(text: string): Record<string, unknown> | undefined {
  try { return obj(JSON.parse(text)); } catch { return undefined; } // silent: a broken line is skipped; the run ends with its own error line
}

/** The run after one line. The `key` step belongs to the first row: reaching the gateway and asking for a key are one moment. */
export function reduceRun(run: Run, line: Record<string, unknown>): Run {
  if (line["done"] === true && typeof line["thread"] === "string" && typeof line["gatewayId"] === "string") {
    return { ...run, arrived: { thread: line["thread"], gatewayId: line["gatewayId"], model: String(line["model"] ?? ""), automatic: line["automatic"] === true }, steps: { reach: "done", model: "done", hello: "done", check: "done" } };
  }
  const step = line["step"];
  const state = line["state"];
  if (typeof step !== "string" || typeof state !== "string") return run;
  const id: StepId | undefined = step === "key" ? "reach" : STEPS.find((s) => s === step);
  if (id === undefined) return run;
  if (state === "failed") {
    const code = typeof line["code"] === "string" ? line["code"] : "error";
    // A key that is wanted: the gateway was reached, so the first row is done and the sentence says the rest.
    return { ...run, steps: { ...run.steps, [id]: step === "key" ? "done" : "failed" }, fail: { step: step as StepId | "key", code } };
  }
  if (state !== "now" && state !== "done") return run;
  // The reach row ends with the key step, which follows it at once.
  const mark = step === "reach" && state === "done" ? "now" : state;
  const next: Run = { ...run, steps: { ...run.steps, [id]: mark } };
  if (step === "model" && state === "done" && typeof line["model"] === "string") { next.model = line["model"]; next.automatic = line["automatic"] === true; }
  if (step === "hello" && typeof line["model"] === "string") next.model = line["model"];
  return next;
}

/** The key field is shown when the gateway asked for a key or refused the one sent, at any step: some gateways list their
 *  models freely but want a key to chat, so a refused hello with no key sent shows it too. */
export function wantsKey(run: Run): boolean {
  const code = run.fail?.code;
  return code === "needs-key" || code === "key-refused";
}

/** True while a line has not ended the run. */
export const running = (run: Run): boolean => run.fail === undefined && run.arrived === undefined;

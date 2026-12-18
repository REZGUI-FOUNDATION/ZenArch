// zenarch metrics [--json] (P6-155): ZenArch's numbers, made from the files of the data home (journal, audit log,
// control state), so it needs no running server. Each number prints its cases; under five cases it says "not enough yet".
import { codeLine } from "../core/problems.ts";
import { METRIC_IDS } from "../core/metrics.ts";
import type { Metric, MetricId, MetricsView } from "../core/metrics.ts";
import { readMetrics } from "../core/metrics-read.ts";
import { zenarchHome } from "../core/paths.ts";
import type { Io } from "./main.ts";

const USAGE = "Usage: zenarch metrics [--json]";
const NAME: Record<MetricId, string> = {
  "first-reply": "Time to first reply (from the end of the connect)",
  "verified-success": "Verified success (done with proof, of tasks done)",
  "human-help": "Human help (decisions and send-backs per finished task)",
  "repair-success": "Repair success (repairs that worked, of repairs tried)",
  "unknown-time": "Unknown time (share of session time with no signal, not waiting for you)",
  "guard-tests": "Guard tests (cases refused, of cases tried)",
};

/** The value of one number in words. Pure. */
export function valueText(m: Metric): string {
  if (m.state === "not-available") return "not recorded yet";
  if (m.state === "not-run") return "not run yet";
  const cases = `${m.cases} case${m.cases === 1 ? "" : "s"}`;
  // Incidents where ZenArch only told the human were no repair try: said apart, never as failures.
  const told = m.told !== undefined && m.told > 0 ? `; ${m.told} only told` : "";
  if (m.state === "not-enough" || m.value === null) return `not enough yet (${cases}, needs 5${told})`;
  if (m.unit === "ms") return `${(m.value / 1000).toFixed(1)} s (${cases})`;
  if (m.unit === "per-task") return `${m.value.toFixed(2)} per task (${cases})`;
  // Unknown time is a share of time, not "X of Y cases": each case is one session.
  if (m.id === "unknown-time") return `${Math.round(m.value * 100)} % of session time is unknown, over ${m.cases} session${m.cases === 1 ? "" : "s"}`;
  if (m.id === "repair-success") return `${Math.round(m.value * 100)} % (${m.counted ?? 0} of ${m.cases} tried${told})`;
  return m.counted === undefined ? `${Math.round(m.value * 100)} % (${cases})` : `${Math.round(m.value * 100)} % (${m.counted} of ${cases})`;
}

/** The numbers as a table. Pure. */
export function metricsTable(view: MetricsView): string {
  const rows = METRIC_IDS.map((id) => [NAME[id], valueText(view.metrics.find((m) => m.id === id)!)] as const);
  const width = Math.max(...rows.map((r) => r[0].length));
  return rows.map(([n, v]) => `${n.padEnd(width)}  ${v}`).join("\n");
}

export function runMetrics(args: string[], io: Io): number {
  if (args.some((a) => a !== "--json")) {
    io.err(USAGE);
    return 2;
  }
  try {
    const view = readMetrics(zenarchHome());
    io.out(args.includes("--json") ? JSON.stringify(view, null, 2) : metricsTable(view));
    return 0;
  } catch {
    io.err(codeLine("ZEN-CORE-01", "zenarch metrics"));
    return 1;
  }
}

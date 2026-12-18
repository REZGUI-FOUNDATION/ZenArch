// The numbers card of the Health page (P6-155): the object of GET /api/metrics and the words for each number. Pure, but
// for `readMetrics`. The sums are made on the server (src/core/metrics.ts); nothing is counted here.
import type { T } from "./i18n.ts";

export type MetricId = "first-reply" | "verified-success" | "human-help" | "repair-success" | "unknown-time" | "guard-tests";
export interface Metric {
  id: MetricId;
  state: "ok" | "not-enough" | "not-available" | "not-run";
  cases: number;
  value: number | null;
  unit: "ms" | "share" | "per-task";
  counted?: number;
  /** Repair success only: incidents where ZenArch only told the human (no try), shown apart. */
  told?: number;
}
export interface Metrics { v: 1; at: string; min: number; metrics: Metric[] }

const IDS: readonly string[] = ["first-reply", "verified-success", "human-help", "repair-success", "unknown-time", "guard-tests"];

/** The object from the server, or undefined when it is not the shape the page knows. */
export function toMetrics(raw: unknown): Metrics | undefined {
  const o = typeof raw === "object" && raw !== null ? (raw as Partial<Metrics>) : {};
  if (o.v !== 1 || typeof o.min !== "number" || !Array.isArray(o.metrics)) return undefined;
  const metrics = o.metrics.filter((m): m is Metric => typeof m === "object" && m !== null && IDS.includes((m as Metric).id) && typeof (m as Metric).cases === "number");
  return { v: 1, at: String(o.at ?? ""), min: o.min, metrics };
}

export async function readMetrics(doFetch: typeof fetch = fetch): Promise<Metrics | undefined> {
  try {
    const res = await doFetch("/api/metrics", { credentials: "same-origin", cache: "no-store" });
    return res.ok ? toMetrics(await res.json()) : undefined;
  } catch {
    // silent: a read: no answer means the card says the numbers did not load
    return undefined;
  }
}

const one = (n: number): string => String(Math.round(n * 10) / 10);

/** The big text of one number: its value, or why there is none. */
export function valueWords(m: Metric, t: T): string {
  if (m.state === "not-available") return t("metrics.not-available");
  if (m.state === "not-run") return t("metrics.not-run");
  if (m.state === "not-enough" || m.value === null) return t("metrics.not-enough");
  if (m.unit === "ms") return t("metrics.sec", { n: one(m.value / 1000) });
  if (m.unit === "per-task") return t("metrics.per-task", { n: (Math.round(m.value * 100) / 100).toString() });
  return t("metrics.percent", { n: Math.round(m.value * 100) });
}

/** The small line under it: the count of cases, and for a share what counted. Empty when nothing was counted or known. */
export function casesWords(m: Metric, t: T): string {
  if (m.state === "not-available" || (m.state === "not-run" && m.cases === 0)) return "";
  // Unknown time is a share of time, not "X of Y cases": each case is one session.
  const cases = t(m.id === "unknown-time" ? "metrics.sessions" : m.id === "repair-success" ? "metrics.tried" : "metrics.cases", { n: m.cases });
  const told = m.told !== undefined && m.told > 0 ? ` · ${t("metrics.told", { n: m.told })}` : "";
  if (m.id === "repair-success") return (m.state === "ok" && m.counted !== undefined ? t("metrics.ofTried", { counted: m.counted, cases: m.cases }) : cases) + told;
  return m.state === "ok" && m.unit === "share" && m.counted !== undefined ? `${t("metrics.of", { counted: m.counted, cases: m.cases })} · ${cases}` : cases;
}

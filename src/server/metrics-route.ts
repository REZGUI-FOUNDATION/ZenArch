// GET /api/metrics (P6-155): ZenArch's numbers for the Health page, made by src/core/metrics.ts from the data home.
// Read only; the token check ran in http.ts. Counts, shares and times only: no text of any message or task.
import { readMetrics } from "../core/metrics-read.ts";
import type { Route } from "./http.ts";
import { reply } from "./write.ts";

export const METRICS_PATH = "/api/metrics";

export function metricsRoute(home: string, now: () => Date = () => new Date()): Route {
  return async (req, res, url) => {
    if (url.pathname !== METRICS_PATH) return false;
    if (req.method !== "GET" && req.method !== "HEAD") return reply(res, 405, { error: "GET only" });
    return reply(res, 200, readMetrics(home, now()));
  };
}

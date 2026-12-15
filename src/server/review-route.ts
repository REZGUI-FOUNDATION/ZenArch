// GET /api/review (P2-081, P2-083): the Daily Review of yesterday and today so far, built from the journal and
// the audit log with no model. The first request of a local day also saves it as `<home>/reviews/<day>.md`.
// Read only for Claude Code and the agents; behind the same token guard as every /api route.
import { auditBetween } from "../core/audit-read.ts";
import { dailyReview, dailyReviewMarkdown, reviewWindow } from "../core/daily-review.ts";
import { listPending } from "../core/decisions.ts";
import { saveReviewOnce } from "../core/review-store.ts";
import { buildSitrep } from "../core/sitrep.ts";
import { send } from "./http.ts";
import type { Route } from "./http.ts";
import { readRateLimits, recordsSince } from "./source.ts";

export const REVIEW_PATH = "/api/review";

export function reviewRoute(home: string, now: () => Date = () => new Date()): Route {
  return (req, res, url) => {
    if (url.pathname !== REVIEW_PATH) return false;
    if (req.method !== "GET" && req.method !== "HEAD") {
      send(res, 405, "application/json; charset=utf-8", JSON.stringify({ error: "GET only" }));
      return true;
    }
    const at = now();
    const { from, to } = reviewWindow(at);
    const sitrep = buildSitrep(recordsSince(home, from, to), { from, to, rateLimits: readRateLimits(home), decisions: listPending(home, to) });
    const review = dailyReview(sitrep, auditBetween(home, from, to), at);
    const markdown = dailyReviewMarkdown(review);
    const saved = saveReviewOnce(home, review.day, markdown);
    send(res, 200, "application/json; charset=utf-8", JSON.stringify({ review, markdown, saved }));
    return true;
  };
}

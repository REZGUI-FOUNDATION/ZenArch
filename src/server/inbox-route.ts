// The inbox routes (task P6-049, design docs/design/P6-041-inbox.md, "Contract"). GET /api/inbox folds what
// is already stored (inbox.ts): pending decisions, open human steps, chat messages and webhook calls of the
// last 30 days, and captures; `?channel=<id>` keeps one channel. POST /api/inbox/read { id, read } writes one
// read-state record for the human; on the phone listener the source names the phone. Titles go through the
// send gate for the browser: a title with a secret is masked. Read only, apart from the read state.
import { listCaptures } from "../core/captures.ts";
import { readRecords } from "../core/control.ts";
import { listPending } from "../core/decisions.ts";
import { foldInbox, INBOX_LOG, markInbox, READ_KEEP_MS } from "../core/inbox.ts";
import { gateText } from "../core/send-gate.ts";
import { DESTINATIONS } from "../core/sensitivity.ts";
import { openHumanSteps } from "../core/steps.ts";
import { readTasks } from "../core/tasks.ts";
import type { Route } from "./http.ts";
import { phoneOf } from "./phone-request.ts";
import { recordsSince } from "./source.ts";
import { readJsonWrite, reply } from "./write.ts";

export const INBOX_PATHS = ["/api/inbox", "/api/inbox/read"] as const;
const TYPES = new Set(["channel.message", "webhook.received"]);

/** The inbox as the browser sees it. */
export function inboxView(home: string, now: Date, channel?: string) {
  const records = recordsSince(home, new Date(now.getTime() - READ_KEEP_MS), now).filter((r) => TYPES.has(r.type));
  const sources = { decisions: listPending(home, now), steps: openHumanSteps(readTasks(home).tasks, now), records, captures: listCaptures(home) };
  const { items, more } = foldInbox(sources, readRecords(home, INBOX_LOG).records, now);
  const browser = DESTINATIONS["browser"]!;
  const shown = items.filter((i) => channel === undefined || i.channel === channel).map((i) => ({ ...i, title: gateText(i.title, "status", browser).text }));
  return { items: shown, more };
}

export function inboxRoute(home: string, clock: () => Date = () => new Date()): Route {
  return async (req, res, url) => {
    if (!(INBOX_PATHS as readonly string[]).includes(url.pathname)) return false;
    if (url.pathname === "/api/inbox") {
      if (req.method !== "GET") return reply(res, 405, { error: "GET only" });
      const channel = url.searchParams.get("channel") ?? undefined;
      return reply(res, 200, inboxView(home, clock(), channel === "" ? undefined : channel));
    }
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = (typeof body === "object" && body !== null && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
    if (typeof b["id"] !== "string" || typeof b["read"] !== "boolean") return reply(res, 400, { error: "give an item id and read: true or false" });
    const phone = phoneOf.get(req);
    try {
      markInbox(home, phone === undefined ? { kind: "human" } : { kind: "human", id: `phone:${phone.id}` }, b["id"], b["read"], clock());
      return reply(res, 200, { ok: true });
    } catch (e) {
      return reply(res, 400, { error: e instanceof Error ? e.message : "refused" });
    }
  };
}

// GET /api/timeline?session=<id> or ?task=<id> (P6-156): the replay timeline of a session or a task, newest 500
// entries, oldest first. Read only: it runs nothing again. A phone has no route to it (phoneRoutes lists its own).
import { readTimeline, SESSION_ID, TASK_ID } from "../core/timeline-read.ts";
import type { Route } from "./http.ts";
import { reply } from "./write.ts";

export function timelineRoute(home: string, now: () => Date = () => new Date()): Route {
  return (req, res, url) => {
    if (url.pathname !== "/api/timeline") return false;
    if (req.method !== "GET" && req.method !== "HEAD") return reply(res, 405, { error: "GET only" });
    const session = url.searchParams.get("session");
    const task = url.searchParams.get("task");
    if ((session === null) === (task === null)) return reply(res, 400, { error: "give a session or a task, one of them" });
    if (session !== null ? !SESSION_ID.test(session) : !TASK_ID.test(task ?? "")) return reply(res, 400, { error: "that is not a session id or a task id" });
    const timeline = readTimeline(home, session !== null ? { session } : { task: task ?? "" }, now());
    return timeline === undefined ? reply(res, 404, { error: "nothing is recorded for it" }) : reply(res, 200, timeline);
  };
}

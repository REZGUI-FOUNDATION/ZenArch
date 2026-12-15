// POST /api/lead/wake (P2-062): the human wakes the lead session. The core checks the limits, writes the brief and
// sends it to a live session the human marked as lead; with none, the existing launch flow opens a new visible
// terminal in a saved folder (an index into launch.json, never a path) with the brief as the first message.
// Interactive only (AGENTS.md rule 4). Token, Host and Origin ran in http.ts; readJsonWrite adds the write checks.
import { detectTerminal, launchPlan, readFolders, writeScript } from "../core/launch.ts";
import { buildSitrep, sitrepWindow } from "../core/sitrep.ts";
import { listPending } from "../core/decisions.ts";
import { lastWake, liveLeads, wakeLead } from "../core/wake.ts";
import { pluginChannelReady } from "../adapters/claude-code/channel-plugin.ts";
import type { Route } from "./http.ts";
import { startTerminal } from "./launch-route.ts";
import type { LaunchDeps } from "./launch-route.ts";
import { readRateLimits, recordsSince } from "./source.ts";
import { readJsonWrite, reply } from "./write.ts";

export const WAKE_PATH = "/api/lead/wake";
const MAX_QUESTION = 2000;

export function leadRoute(home: string, overrides: Partial<Pick<LaunchDeps, "platform" | "detect" | "start" | "pluginReady">> & { now?: () => Date } = {}): Route {
  const platform = overrides.platform ?? process.platform;
  const detect = overrides.detect ?? (() => detectTerminal(platform));
  const start = overrides.start ?? startTerminal;
  const pluginReady = overrides.pluginReady ?? ((folder: string) => pluginChannelReady({ platform, folder }));
  const clock = overrides.now ?? (() => new Date());
  return async (req, res, url) => {
    if (url.pathname !== WAKE_PATH) return false;
    if (req.method !== "POST") return reply(res, 405, { error: "POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
    const question = b["question"];
    if (question !== undefined && (typeof question !== "string" || question.length > MAX_QUESTION)) return reply(res, 400, { error: `question is text up to ${MAX_QUESTION} characters` });
    const index = b["folder"] ?? 0;
    const folders = readFolders(home);
    if (typeof index !== "number" || !Number.isInteger(index) || index < 0 || (folders.length > 0 && index >= folders.length)) return reply(res, 400, { error: "folder must be an index into the saved folders" });
    const folder = folders[index];
    const terminal = detect();
    // With no live lead the wake needs a terminal: check before anything is written or audited.
    if (liveLeads(home).length === 0 && (folder === undefined || terminal === null)) return reply(res, 400, { error: folder === undefined ? "pick a folder first" : "no terminal found" });
    const now = clock();
    const { from, to } = sitrepWindow(now, lastWake(home));
    const sitrep = buildSitrep(recordsSince(home, from, to), { from, to, rateLimits: readRateLimits(home), decisions: listPending(home, to) });
    const r = wakeLead(home, { reason: "human", sitrep, now, ...(typeof question === "string" && question.trim() !== "" ? { question } : {}) });
    if (!r.ok) return reply(res, 429, { error: r.why });
    if (r.via === "channel") return reply(res, 200, { ok: true, via: "channel", session: r.session });
    if (folder === undefined || terminal === null) return reply(res, 409, { error: "the lead left meanwhile; try again" });
    const plugin = pluginReady(folder);
    try {
      const script = platform === "win32" ? undefined : writeScript(home, folder, true, {}, plugin, r.prompt);
      await start(launchPlan(platform, { wt: terminal === "wt", plugin, folder, home, prompt: r.prompt, ...(script === undefined ? {} : { script }), terminal }));
    } catch {
      return reply(res, 500, { error: "the terminal could not be started" });
    }
    return reply(res, 200, { ok: true, via: "launch", terminal });
  };
}

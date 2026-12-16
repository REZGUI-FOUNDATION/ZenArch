// "Help develop ZenArch" (P6-107), the server half: GET and POST /api/policy/share. GET shows the choice, the repairs
// this PC could share with their exact file text, and everything that was sent with its link. POST carries one `op`.
// Under /api/policy, so the fixed deny case D3 refuses a shell or web call of an agent; not on the phone listener.
// `open` sends nothing: it returns the address of the project's filled-in form, and the human presses the last button
// there, signed in as themself.
import { requestAction } from "../core/request-action.ts";
import type { RepairEngine } from "../core/repair/engine.ts";
import type { AutoShare, Fallback } from "../core/repair/share-gh.ts";
import { MAX_A_WEEK } from "../core/repair/share-gh.ts";
import { answerShare, keepSent, loadShare, markSeen, MODES, offered, readyToShare, setShareMode, shaOf, ShareRefused, shareUrl } from "../core/repair/share.ts";
import type { Ready, Sent, ShareDoc, ShareMode } from "../core/repair/share.ts";
import { lessonOf, moment } from "../core/repair/lessons.ts";
import { makeShared, platform } from "../core/repair/shared.ts";
import { REPOSITORY } from "../core/repair/shared-load.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

export const SHARE_PATH = "/api/policy/share";
const BOARD = { kind: "human", id: "board" } as const;

export interface ShareView {
  mode: ShareMode;
  /** The record cannot be read: nothing is offered and nothing is sent. */
  damaged: boolean;
  /** True when the human is asked about `ready`: the mode is `ask`, or `always` cannot send now (`waits`). */
  asking: boolean;
  waits: Fallback;
  maxAWeek: number;
  ready: Omit<Ready, "repair">[];
  /** The ids the human refused for good. */
  never: string[];
  /** Newest first. `seen: false` is a notice to show, with the exact file and the link. */
  sent: Sent[];
}

export function shareView(home: string, engine: RepairEngine, auto: AutoShare, now: Date = new Date()): ShareView {
  let d: ShareDoc;
  try {
    d = loadShare(home);
  } catch {
    return { mode: "never", damaged: true, asking: false, waits: null, maxAWeek: MAX_A_WEEK, ready: [], never: [], sent: [] };
  }
  const ready = offered(d, readyToShare(home, engine.remedies, now), now).map(({ repair: _repair, ...r }) => r);
  return { mode: d.mode, damaged: false, asking: d.mode === "ask" || (d.mode === "always" && auto.fallback !== null), waits: auto.fallback, maxAWeek: MAX_A_WEEK, ready, never: d.never, sent: [...d.sent].reverse() };
}

export function shareRoute(home: string, engine: RepairEngine, auto: AutoShare, now: () => Date = () => new Date(), changed: () => void = () => undefined): Route {
  const view = () => shareView(home, engine, auto, now());

  /** The file with the human's own title or reason, checked again; and its form. Through the one path of every action. */
  const open = async (id: string, edit: { title?: string; reason?: string }): Promise<{ status: number; body: object }> => {
    const at = now();
    const remedy = engine.remedies.find((r) => readyToShare(home, [r], at)[0]?.id === id);
    const lesson = remedy === undefined ? undefined : lessonOf(home, remedy);
    if (remedy === undefined || lesson === undefined) return { status: 404, body: { error: "There is no such repair to share." } };
    const made = makeShared(remedy, lesson, moment(at), platform(), edit);
    if (!("text" in made)) return { status: 400, body: { error: `This text cannot be shared: ${made.problems.join("; ")}.` } };
    const out = await requestAction({ kind: "repair.share", target: REPOSITORY, params: { id, sha256: shaOf(made.text) }, source: BOARD }, {
      home, now: at,
      handlers: { "repair.share": () => keepSent(home, { id, at: at.toISOString(), how: "browser", state: "opened", link: null, text: made.text, seen: true }) },
    });
    if (out.outcome !== "done") return { status: out.outcome === "failed" ? 500 : 403, body: { error: `Nothing was opened. ${out.why}` } };
    return { status: 200, body: { ok: true, ...shareUrl(id, made.text), path: made.path, text: made.text } };
  };

  return async (req, res, url) => {
    if (url.pathname !== SHARE_PATH) return false;
    if (req.method === "GET" || req.method === "HEAD") return reply(res, 200, view());
    if (req.method !== "POST") return reply(res, 405, { error: "GET or POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const { op, id, mode, confirm, title, reason } = typeof body === "object" && body !== null ? (body as Record<string, unknown>) : {};
    const done = (extra: object = { ok: true }) => {
      changed();
      return reply(res, 200, { ...extra, share: view() });
    };
    try {
      if (op === "mode") {
        if (!(MODES as readonly unknown[]).includes(mode)) return reply(res, 400, { error: "mode is ask, always or never" });
        if (confirm !== true) return reply(res, 400, { error: "confirm the change first" });
        setShareMode(home, BOARD, mode as ShareMode, now());
        void auto.chosen();
        return done();
      }
      if (typeof id !== "string" || !/^[a-z-]{1,40}-[0-9a-f]{8}$/.test(id)) return reply(res, 400, { error: "invalid id" });
      if (op === "open") {
        if ((title !== undefined && typeof title !== "string") || (reason !== undefined && typeof reason !== "string")) return reply(res, 400, { error: "title and reason are text" });
        const r = await open(id, { ...(title === undefined ? {} : { title }), ...(reason === undefined ? {} : { reason }) });
        return r.status === 200 ? done(r.body) : reply(res, r.status, { ...r.body, share: view() });
      }
      if (op === "later" || op === "never" || op === "again") {
        answerShare(home, BOARD, id, op, now());
        return done();
      }
      if (op === "seen") {
        markSeen(home, BOARD, id, now());
        return done();
      }
      return reply(res, 400, { error: "op is mode, open, later, never, again or seen" });
    } catch (e) {
      if (e instanceof ShareRefused) return reply(res, 409, { error: `Nothing was changed: ${e.message}.`, share: view() });
      return reply(res, 500, { error: "Nothing was changed: the record or the audit log cannot be written." });
    }
  };
}

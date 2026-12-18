// The live stream for the screen (part 1.8, #61): Server-Sent Events at /api/stream.
// Changes are coalesced: sent 250 ms after the last change, and at most 1 s after the first one.
// Each message carries an increasing id, so the browser never lets an old update win.
// A second event, `decisions` (P2-004, #177), carries the pending permission requests whenever a request
// appears, is answered or ends (the decision folders change), and once when a client connects.
// Another event, `state` (P6-123), says whether everything is stopped and whether godmode is on: first at connect, at once
// when either changes (no wait, whoever changed it: this page, another one, the command line or an agent), and again with
// each ping. A phone gets the stop only. A state that cannot be read is sent as `halted: null`: not known, never a guess.
// A `gateway` event (P6-132) carries the state of the active local model gateway, { watch, always }, at connect and at each change (PC only).
// A paired phone gets the same events (P6-018), its report without full folder paths; the stream ends
// instead of sending once the phone is revoked. One phone keeps at most MAX_PHONE_STREAMS open: a new one ends the
// oldest, since a phone that lost its network leaves dead streams behind, and refusing would lock its live page out.
// The `problem` event (P6-140) carries the open problems whenever one opens, repeats, is seen or closes, and once at
// connect; the PC only. The ended page is told with a `replaced` event, so it waits until it is looked at again instead of reconnecting.
import { mkdirSync, readdirSync, statSync, watch } from "node:fs";
import type { FSWatcher } from "node:fs";
import type { ServerResponse } from "node:http";
import path from "node:path";
import { withRisk } from "../core/decision-risk.ts";
import { listPending } from "../core/decisions.ts";
import { readHalt } from "../core/halt.ts";
import { endMovedOn } from "../core/decisions-moved.ts";
import { resolveInside } from "../core/paths.ts";
import { phoneLive } from "../core/phones.ts";
import { readPolicy } from "../core/policy-store.ts";
import { SECURITY_HEADERS } from "./guard.ts";
import type { Route } from "./http.ts";
import { phoneOf } from "./phone-request.ts";
import { currentSitrep } from "./source.ts";

export const QUIET_MS = 250;
export const MAX_WAIT_MS = 1000;
/** Live streams one paired phone may hold at once (P6-120). */
export const MAX_PHONE_STREAMS = 3;
/** "I am alive", as an event the page can hear (P6-092): a comment line never reaches it. Sent at the start, then every 25 s. */
const PING = "event: ping\ndata:\n\n";
/** "The human stopped ZenArch" (P6-111): the last event before a wanted stop. An update, a crash and a freeze never send it. */
const BYE = "event: bye\ndata:\n\n";

/** After a flush, rest this many times as long as it took. */
const REST = 4;

/** Calls flush once a burst of pokes goes quiet, but never later than maxMs after the first poke, or after the rest. */
export class Coalescer {
  #quiet: ReturnType<typeof setTimeout> | undefined;
  #max: ReturnType<typeof setTimeout> | undefined;
  readonly #flush: () => void;
  readonly #quietMs: number;
  readonly #maxMs: number;
  #notBefore = 0;

  constructor(flush: () => void, quietMs = QUIET_MS, maxMs = MAX_WAIT_MS) {
    this.#flush = flush;
    this.#quietMs = quietMs;
    this.#maxMs = maxMs;
  }

  poke(): void {
    if (this.#quiet !== undefined) clearTimeout(this.#quiet);
    const rest = this.#notBefore - performance.now();
    this.#quiet = setTimeout(() => this.#fire(), Math.max(this.#quietMs, rest));
    this.#max ??= setTimeout(() => this.#fire(), Math.max(this.#maxMs, rest));
  }

  stop(): void {
    if (this.#quiet !== undefined) clearTimeout(this.#quiet);
    if (this.#max !== undefined) clearTimeout(this.#max);
    this.#quiet = this.#max = undefined;
  }

  #fire(): void {
    this.stop();
    const began = performance.now();
    this.#flush();
    // On a busy day one report takes half a second. Rest four times as long, so it never takes more than a fifth of a core.
    const ended = performance.now();
    this.#notBefore = ended + REST * (ended - began);
  }
}

export interface Stream {
  route: Route;
  /** Pages of the PC on the stream now (a phone is not counted): the gateway watch looks only while one is open (P6-132). */
  pages(): number;
  /** The state of the gateway changed: send it to every open page of the PC. */
  gatewayChanged(): void;
  /** The health of ZenArch changed: send it to every open page. */
  healthChanged(): void;
  /** An open problem changed: send the list to every open page. */
  problemsChanged(): void;
  /** A plan changed state (P7-094): send the plans to every open page of the PC. */
  plansChanged(): void;
  /** Tell every open page that the stop that follows is on purpose. */
  bye(): void;
  close(): void;
}

/** A sum of names, sizes and times of the files in a folder: it changes when a file is added, changed or removed. */
export function fingerprint(dir: string): string {
  try {
    return readdirSync(dir).map((n) => { const s = statSync(path.join(dir, n)); return `${n}:${s.size}:${s.mtimeMs}`; }).join("|");
  } catch {
    return "";
  }
}

/** The stop and the mode as the screen needs them. Null: cannot be read now. */
function controlState(home: string, phone: boolean): { halted: boolean | null; godmode?: boolean | null; resumeOnPc?: true } {
  const read = (f: () => boolean): boolean | null => { try { return f(); } catch { return null; } };
  const halted = read(() => readHalt(home).halted);
  return phone ? { halted, resumeOnPc: true } : { halted, godmode: read(() => readPolicy(home).godmode) };
}

export function createStream(home: string, options: { pollMs?: number; pingMs?: number; health?: () => unknown; gateway?: () => unknown; onPage?: () => void; problems?: () => unknown; plans?: () => unknown } = {}): Stream {
  const dir = resolveInside(home, "events");
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  // The control state too: a human step opened or answered in the task log changes the report (P3-053).
  const control = resolveInside(home, "control");
  mkdirSync(control, { recursive: true, mode: 0o700 });
  const both = (): string => `${fingerprint(dir)}#${fingerprint(control)}`;
  // Each open response, with the id of its phone when the request came through the phone listener.
  const clients = new Map<ServerResponse, string | undefined>();
  let seq = 0;
  const message = (phone = false): string => `id: ${++seq}\nevent: sitrep\ndata: ${JSON.stringify(currentSitrep(home, new Date(), !phone, true))}\n\n`;
  const decisions = (): string => `id: ${++seq}\nevent: decisions\ndata: ${JSON.stringify({ pending: withRisk(listPending(home), home) })}\n\n`;
  const state = (phone = false): string => `event: state\ndata: ${JSON.stringify(controlState(home, phone))}\n\n`;
  // The third event, `health` (P6-099): the same object as GET /api/health, after each record or round of the repairs.
  // For the PC only, like the route: a phone gets nothing.
  const health = (phone = false): string => (phone || options.health === undefined ? "" : `id: ${++seq}\nevent: health\ndata: ${JSON.stringify(options.health())}\n\n`);
  // The `gateway` event (P6-132): the state of the active local model gateway. For the PC only, like `health`.
  const gateway = (phone = false): string => (phone || options.gateway === undefined ? "" : `id: ${++seq}\nevent: gateway\ndata: ${JSON.stringify(options.gateway())}\n\n`);
  const problem = (phone = false): string => (phone || options.problems === undefined ? "" : `id: ${++seq}\nevent: problem\ndata: ${JSON.stringify(options.problems())}\n\n`);
  // The `plan` event (P7-094): the plans and the state of each step. For the PC only: a phone gets nothing.
  const planEvent = (phone = false): string => (phone || options.plans === undefined ? "" : `id: ${++seq}\nevent: plan\ndata: ${JSON.stringify(options.plans())}\n\n`);
  const broadcast = (make: (phone: boolean) => string) => () => {
    const made = new Map<boolean, string>(); // one text for the PC, one for the phones, each made once and only if needed
    for (const [res, phone] of clients) {
      const isPhone = phone !== undefined;
      if (isPhone && !phoneLive(home, phone)) {
        clients.delete(res);
        res.end();
        continue;
      }
      const text = made.get(isPhone) ?? make(isPhone);
      made.set(isPhone, text);
      if (text !== "") res.write(text);
    }
  };
  let lastState = state();
  const tellState = (): void => {
    const now = state();
    if (now === lastState) return;
    lastState = now;
    broadcast(state)();
  };
  const coalescer = new Coalescer(broadcast(message));
  const decided = new Coalescer(broadcast(decisions));
  const healthy = new Coalescer(broadcast(health));
  const problems = new Coalescer(broadcast(problem));
  const plans = new Coalescer(broadcast(planEvent));
  const decisionDirs = ["decisions/pending", "decisions/answers"].map((sub) => resolveInside(home, sub));
  for (const d of decisionDirs) mkdirSync(d, { recursive: true, mode: 0o700 });
  const watchers: FSWatcher[] = [];
  for (const [d, c] of [[dir, coalescer], [control, coalescer], ...decisionDirs.map((d) => [d, decided] as const)] as const) {
    try {
      const w = watch(d, () => { if (d === control) tellState(); c.poke(); });
      w.on("error", () => undefined);
      watchers.push(w);
    } catch {
      // silent: the poll below still sees the change
    }
  }
  // The poll catches what the watchers miss (network drives, some editors) and is the fallback.
  let last = both();
  let lastDecisions = decisionDirs.map(fingerprint).join("#");
  const poll = setInterval(() => {
    tellState();
    const now = both();
    if (now !== last) { last = now; coalescer.poke(); }
    // A card that nobody waits for goes first, so the change below is seen in the same round.
    // silent: the next poll, one second later, tries again
    try { endMovedOn(home); } catch { /* the next round tries again */ }
    const nowDecisions = decisionDirs.map(fingerprint).join("#");
    if (nowDecisions !== lastDecisions) { lastDecisions = nowDecisions; decided.poke(); }
  }, options.pollMs ?? 1000);
  poll.unref();
  const ping = setInterval(broadcast((phone) => PING + state(phone)), options.pingMs ?? 25_000);
  ping.unref();

  const route: Route = (req, res, url) => {
    if (url.pathname !== "/api/stream") return false;
    res.writeHead(200, { ...SECURITY_HEADERS, "content-type": "text/event-stream; charset=utf-8", connection: "keep-alive" });
    if (req.method === "HEAD") { res.end(); return true; }
    const phone = phoneOf.get(req)?.id;
    const own = phone === undefined ? [] : [...clients].filter(([, id]) => id === phone).map(([r]) => r); // oldest first
    for (const old of own.slice(0, Math.max(0, own.length - MAX_PHONE_STREAMS + 1))) {
      clients.delete(old);
      old.end("event: replaced\ndata: {}\n\n");
    }
    res.write(`retry: 2000\n${state(phone !== undefined)}${message(phone !== undefined)}${decisions()}${health(phone !== undefined)}${gateway(phone !== undefined)}${problem(phone !== undefined)}${PING}`);
    clients.set(res, phone);
    if (phone === undefined) options.onPage?.();
    req.on("close", () => clients.delete(res));
    return true;
  };
  return {
    route,
    pages: () => [...clients.values()].filter((id) => id === undefined).length,
    gatewayChanged: broadcast(gateway),
    healthChanged: () => { if (options.health !== undefined) healthy.poke(); },
    problemsChanged: () => { if (options.problems !== undefined) problems.poke(); },
    plansChanged: () => { if (options.plans !== undefined) plans.poke(); },
    bye: broadcast(() => BYE),
    close() {
      healthy.stop();
      problems.stop();
      plans.stop();
      coalescer.stop();
      decided.stop();
      clearInterval(poll);
      clearInterval(ping);
      for (const w of watchers) w.close();
      for (const res of clients.keys()) res.end();
      clients.clear();
    },
  };
}

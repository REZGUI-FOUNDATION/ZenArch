// The live picture as a pure reducer (part 1.9, #68). The first picture comes from GET /api/sitrep,
// then the stream takes over. Inside one connection a message whose id is not newer is dropped,
// so an old update never wins; a new connection starts a new count (the server may have restarted).

import type { NeedsYouItem, Sitrep } from "./api.ts";
import { offStream } from "./control.ts";
import type { Control } from "./control.ts";
import type { Decision } from "./decisions.ts";
import type { Health } from "./health.ts";

export type LinkStatus = "connecting" | "live" | "lost" | "denied";

export interface LiveState {
  status: LinkStatus;
  sitrep?: Sitrep;
  /** Id of the last stream message applied in this connection (0: none yet). */
  lastId: number;
  /** Client clock (ms): when the shown picture arrived, and when the link was lost. */
  receivedAt?: number;
  lostAt?: number;
  /** Permission requests that wait for an answer (P2-007), from the `decisions` event. */
  decisions?: Decision[];
  /** The state of each part of ZenArch (P6-109), from the `health` event. A paired phone never gets it. */
  health?: Health;
  /** The emergency stop and the mode (P6-123). Undefined only until the server or the first moment has passed. */
  control?: Control;
}

export type LiveEvent =
  | { type: "snapshot"; sitrep: Sitrep; at: number }
  | { type: "open" }
  | { type: "message"; id: number; sitrep: Sitrep; at: number }
  | { type: "error"; at: number }
  | { type: "denied" }
  | { type: "decisions"; decisions: Decision[] }
  /** All of the health, or the one part that an answer brought: the rest stays the newest, which the stream may have sent meanwhile. */
  | { type: "health"; health: Partial<Health> }
  /** The `state` event of the stream. */
  | { type: "control"; control: Control }
  /** A read of the stop state beside the stream; `{}` when nobody answered. Counts only while the stream is down. */
  | { type: "read"; control: Control }
  /** The server's answer to a button of this page. */
  | { type: "answer"; control: Control }
  /** The page is open for a moment and still knows nothing: say so. */
  | { type: "still" };

export const INITIAL: LiveState = { status: "connecting", lastId: 0 };

/** A part alone, before any health came, is not a health yet. */
const isWhole = (h: Partial<Health>): h is Health => h.parts !== undefined;

export function reduce(state: LiveState, event: LiveEvent): LiveState {
  switch (event.type) {
    case "snapshot":
      if (state.lastId > 0) return state;
      return { ...state, sitrep: event.sitrep, receivedAt: event.at };
    case "open":
      return { status: "live", lastId: 0, ...(state.sitrep ? { sitrep: state.sitrep } : {}), ...(state.receivedAt !== undefined ? { receivedAt: state.receivedAt } : {}), ...(state.decisions ? { decisions: state.decisions } : {}), ...(state.control ? { control: state.control } : {}), ...(state.health ? { health: state.health } : {}) };
    case "message": {
      if (!Number.isFinite(event.id) || event.id <= state.lastId) return state;
      return { status: "live", lastId: event.id, sitrep: event.sitrep, receivedAt: event.at, ...(state.decisions ? { decisions: state.decisions } : {}), ...(state.control ? { control: state.control } : {}), ...(state.health ? { health: state.health } : {}) };
    }
    case "error":
      if (state.status === "lost" || state.status === "denied") return state;
      return { ...state, status: "lost", lostAt: event.at, control: offStream({}, state.control) };
    case "denied":
      return { ...state, status: "denied", control: offStream({}, state.control) };
    case "decisions":
      return { ...state, decisions: event.decisions };
    case "health": {
      const health = { ...state.health, ...event.health };
      return isWhole(health) ? { ...state, health } : state;
    }
    case "control":
      return { ...state, control: event.control };
    case "read":
      return state.status === "live" ? state : { ...state, control: offStream(event.control, state.control) };
    case "answer":
      return { ...state, control: state.status === "live" ? { ...state.control, ...event.control } : offStream(event.control, state.control) };
    case "still":
      return state.control ? state : { ...state, control: {} };
  }
}

/** How long an item has waited; while the link is lost the count stops and is a lower bound. */
export function waited(item: NeedsYouItem, state: LiveState, now: number): { ms: number; atLeast: boolean } {
  const base = state.receivedAt ?? now;
  const until = state.status === "lost" && state.lostAt !== undefined ? state.lostAt : now;
  return { ms: item.waitingMs + Math.max(0, until - base), atLeast: state.status === "lost" };
}

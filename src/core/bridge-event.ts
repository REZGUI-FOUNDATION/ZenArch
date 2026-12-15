// The bridge event format, version 1 (task P5-010, design docs/design/P5-003-bridges-connect.md).
// A tool that connects through /connect, the stdio bridge or the REST bridge reports its own state with
// this format: status from signals the tool sends, never from its screen (rule 13). Pure: no clock,
// no files. Text is redacted here, before anything can store it.
import { redact } from "../sensors/secrets.mjs";

export const BRIDGE_STATES = ["working", "idle", "stuck", "needs-you"] as const;
export type BridgeState = (typeof BRIDGE_STATES)[number];
export const MAX_MESSAGE = 500;
export const MAX_EVENT_BYTES = 4096;

export interface BridgeEvent { v: 1; state: BridgeState; message?: string; at?: string }
export type Parsed = { ok: true; event: BridgeEvent } | { ok: false; reason: string };

const KEYS = new Set(["v", "state", "message", "at"]);
const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/;

/** Check one event (already parsed JSON). Unknown keys, a wrong version or state, and bad types are refused. */
export function checkBridgeEvent(value: unknown): Parsed {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return { ok: false, reason: "an event is a JSON object" };
  const o = value as Record<string, unknown>;
  const extra = Object.keys(o).find((k) => !KEYS.has(k));
  if (extra !== undefined) return { ok: false, reason: `unknown field "${extra.slice(0, 40)}"` };
  if (o["v"] !== 1) return { ok: false, reason: "v must be 1" };
  if (typeof o["state"] !== "string" || !(BRIDGE_STATES as readonly string[]).includes(o["state"])) return { ok: false, reason: `state must be one of ${BRIDGE_STATES.join(", ")}` };
  const event: BridgeEvent = { v: 1, state: o["state"] as BridgeState };
  if (o["message"] !== undefined) {
    if (typeof o["message"] !== "string") return { ok: false, reason: "message must be a string" };
    if (o["message"].length > MAX_MESSAGE) return { ok: false, reason: `message is over ${MAX_MESSAGE} characters` };
    event.message = redact(o["message"]).text;
  }
  if (o["at"] !== undefined) {
    if (typeof o["at"] !== "string" || !ISO.test(o["at"]) || Number.isNaN(Date.parse(o["at"]))) return { ok: false, reason: "at must be an ISO time in UTC" };
    event.at = o["at"];
  }
  return { ok: true, event };
}

/** Parse one line of text (the stdio bridge, a REST reply or a POST body). */
export function parseBridgeEvent(text: string): Parsed {
  if (Buffer.byteLength(text, "utf8") > MAX_EVENT_BYTES) return { ok: false, reason: `an event is at most ${MAX_EVENT_BYTES} bytes` };
  let value: unknown;
  try {
    value = JSON.parse(text);
  } catch {
    return { ok: false, reason: "not JSON" };
  }
  return checkBridgeEvent(value);
}

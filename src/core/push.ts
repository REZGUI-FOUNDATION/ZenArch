// Web push with no content (task P6-007, design docs/design/P6-002-web-app-push.md, board Q2 answered A on
// 15/12/2026: only "ZenArch needs you" and a count, opt-in per phone). The push is an empty message: the
// service worker of the phone shows a fixed text and asks the cockpit itself for the count, so the push service
// of the browser maker sees no content at all, not even a number. Sending uses the Web Push protocol (RFC 8030,
// https://www.rfc-editor.org/rfc/rfc8030) with a VAPID header (push-vapid.ts) and node:crypto only.
// Every send passes the send gate with the destination `push` (ceiling S0) and is audited as `push.sent`:
// how many phones, never an endpoint or a text. An endpoint that the service says is gone is dropped.
import { request } from "node:https";
import { isIP } from "node:net";

import { AuditLog } from "./audit.ts";
import { pushTargets, setPush } from "./phones.ts";
import { ensureVapid, vapidAuthorization } from "./push-vapid.ts";
import { destinationFor, gate } from "./sensitivity.ts";

/** What the push carries: nothing. Labelled S0 so the gate has something true to check. */
export const PUSH_LABEL = { level: "S0", reason: "no content" } as const;
/** Seconds the push service keeps a message for an unreachable phone: a stale "needs you" is worth little. */
export const PUSH_TTL_S = 3600;
const MAX_ENDPOINT = 2048;
const TIMEOUT_MS = 10_000;

/**
 * The endpoint a phone gave, when it is safe to call: https, the standard port, a real name (no address, no
 * local name), no credentials. The endpoint comes from the phone's browser and is called by this PC, so it must
 * never point inside the private network. Returns the normal form, or undefined.
 */
export function checkEndpoint(value: unknown): string | undefined {
  if (typeof value !== "string" || value.length > MAX_ENDPOINT) return undefined;
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    // silent: a value that is not a URL is refused by the caller, which counts the phone as failed
    return undefined;
  }
  const host = url.hostname.toLowerCase();
  if (url.protocol !== "https:" || url.port !== "" || url.username !== "" || url.password !== "" || url.hash !== "") return undefined;
  if (isIP(host.replace(/^\[|\]$/g, "")) !== 0 || !host.includes(".") || /(^|\.)(local|localhost|internal|lan|home|corp|intranet)$/.test(host)) return undefined;
  return url.href;
}

/** One POST with no body: the status code, or 0 when it could not be sent. Never follows a redirect. */
export type Post = (url: string, headers: Record<string, string>) => Promise<number>;

export const httpsPost: Post = (url, headers) =>
  new Promise((resolve) => {
    try {
      const req = request(url, { method: "POST", headers: { ...headers, "content-length": "0" }, timeout: TIMEOUT_MS }, (res) => {
        res.resume();
        resolve(res.statusCode ?? 0);
      });
      req.on("timeout", () => req.destroy());
      req.on("error", () => resolve(0));
      req.end();
    } catch {
      resolve(0);
    }
  });

export interface PushResult { sent: number; gone: number; failed: number; held: boolean }

/** Send one empty push to every phone that opted in. Returns the counts; audits them. */
export async function sendNeedsYouPush(home: string, now: Date = new Date(), post: Post = httpsPost, urgency: "high" | "normal" | "low" = "normal"): Promise<PushResult> {
  const result: PushResult = { sent: 0, gone: 0, failed: 0, held: false };
  const targets = pushTargets(home);
  if (targets.length === 0) return result;
  if (gate(PUSH_LABEL, destinationFor("push")).action !== "send") return { ...result, held: true };
  const vapid = ensureVapid(home);
  for (const t of targets) {
    const endpoint = checkEndpoint(t.endpoint);
    if (endpoint === undefined) {
      result.failed += 1;
      continue;
    }
    const status = await post(endpoint, { authorization: vapidAuthorization(endpoint, vapid, now), ttl: String(PUSH_TTL_S), urgency });
    if (status >= 200 && status < 300) result.sent += 1;
    else if (status === 404 || status === 410) {
      result.gone += 1;
      try {
        setPush(home, t.id, undefined, now, "gone");
      } catch {
        // silent: the phone was revoked meanwhile
      }
    } else result.failed += 1;
  }
  new AuditLog(home).append({ actor: "zenarch", action: "push.sent", target: "push", detail: { phones: targets.length, sent: result.sent, gone: result.gone, failed: result.failed } }, { at: now });
  return result;
}

/** When a push may go out: the count of things waiting grew since the last push, and not twice within `gapMs`. Pure state. */
export class PushPacer {
  #notified = 0;
  #at = Number.NEGATIVE_INFINITY;
  readonly #gap: number;

  constructor(gapMs = 60_000) {
    this.#gap = gapMs;
  }

  /** True when a push should go out for this count at this time; call `sent()` after it did. */
  due(count: number, nowMs: number): boolean {
    if (count < this.#notified) this.#notified = count;
    return count > this.#notified && nowMs - this.#at >= this.#gap;
  }

  sent(count: number, nowMs: number): void {
    this.#notified = count;
    this.#at = nowMs;
  }
}

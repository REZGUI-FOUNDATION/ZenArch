// The push switch of a paired phone (P6-007, board Q2 A): subscribe in the phone's browser and tell the cockpit the
// endpoint, or turn it off. The browser calls (permission, subscribe) need a secure page and a real push service, so
// they are tried on a real phone in P6-010; the parts here are pure or take their dependencies. No DOM here.
import { whyOf } from "./why.ts";

export type PushState = "unsupported" | "off" | "on" | "blocked";

/** Base64url text (the VAPID key) as the bytes `pushManager.subscribe` wants. Pure. */
export function keyBytes(key: string): Uint8Array {
  const pad = "=".repeat((4 - (key.length % 4)) % 4);
  const raw = atob((key + pad).replace(/-/g, "+").replace(/_/g, "/"));
  return Uint8Array.from(raw, (c) => c.charCodeAt(0));
}

/** The public key the cockpit offers, or undefined: the 127.0.0.1 cockpit has no such route, only the phone listener has. */
export async function fetchPushKey(doFetch: typeof fetch = fetch): Promise<string | undefined> {
  try {
    const res = await doFetch("/api/push/key", { credentials: "same-origin", cache: "no-store" });
    const body: unknown = res.ok ? await res.json() : undefined;
    const key = typeof body === "object" && body !== null ? (body as { key?: unknown }).key : undefined;
    return typeof key === "string" && /^[\w-]{80,100}$/.test(key) ? key : undefined;
  } catch {
    // silent: a read: no answer means not loaded, the part keeps what it shows, and the link card says when the PC does not answer
    return undefined;
  }
}

/** True for the message the service worker sends when its notification is tapped (ui/public/sw.js). Pure. */
export const isNeedsTap = (data: unknown): boolean => data === "zenarch-needs";

export type Told = { ok: true } | { ok: false; why: string };

/** Tell the cockpit this phone's endpoint (or `off`). The server checks the endpoint again. */
export async function tellCockpit(body: { endpoint: string } | { off: true }, doFetch: typeof fetch = fetch): Promise<Told> {
  try {
    const res = await doFetch("/api/push", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    if (res.ok) return { ok: true };
    // silent: a body that cannot be read is judged by the HTTP status just after
    const e: unknown = await res.json().catch(() => undefined);
    return { ok: false, why: whyOf(res.status, e).slice(0, 200) };
  } catch {
    return { ok: false, why: "" };
  }
}

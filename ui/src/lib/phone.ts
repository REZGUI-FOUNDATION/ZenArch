// The Settings > Phone card's data (P6-017): GET /api/phone and the confirmed human writes. Pure apart from fetch;
// the server checks the token, the origin and the human source. A token or token hash never reaches the screen.
import { OFFLINE, whyOf } from "./why.ts";

export interface PhoneItem { id: string; name: string; paired: string; revoked?: string }
export interface PhoneView {
  settings: { on: boolean; address?: string; port: number; /** The certificate and key file paths, when set. */ cert?: string; key?: string };
  addresses: string[];
  phones: PhoneItem[];
  listening: boolean;
  secure: boolean;
}
/** `address:port`, with the brackets an IPv6 address needs. Pure. */
export const hostPort = (address: string, port: number): string => `${address.includes(":") ? `[${address}]` : address}:${port}`;
/** The address to type on the phone: https when the open door uses a certificate. Pure. */
export const pairUrl = (secure: boolean, address: string, port: number): string => `${secure ? "https" : "http"}://${hostPort(address, port)}/pair`;

export type PhoneResult<T> = { ok: true; value: T } | { ok: false; why: string };

/** A phone view from a response body; undefined when it is not one. Broken phone rows are dropped. */
export function parsePhoneView(v: unknown): PhoneView | undefined {
  if (typeof v !== "object" || v === null) return undefined;
  const o = v as Record<string, unknown>;
  const s = o["settings"] as Record<string, unknown> | undefined;
  if (!s || typeof s["on"] !== "boolean" || typeof s["port"] !== "number" || !Array.isArray(o["addresses"]) || !Array.isArray(o["phones"])) return undefined;
  const phones = o["phones"].filter((p): p is PhoneItem => typeof p === "object" && p !== null && typeof (p as PhoneItem).id === "string" && typeof (p as PhoneItem).name === "string" && typeof (p as PhoneItem).paired === "string");
  return {
    settings: { on: s["on"], port: s["port"], ...(typeof s["address"] === "string" ? { address: s["address"] } : {}), ...(typeof s["cert"] === "string" && typeof s["key"] === "string" ? { cert: s["cert"], key: s["key"] } : {}) },
    addresses: o["addresses"].filter((a): a is string => typeof a === "string"),
    phones,
    listening: o["listening"] === true,
    secure: o["secure"] === true,
  };
}

async function call<T>(path: string, init: RequestInit | undefined, pick: (body: unknown) => T | undefined, doFetch: typeof fetch = fetch): Promise<PhoneResult<T>> {
  try {
    const res = await doFetch(path, { cache: "no-store", credentials: "same-origin", ...init });
    // silent: a body that cannot be read is judged by the HTTP status just after
    const body = (await res.json().catch(() => undefined)) as unknown;
    const value = res.ok ? pick(body) : undefined;
    if (value !== undefined) return { ok: true, value };
    return { ok: false, why: whyOf(res.status, body) };
  } catch {
    return { ok: false, why: OFFLINE };
  }
}

const post = (body: Record<string, unknown>): RequestInit => ({ method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });

export const getPhone = (doFetch?: typeof fetch) => call("/api/phone", undefined, parsePhoneView, doFetch);
/** Turn phone access on or off; `address` only when turning on. */
export const setPhoneAccess = (change: { on: boolean; address?: string }, doFetch?: typeof fetch) => call("/api/phone", post({ ...change, confirm: true }), parsePhoneView, doFetch);
/** A path as typed or pasted: Windows "Copy as path" puts it in quotes. Pure. */
export const cleanPath = (text: string): string => text.trim().replace(/^"(.*)"$/, "$1").trim();
/** Set the certificate and key paths, or clear both with null. The server checks the files. */
export const setPhoneTls = (files: { cert: string; key: string } | null, doFetch?: typeof fetch) =>
  call("/api/phone", post(files === null ? { cert: null, key: null, confirm: true } : { cert: cleanPath(files.cert), key: cleanPath(files.key), confirm: true }), parsePhoneView, doFetch);
/** A pairing code: eight digits, valid five minutes, used once. */
export const newPairCode = (doFetch?: typeof fetch) =>
  call("/api/phone/code", post({ confirm: true }), (b) => {
    const o = typeof b === "object" && b !== null ? (b as Record<string, unknown>) : {};
    return typeof o["code"] === "string" && typeof o["expires"] === "string" ? { code: o["code"], expires: o["expires"] } : undefined;
  }, doFetch);
export const revokePhone = (id: string, doFetch?: typeof fetch) => call("/api/phone/revoke", post({ id, confirm: true }), (b) => (typeof b === "object" && b !== null && "phone" in b ? true : undefined), doFetch);

/** docs/phone.md, "What needs HTTPS": the steps, with what works without it (P6-163). */
export const TLS_HOW = "https://github.com/REZGUI-FOUNDATION/ZenArch/blob/main/docs/phone.md#what-needs-https";

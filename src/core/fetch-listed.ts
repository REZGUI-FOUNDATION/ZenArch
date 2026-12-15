// A fetch that reaches only the hosts on a list (task P8-026, design docs/design/P8-020-radar.md).
// Node's permission model does not limit network access, so this one function is where the Radar and the
// registry install are held to the human's list: the host is checked before the request and before each
// redirect. One plain GET: no cookie, no query string added, a fixed user agent with no version.
// HTTPS only; plain HTTP only to a loopback address (tests, a local mirror). Size and time are capped.

export const USER_AGENT = "zenarch-radar";
export const DEFAULTS = { maxBytes: 1024 * 1024, timeoutMs: 10_000, maxRedirects: 3 } as const;

/** `body` is the raw bytes: JSON for the Radar, a tarball for the registry install (P8-043). */
export type Fetched = { ok: true; url: string; body: Buffer } | { ok: false; url: string; reason: string };
export interface FetchOptions { maxBytes?: number; timeoutMs?: number; maxRedirects?: number; accept?: string }

const LOOPBACK = new Set(["127.0.0.1", "[::1]", "localhost"]);

/** Why this address may not be fetched with this list of hosts, or undefined when it may. Pure. */
export function refusal(address: string, hosts: readonly string[]): string | undefined {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return "not an address";
  }
  if (url.username !== "" || url.password !== "") return "an address with a user name or password is refused";
  if (url.protocol === "http:" && !LOOPBACK.has(url.hostname)) return "plain http is allowed only on a loopback address";
  if (url.protocol !== "https:" && url.protocol !== "http:") return `the ${url.protocol} scheme is refused`;
  if (!hosts.includes(url.host)) return `${url.host} is not on the list`;
  return undefined;
}

async function readCapped(response: Response, maxBytes: number): Promise<Buffer | undefined> {
  const declared = Number(response.headers.get("content-length") ?? "0");
  if (declared > maxBytes) return undefined;
  if (response.body === null) return Buffer.alloc(0);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of response.body as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > maxBytes) return undefined;
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

/** GET one address on the list. Never throws: every failure is a reason the screen can show. */
export async function fetchListed(address: string, hosts: readonly string[], options: FetchOptions = {}): Promise<Fetched> {
  const { maxBytes, timeoutMs, maxRedirects, accept } = { ...DEFAULTS, accept: "application/json", ...options };
  const signal = AbortSignal.timeout(timeoutMs);
  let url = address;
  for (let hop = 0; hop <= maxRedirects; hop++) {
    const refused = refusal(url, hosts);
    if (refused !== undefined) return { ok: false, url, reason: refused };
    let response: Response;
    try {
      response = await fetch(url, { method: "GET", redirect: "manual", credentials: "omit", headers: { "user-agent": USER_AGENT, accept }, signal });
    } catch (e) {
      return { ok: false, url, reason: signal.aborted ? `no answer within ${timeoutMs} ms` : `the request failed: ${(e as Error).message}` };
    }
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      await response.body?.cancel();
      if (location === null) return { ok: false, url, reason: `a redirect (${response.status}) with no address` };
      url = new URL(location, url).toString();
      continue;
    }
    if (!response.ok) {
      await response.body?.cancel();
      return { ok: false, url, reason: `the server answered ${response.status}` };
    }
    try {
      const body = await readCapped(response, maxBytes);
      return body === undefined ? { ok: false, url, reason: `the answer is larger than ${maxBytes} bytes` } : { ok: true, url, body };
    } catch {
      return { ok: false, url, reason: signal.aborted ? `no answer within ${timeoutMs} ms` : "the answer was cut off" };
    }
  }
  return { ok: false, url, reason: `more than ${maxRedirects} redirects` };
}

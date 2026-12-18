// The checks every write route shares (#115, #132): same-origin Origin and Sec-Fetch-Site, JSON only,
// a 16 KiB body limit and a JSON parse. The token check already ran in http.ts.
import type { IncomingMessage, ServerResponse } from "node:http";
import { fetchSiteAllowed, originAllowed } from "./guard.ts";
import { routeFault } from "./fault.ts";
import { send } from "./request-gate.ts";
import { phoneOf } from "./phone-request.ts";

export const MAX_BODY = 16 * 1024;
export const JSON_TYPE = "application/json; charset=utf-8";

export function reply(res: ServerResponse, status: number, body: unknown): true {
  // A 500 from a route always carries a code and a ref (P6-140). Not a body that already has a code.
  if (status === 500 && typeof body === "object" && body !== null && !Array.isArray(body) && !("code" in body)) {
    const why = (body as { error?: unknown }).error;
    body = { ...body, ...routeFault(undefined, typeof why === "string" ? why : undefined) };
  }
  send(res, status, JSON_TYPE, JSON.stringify(body), status === 413 ? { connection: "close" } : {});
  return true;
}

// The body, or undefined when it is over `max` bytes (the rest is discarded, not kept).
export function readCapped(req: IncomingMessage, max: number): Promise<Buffer | undefined> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > max) {
        // Keep nothing, and let the client finish sending (an early close can reset its connection),
        // but cut the connection after two seconds.
        req.removeAllListeners("data");
        req.on("data", () => undefined);
        setTimeout(() => req.destroy(), 2000).unref();
        resolve(undefined);
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

/** True for a same-origin write; otherwise the 403 was sent and false is returned. */
export function sameOriginWrite(req: IncomingMessage, res: ServerResponse): boolean {
  const origin = req.headers.origin;
  const site = req.headers["sec-fetch-site"];
  const siteValue = Array.isArray(site) ? site[0] : site;
  const port = Number(req.headers.host?.split(":").pop());
  // On the phone listener (P6-013) its own guard already matched a present Origin to the listener's origin.
  const known = phoneOf.has(req) || (origin !== undefined && originAllowed(origin, port));
  if (origin === undefined || !known || !fetchSiteAllowed(siteValue) || (siteValue !== undefined && siteValue !== "same-origin")) {
    reply(res, 403, { error: "same-origin requests only" });
    return false;
  }
  return true;
}

/** The parsed JSON body of a write, or undefined after the refusal (403, 415, 413 or 400) was sent. */
export async function readJsonWrite(req: IncomingMessage, res: ServerResponse, limit = MAX_BODY): Promise<unknown | undefined> {
  if (!sameOriginWrite(req, res)) return undefined;
  if (!(req.headers["content-type"] ?? "").toLowerCase().startsWith("application/json")) {
    reply(res, 415, { error: "application/json only" });
    return undefined;
  }
  const buf = await readCapped(req, limit);
  const raw = buf?.toString("utf8");
  if (raw === undefined) {
    reply(res, 413, { error: `body over ${limit / 1024} KiB` });
    return undefined;
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    reply(res, 400, { error: "bad JSON" });
    return undefined;
  }
}

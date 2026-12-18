// POST /api/assistant/detect (P6-126): look for local gateways at the fixed loopback places and the saved
// ones. Mounted by assistant-route.ts after the token check; the write passes readJsonWrite. It only reads
// (GET /models on loopback), and says which gateway apps are installed (existence only): nothing is saved, and no key goes to a place that was only discovered.
// With `{ stream: true }` the answer is NDJSON (P6-163): `{ installs }`, `{ expect }` (the places asked), one `{ gateway }` per
// place as soon as it answered, then `{ done: true }`. The connect screen fills each tile on its own answer.
import { discoverGateways } from "../core/gateway-discovery.ts";
import type { DiscoverOptions } from "../core/gateway-discovery.ts";
import { hasKeyFile } from "../core/app-key.ts";
import { findInstalls } from "../core/gateway-install.ts";
import type { Env } from "../core/gateway-install.ts";
import { SECURITY_HEADERS } from "./guard.ts";
import type { Route } from "./http.ts";
import { readJsonWrite, reply } from "./write.ts";

/** Which apps are installed changes rarely: one look serves the screens opened in the next half minute. */
export const INSTALLS_TTL_MS = 30_000;

export function detectRoute(home: string, options: DiscoverOptions = {}, env: Env = process.env, now: () => number = Date.now): Route {
  let cached: { at: number; installs: unknown[] } | undefined;
  // `installs` is what ZenArch sees of the apps on this PC (gateway-install.ts): the file or folder is there, and whether
  // a key file may be read with the person's click (app-key.ts). It is found by existence only; nothing is run or read.
  const installs = (): unknown[] => {
    if (cached === undefined || now() - cached.at > INSTALLS_TTL_MS) cached = { at: now(), installs: findInstalls(env).map((i) => ({ ...i, ...(hasKeyFile(i.kind, env) ? { keyFile: true } : {}) })) };
    return cached.installs;
  };
  return async (req, res, url) => {
    if (url.pathname !== "/api/assistant/detect") return false;
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    if ((body as { stream?: unknown } | null)?.stream !== true) return reply(res, 200, { gateways: await discoverGateways(home, options), installs: installs() });
    res.writeHead(200, { ...SECURITY_HEADERS, "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" });
    const line = (v: unknown): void => {
      if (!res.destroyed) res.write(`${JSON.stringify(v)}\n`);
    };
    line({ installs: installs() });
    await discoverGateways(home, { ...options, onTargets: (expect) => line({ expect }), onRow: (gateway) => line({ gateway }) });
    line({ done: true });
    res.end();
    return true;
  };
}

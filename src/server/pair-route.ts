// The pairing page and route of the phone listener (task P6-013, design docs/design/P6-001-phone-access.md).
// GET /pair: a small page; GET /pair/pair.js: its script (the CSP allows our own scripts only, and no form
// posts). POST /pair { code, name }: pairs the phone that typed the live code shown on the PC (phones.ts) and
// sets its cookie (Secure over https, P6-015). A POST needs an Origin, which the listener already matched to
// its own. At most 10 tries a minute per remote address. Nothing here is served on the 127.0.0.1 listener.
import type { IncomingMessage } from "node:http";

import { type PairingCodes, pairPhone } from "../core/phones.ts";
import { rateLimiter } from "./connect-route.ts";
import { send } from "./http.ts";
import type { Route } from "./http.ts";
import { PAIR_PATH, phoneCookie } from "./phone-listener.ts";
import { readCapped, reply } from "./write.ts";

export const PAIR_SCRIPT = "/pair/pair.js";
export const PAIR_TRIES_PER_MINUTE = 10;

const PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>ZenArch: pair this phone</title>
<script src="${PAIR_SCRIPT}" defer></script></head>
<body><h1>Pair this phone</h1><p>On the PC, open Settings, Phone, and press "Pair a phone". Type the code it shows.</p>
<p dir="rtl" lang="ar">على الحاسوب افتح الإعدادات ثم الهاتف واضغط «اقرن هاتفًا»، ثم اكتب الرمز الظاهر.</p>
<p><label>Code <input id="code" inputmode="numeric" autocomplete="one-time-code" maxlength="8"></label></p>
<p><label>Name of this phone <input id="name" maxlength="60"></label></p>
<p><button id="go" type="button">Pair</button></p><p id="out" role="status"></p></body></html>\n`;

const SCRIPT = `document.getElementById("go").addEventListener("click", async () => {
  const out = document.getElementById("out");
  const body = JSON.stringify({ code: document.getElementById("code").value.trim(), name: document.getElementById("name").value.trim() });
  const res = await fetch("${PAIR_PATH}", { method: "POST", headers: { "content-type": "application/json" }, body });
  if (res.ok) { location.href = "/"; return; }
  const data = await res.json().catch(() => ({}));
  out.textContent = data.error || "Pairing failed.";
});\n`;

const remote = (req: IncomingMessage): string => req.socket.remoteAddress ?? "unknown";

export function pairRoute(home: string, codes: PairingCodes, clock: () => number = Date.now): Route {
  const allow = rateLimiter(PAIR_TRIES_PER_MINUTE, clock, 60_000);
  return async (req, res, url) => {
    if (url.pathname === PAIR_SCRIPT && req.method === "GET") {
      send(res, 200, "text/javascript; charset=utf-8", SCRIPT);
      return true;
    }
    if (url.pathname !== PAIR_PATH) return false;
    if (req.method !== "POST") {
      send(res, 200, "text/html; charset=utf-8", PAGE);
      return true;
    }
    if (req.headers.origin === undefined) return reply(res, 403, { error: "pair from the page" });
    if (!(req.headers["content-type"] ?? "").toLowerCase().startsWith("application/json")) return reply(res, 415, { error: "application/json only" });
    if (!allow(remote(req))) return reply(res, 429, { error: `at most ${PAIR_TRIES_PER_MINUTE} tries a minute` });
    const raw = (await readCapped(req, 1024))?.toString("utf8");
    let body: { code?: unknown; name?: unknown } = {};
    try {
      body = raw === undefined ? {} : (JSON.parse(raw) as typeof body);
    } catch {
      return reply(res, 400, { error: "bad JSON" });
    }
    try {
      const { phone, token } = pairPhone(home, codes, { code: body?.code, name: body?.name }, new Date(clock()));
      send(res, 200, "application/json; charset=utf-8", JSON.stringify({ ok: true, phone: { id: phone.id, name: phone.name } }), {
        "set-cookie": phoneCookie(token, "encrypted" in req.socket),
      });
      return true;
    } catch (e) {
      return reply(res, 400, { error: e instanceof Error ? e.message : "pairing failed" });
    }
  };
}

// The door of every ZenArch page on 127.0.0.1 (P1 #61, shared since P6-094): the Host, Origin and method checks, the
// swap of the start token for a cookie, and the token check. The server (http.ts) and the safe page of the guardian
// (safe-mode.ts) both pass here, so the two can never drift apart. Nothing heavy is imported: the safe page must work
// when the rest of ZenArch does not.
import type { IncomingMessage, ServerResponse } from "node:http";
import { BIND_HOST, COOKIE_NAME, cookieName, readCookie, refusal, SECURITY_HEADERS, TOKEN_HEADER, tokenCookie, tokenMatches } from "./guard.ts";

const MESSAGES: Record<number, string> = {
  401: "Open the start URL that the ZenArch server printed.",
  403: "Cross-site request refused.",
  404: "Not found.",
  405: "This path accepts GET and HEAD only; a change is a POST on one of the cockpit's write routes, with the token and a same-origin request.",
  421: "Unknown host: ZenArch answers on 127.0.0.1 only.",
  500: "Internal error.",
};

export function send(res: ServerResponse, status: number, type: string, body: string | Buffer, extra: Record<string, string> = {}): void {
  res.writeHead(status, { ...SECURITY_HEADERS, "content-type": type, ...extra });
  res.end(body);
}

/** Shown when a browser opens the cockpit without being signed in (#166): one step, in both languages. */
const SIGN_IN_PAGE = `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>ZenArch</title></head>
<body>
<h1>ZenArch</h1><p>Type <code>zenarch</code> in a terminal. It opens this page signed in.</p>
<p dir="rtl" lang="ar">اكتب <code>zenarch</code> في الطرفية، فتُفتح هذه الصفحة وأنت داخل.</p></body></html>\n`;

export function fail(res: ServerResponse, status: number): void {
  send(res, status, "text/plain; charset=utf-8", `${MESSAGES[status] ?? "Error."}\n`, status === 405 ? { allow: "GET, HEAD" } : {});
}

/**
 * Lets a request in, or answers it (a refusal, the sign-in page, the cookie swap) and returns undefined.
 * `connect` is the bridged tools' door: it checks its own token.
 */
export async function gate(req: IncomingMessage, res: ServerResponse, port: number, token: string, connect?: (req: IncomingMessage, res: ServerResponse, url: URL) => boolean | Promise<boolean>): Promise<URL | undefined> {
  const url = new URL(req.url ?? "/", `http://${BIND_HOST}:${port}`);
  const status = refusal({ method: req.method, host: req.headers.host, origin: req.headers.origin, fetchSite: header(req, "sec-fetch-site") }, port, url.pathname);
  if (status !== undefined) return void fail(res, status);
  if (url.pathname.startsWith("/connect/")) {
    if (connect !== undefined && (await connect(req, res, url))) return undefined;
    return void fail(res, 404);
  }
  const given = url.searchParams.get("token");
  if (given !== null) {
    if (!tokenMatches(given, token)) return void fail(res, 401);
    return void send(res, 303, "text/plain; charset=utf-8", "", { location: url.pathname, "set-cookie": tokenCookie(token, port) });
  }
  const cookie = readCookie(req.headers.cookie, cookieName(port)) ?? readCookie(req.headers.cookie, COOKIE_NAME); // the old shared name is still read; the reply sets the new one
  if (!tokenMatches(cookie ?? header(req, TOKEN_HEADER), token)) {
    if (req.method === "GET" && !url.pathname.startsWith("/api/") && (header(req, "accept") ?? "").includes("text/html")) return void send(res, 401, "text/html; charset=utf-8", SIGN_IN_PAGE);
    return void fail(res, 401);
  }
  if (cookie !== undefined) res.setHeader("set-cookie", tokenCookie(token, port)); // the open cockpit keeps its cookie fresh
  return url;
}

function header(req: IncomingMessage, name: string): string | undefined {
  const v = req.headers[name];
  return Array.isArray(v) ? v[0] : v;
}

// Safe mode (P6-094, docs/design/P6-090-self-repair.md, part 2): when the starts are used up, the guardian answers on
// the same port with one small page: what happened, the last lines of the log, Retry, and "start without plugins".
// It passes the same door as the server (request-gate.ts) and the same checks for a write (write.ts). It loads no
// plugin, no adapter, no phone listener and none of the user's data, and everything but the page answers 503.
import { readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { BIND_HOST, SAFE_HEADER } from "./guard.ts";
import { fail, gate, send } from "./request-gate.ts";
import { readJsonWrite, reply } from "./write.ts";

export const SAFE_PATH = "/api/safe-mode";
const ASSETS = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../assets/safe-mode");

export type SafeChoice = "retry" | "no-plugins";
export type SafeReason = "crashed" | "no-heartbeat" | "start-failed";

export interface SafeModeOptions {
  /** The port of the server that stopped; 0 picks a free one. */
  port: number;
  /** The server token as it is now; undefined refuses everybody. */
  token(): string | undefined;
  reason: SafeReason;
  /** The last lines of the log, secrets already removed. Undefined: the server talked in a terminal. */
  log: string[] | undefined;
}

export interface SafeMode {
  port: number;
  /** The human's choice; the page has its answer before this resolves. */
  choice: Promise<SafeChoice>;
  close(): Promise<void>;
}

const REASONS: Record<SafeReason, [en: string, ar: string]> = {
  crashed: ["ZenArch stopped by itself several times in a few minutes.", "توقّف ZenArch من تلقاء نفسه عدة مرات في دقائق قليلة."],
  "no-heartbeat": ["ZenArch stopped answering, and starting it again did not help.", "توقّف ZenArch عن الاستجابة، ولم يُجدِ تشغيله من جديد."],
  "start-failed": ["ZenArch cannot finish starting.", "لا يستطيع ZenArch إكمال التشغيل."],
};

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const both = (tag: string, en: string, ar: string, cls = ""): string => `<${tag} lang="en" dir="ltr"${cls}>${esc(en)}</${tag}><${tag} lang="ar" dir="rtl"${cls}>${esc(ar)}</${tag}>`;

/** The page. Pure: no script and no style inside, the content policy of the cockpit refuses them. */
export function safePage(reason: SafeReason, log: string[] | undefined, since: string): string {
  const quiet = ` class="quiet"`;
  const lines = log === undefined ? both("p", "The terminal that runs ZenArch shows the details.", "تظهر التفاصيل في الطرفية التي تشغّل ZenArch.", quiet)
    : log.length === 0 ? both("p", "The log is empty.", "السجل فارغ.", quiet)
    : `<pre dir="ltr" tabindex="0" aria-labelledby="log-title">${esc(log.join("\n"))}</pre>`;
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>ZenArch · safe mode</title><link rel="stylesheet" href="/safe.css"><script type="module" src="/safe.js"></script></head>
<body data-since="${esc(since)}"><main>
<header><strong>ZenArch</strong><button type="button" id="lang"><span lang="en">العربية</span><span lang="ar">English</span></button></header>
<h1>${both("span", "ZenArch is in safe mode", "ZenArch في الوضع الآمن")}</h1>
${both("p", ...REASONS[reason])}
${both("p", "Your agents keep running, and nothing was deleted.", "وكلاؤك مستمرون في عملهم، ولم يُحذف شيء.")}
<div class="actions"><button type="button" class="main" data-action="retry">${both("span", "Retry", "إعادة المحاولة")}</button><button type="button" data-action="no-plugins">${both("span", "Start without plugins", "التشغيل بدون إضافات")}</button></div>
${both("p", "Without plugins, ZenArch reads no agent tool and no channel. To bring them back: zenarch stop, then zenarch.", "بدون الإضافات لا يقرأ ZenArch أي أداة وكلاء ولا أي قناة. لإعادتها: zenarch stop ثم zenarch.", quiet)}
<p id="state" role="status"></p>
<h2 id="log-title">${both("span", "Last lines of the log", "آخر أسطر السجل")}</h2>
${lines}
</main></body></html>\n`;
}

export async function startSafeMode(options: SafeModeOptions): Promise<SafeMode> {
  const since = new Date().toISOString();
  const page = safePage(options.reason, options.log, since);
  const files: Record<string, [type: string, body: string]> = {
    "/safe.css": ["text/css; charset=utf-8", readFileSync(path.join(ASSETS, "safe.css"), "utf8")],
    "/safe.js": ["text/javascript; charset=utf-8", readFileSync(path.join(ASSETS, "safe.js"), "utf8")],
  };
  let choose: (c: SafeChoice) => void = () => undefined;
  const choice = new Promise<SafeChoice>((resolve) => (choose = resolve));
  let port = options.port;
  let chosen = false;

  const handle = async (req: IncomingMessage, res: ServerResponse): Promise<void> => {
    const url = await gate(req, res, port, options.token() ?? "");
    if (url === undefined) return;
    if (url.pathname === SAFE_PATH && req.method === "POST") {
      const body = (await readJsonWrite(req, res)) as { action?: unknown; confirm?: unknown } | null | undefined;
      if (body === undefined) return;
      const action = body?.action;
      if ((action !== "retry" && action !== "no-plugins") || body?.confirm !== true) return void reply(res, 400, { error: "send action (retry or no-plugins) and confirm: true" });
      if (chosen) return void reply(res, 409, { error: "already starting" });
      chosen = true;
      res.once("close", () => choose(action));
      return void reply(res, 202, { starting: true });
    }
    const file = files[url.pathname];
    if (file !== undefined) return send(res, 200, file[0], file[1]);
    res.setHeader(SAFE_HEADER, "1");
    // 503, also for the page: the browser keeps no copy of it in place of the cockpit.
    if (req.method !== "POST" && !url.pathname.startsWith("/api/")) return send(res, 503, "text/html; charset=utf-8", page);
    reply(res, 503, { error: "ZenArch is in safe mode", safeMode: true, since });
  };

  const server = createServer((req, res) => {
    handle(req, res).catch(() => (res.headersSent ? res.destroy() : fail(res, 500)));
  });
  await new Promise<void>((resolve, reject) => {
    server.once("error", reject);
    server.listen(port, BIND_HOST, () => resolve());
  });
  port = (server.address() as AddressInfo).port;
  return {
    port,
    choice,
    close: () =>
      new Promise((resolve) => {
        server.close(() => resolve());
        server.closeAllConnections();
      }),
  };
}

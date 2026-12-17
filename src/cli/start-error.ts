// When the desktop icon or the login start cannot start ZenArch (#169), there is no terminal to read.
// So the server, started with --open, shows the reason as a small local page in the browser instead.
import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import { openBrowser } from "./open.ts";

const esc = (s: string): string => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/** The page's HTML. Pure. */
export function startErrorPage(message: string, log: string): string {
  return `<!doctype html><html lang="en"><meta charset="utf-8"><title>ZenArch did not start</title><body style="font:16px system-ui,sans-serif;max-width:36rem;margin:4rem auto;padding:0 1rem;color:#15171C;background:#F6F4EF"><h1 style="font-size:1.4rem">ZenArch did not start</h1><p>${esc(message)}</p><p style="color:#6B6F76">Details: ${esc(log)}</p></body></html>\n`;
}

/** Writes <home>/logs/start-error.html and opens it. Best effort. */
export function showStartError(home: string, message: string, open: (url: string) => void = openBrowser): string {
  const file = path.join(home, "logs", "start-error.html");
  try {
    mkdirSync(path.dirname(file), { recursive: true });
    writeFileSync(file, startErrorPage(message, path.join(home, "logs", "server.log")));
    open(file);
  } catch {
    // silent: nothing more to try: the log keeps the reason.
  }
  return file;
}

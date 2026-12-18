// Pure security checks for the local server (part 1.8, #61).
// The server binds 127.0.0.1 only; these checks stop DNS rebinding, cross-site requests
// and requests without the start token. Nothing here touches the network.
import { createHash, timingSafeEqual } from "node:crypto";

export const DEFAULT_PORT = 3700;
export const BIND_HOST = "127.0.0.1";

/** The old cookie name, shared by every port of one host. Still read, never written (P6-085). */
export const COOKIE_NAME = "zenarch_token";

/** One cookie name per port: a browser shares cookies between ports of one host, so a second ZenArch (the demo) must not sign the first one out (P6-085). */
export const cookieName = (port: number): string => `${COOKIE_NAME}_${port}`;
export const TOKEN_HEADER = "x-zenarch-token";
/** On every answer of the safe page but its own files (P6-094): the server is not there, the guardian is. */
export const SAFE_HEADER = "x-zenarch-safe-mode";

/** Loopback host names a browser may send for a server bound to 127.0.0.1. */
const LOOPBACK_NAMES = ["127.0.0.1", "localhost", "[::1]"];

/** The exact Host header values that are allowed for this port. */
export function allowedHosts(port: number): string[] {
  return LOOPBACK_NAMES.map((name) => `${name}:${port}`);
}

/** True only for an exact loopback host with this port (case-insensitive). */
export function hostAllowed(host: string | undefined, port: number): boolean {
  if (host === undefined) return false;
  return allowedHosts(port).includes(host.toLowerCase());
}

/**
 * An absent Origin is allowed (same-origin GET and navigation often send none).
 * A present Origin must be http:// plus an allowed host; "null" and anything else are refused.
 */
export function originAllowed(origin: string | undefined, port: number): boolean {
  if (origin === undefined) return true;
  return allowedHosts(port).some((host) => origin.toLowerCase() === `http://${host}`);
}

/** Browsers mark cross-site requests; refuse them even when Origin is missing. */
export function fetchSiteAllowed(site: string | undefined): boolean {
  return site === undefined || site === "same-origin" || site === "none";
}

/** Compare two tokens in constant time (hash first, so the lengths never leak). */
export function tokenMatches(given: string | undefined, token: string): boolean {
  if (given === undefined || given.length === 0) return false;
  const a = createHash("sha256").update(given).digest();
  const b = createHash("sha256").update(token).digest();
  return timingSafeEqual(a, b);
}

/** The value of one cookie from a Cookie header, or undefined. */
export function readCookie(header: string | undefined, name: string): string | undefined {
  if (header === undefined) return undefined;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq < 0) continue;
    if (part.slice(0, eq).trim() === name) return part.slice(eq + 1).trim();
  }
  return undefined;
}

/** How long the cookie lives, in seconds: 7 days, renewed by every request the open cockpit makes (P2-121, #333). */
export const COOKIE_LIFE_S = 7 * 24 * 3600;

/** The Set-Cookie value that replaces the start URL token. */
export function tokenCookie(token: string, port: number): string {
  return `${cookieName(port)}=${token}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${COOKIE_LIFE_S}`;
}

/** The strict Content Security Policy: our own files only, no inline code, no framing. */
export const CSP = [
  "default-src 'none'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self'",
  "manifest-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join("; ");

/** Headers sent on every response. */
export const SECURITY_HEADERS: Readonly<Record<string, string>> = Object.freeze({
  "content-security-policy": CSP,
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "cache-control": "no-store",
  "cross-origin-opener-policy": "same-origin",
  "cross-origin-resource-policy": "same-origin",
  "x-frame-options": "DENY",
});

export interface RequestFacts {
  method: string | undefined;
  host: string | undefined;
  origin: string | undefined;
  fetchSite: string | undefined;
}

/** The cockpit chat (#115). */
export const WRITE_PATH = "/api/chat";

/** The only paths that accept a write: the chat, the local model chat and settings (#132), the update switch and install button (#111), the decision answer (P2-003), and the board's own control routes. */
export const WRITE_PATHS: readonly string[] = [WRITE_PATH, "/api/chat/local", "/api/chat/open-folder", "/api/chat/launch", "/api/chat/pick-folder", "/api/chat/upload", "/api/chat/uploads/clear", "/api/assistant", "/api/assistant/test", "/api/assistant/detect", "/api/assistant/connect", "/api/assistant/switch", "/api/assistant/gateways", "/api/assistant/gateways/remove", "/api/gateways/ask", "/api/assistant/use", "/api/update/mode", "/api/update/install", "/api/decisions/answer", "/api/tasks", "/api/tasks/edit", "/api/tasks/move", "/api/tasks/archive", "/api/tasks/recurring", "/api/tasks/recurring/archive", "/api/tasks/step", "/api/tasks/step/answer", "/api/tasks/handoff", "/api/agents/lead", "/api/agents/limits", "/api/attention/quiet", "/api/agents-repo/refresh", "/api/agents-repo/repos", "/api/agents-repo/alerts", "/api/agents-repo/act", "/api/lead/wake", "/api/locks/release", "/api/autonomy", "/api/autonomy/trusted", "/api/policy", "/api/halt", "/api/resume", "/api/policy/deny", "/api/policy/approvals", "/api/policy/repair", "/api/policy/repair/answer", "/api/policy/repair/retry", "/api/policy/repair/run", "/api/policy/repair/lesson", "/api/policy/repair/shared", "/api/policy/repair/unknown", "/api/policy/repair/warning", "/api/policy/share", "/api/sessions/forget", "/connect/events", "/connect/heartbeat", "/api/connections", "/api/connections/revoke", "/connect/pair", "/connect/pair/claim", "/connect/hook", "/api/connections/pair", "/api/recipes/run", "/api/recipes/step", "/api/phone", "/api/phone/code", "/api/phone/revoke", "/api/inbox/read", "/api/captures", "/api/captures/sort", "/api/captures/rules", "/api/captures/rules/remove", "/api/bots", "/api/bots/change", "/api/bots/remove", "/api/connect-claude", "/api/connect-claude/undo", "/api/budgets", "/api/guardian", "/api/safe-mode", "/api/restart", "/api/problems/seen", "/api/tools/search", "/api/tools/add", "/api/tools/connect", "/api/tools/hide", "/api/plan", "/api/plan/accept", "/api/plan/change", "/api/plan/stop", "/api/plan/answer", "/api/plan/recipes", "/api/chat/recheck", "/api/gateways/start", "/api/chat/claude", "/api/chat/claude/check"];

/** Read only except those routes: GET and HEAD pass everywhere, POST passes only for WRITE_PATHS. */
export function methodAllowed(method: string | undefined, path?: string): boolean {
  return method === "GET" || method === "HEAD" || (method === "POST" && path !== undefined && WRITE_PATHS.includes(path));
}

/** The HTTP status that refuses this request, or undefined when the checks pass. */
export function refusal(facts: RequestFacts, port: number, path?: string): 403 | 405 | 421 | undefined {
  if (!hostAllowed(facts.host, port)) return 421;
  if (!originAllowed(facts.origin, port) || !fetchSiteAllowed(facts.fetchSite)) return 403;
  if (!methodAllowed(facts.method, path)) return 405;
  return undefined;
}

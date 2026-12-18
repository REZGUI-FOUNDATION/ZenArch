// The connect screen (P6-134, docs/design/P6-125-connect-first.md): which tiles to draw from what the server found, which one
// is chosen already, what its big button says, and when to ask for a key. Pure, no DOM. A key is never kept here.

export type Dot = "ready" | "key" | "bad" | "off";
export type ServerState = "ready" | "needs-key" | "error" | "absent";

/** One row of POST /api/assistant/detect. */
export interface Found {
  kind: string;
  port: number;
  endpoint: string;
  gatewayId?: string;
  name: string;
  state: ServerState;
  code?: string;
  /** How many models it listed (state ready). */
  models?: number;
  confirmed: boolean;
}

/** What the connect call is given: a saved gateway, or a known place. */
export type Aim = { gatewayId: string } | { kind: string; port: number };

export interface Tile {
  id: string;
  name: string;
  letter: string;
  dot: Dot;
  /** A saved gateway of the person. */
  saved: boolean;
  aim: Aim;
  /** The address of its own page, when it has one (the key lives there). */
  page: string;
  /** Why it is an error, when it is. */
  code?: string;
  /** How many models it listed. */
  models?: number;
  /** What ZenArch saw of the app on this PC (existence only): installed, so a tile that is off says "installed, off". */
  install?: Install;
}

/** One row of `installs` in the answer of the server: the app file is there, the data folder label, a key file that may be read. */
export interface Install { app: boolean; folder?: string; keyFile: boolean }

export const DOT_OF: Record<ServerState, Dot> = { ready: "ready", "needs-key": "key", error: "bad", absent: "off" };
/** Best first: the order in which a tile with two ports takes its state. */
const RANK: Record<Dot, number> = { ready: 0, key: 1, bad: 2, off: 3 };
/** The three tiles that are always drawn, in this order. */
export const MAIN_KINDS = ["omniroute", "freellmapi", "ollama"] as const;
/** The letter of a tile: Ollama takes L (the drawing), since O is OmniRoute's. */
const LETTER: Record<string, string> = { omniroute: "O", freellmapi: "F", ollama: "L", lmstudio: "M" };
export const OLLAMA_SITE = "https://ollama.com/download";

const str = (v: unknown): string | undefined => (typeof v === "string" ? v : undefined);
const obj = (v: unknown): Record<string, unknown> | undefined => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Record<string, unknown>) : undefined);
const STATES: readonly string[] = ["ready", "needs-key", "error", "absent"];

/** The rows of the server's answer; a row that does not look right is left out. */
export function parseDetect(v: unknown): Found[] | undefined {
  const list = obj(v)?.["gateways"];
  if (!Array.isArray(list)) return undefined;
  const out: Found[] = [];
  for (const raw of list) {
    const r = obj(raw);
    const state = str(r?.["state"]);
    if (r === undefined || state === undefined || !STATES.includes(state) || typeof r["kind"] !== "string" || typeof r["port"] !== "number" || typeof r["endpoint"] !== "string" || typeof r["name"] !== "string") continue;
    out.push({ kind: r["kind"], port: r["port"], endpoint: r["endpoint"], name: r["name"], state: state as ServerState, confirmed: r["confirmed"] === true,
      ...(typeof r["gatewayId"] === "string" ? { gatewayId: r["gatewayId"] } : {}), ...(typeof r["code"] === "string" ? { code: r["code"] } : {}), ...(typeof r["models"] === "number" ? { models: r["models"] } : {}) });
  }
  return out;
}

/** The installs of the server's answer by kind; a row that does not look right is left out. */
export function parseInstalls(v: unknown): Record<string, Install> {
  const list = obj(v)?.["installs"];
  const out: Record<string, Install> = {};
  if (!Array.isArray(list)) return out;
  for (const raw of list) {
    const r = obj(raw);
    if (r === undefined || typeof r["kind"] !== "string" || typeof r["app"] !== "boolean") continue;
    out[r["kind"]] = { app: r["app"], keyFile: r["keyFile"] === true, ...(typeof r["folder"] === "string" ? { folder: r["folder"] } : {}) };
  }
  return out;
}

const better = (a: Found, b: Found): boolean => RANK[DOT_OF[a.state]] < RANK[DOT_OF[b.state]] || (RANK[DOT_OF[a.state]] === RANK[DOT_OF[b.state]] && a.gatewayId !== undefined && b.gatewayId === undefined);

/** The page of a gateway on this computer: its own address, which only the person who needs a key opens. */
export const pageOf = (port: number): string => `http://127.0.0.1:${port}/`;

/** The page of a gateway where its key is made, when it is not the front page. OmniRoute: "API Manager", from the guide
 *  docs/guides/MANAGEMENT-AUTH.md of its install (read 18/12/2026) [TO VERIFY for other versions]. */
const KEY_PAGE: Readonly<Record<string, string>> = { omniroute: "dashboard/api-manager" };
const keyPageOf = (kind: string, port: number): string => `${pageOf(port)}${KEY_PAGE[kind] ?? ""}`;

/** The tiles of the local card. FreeLLMAPI has two known ports and one tile: the best state wins. LM Studio and other saved
 *  gateways appear only when found or saved. Before the first answer (`rows` undefined) the three main tiles are "off". */
export function localTiles(rows: readonly Found[] | undefined, installs: Readonly<Record<string, Install>> = {}): Tile[] {
  const list = rows ?? [];
  const tiles: Tile[] = [];
  const byKind = new Map<string, Found>();
  for (const r of list) {
    if (r.kind === "other") continue;
    const had = byKind.get(r.kind);
    if (had === undefined || better(r, had)) byKind.set(r.kind, r);
  }
  const make = (r: Found, id: string, name: string): Tile => ({
    id, name, letter: LETTER[id] ?? name.slice(0, 1).toUpperCase(), dot: DOT_OF[r.state], saved: r.gatewayId !== undefined,
    aim: r.gatewayId !== undefined ? { gatewayId: r.gatewayId } : { kind: r.kind, port: r.port }, page: keyPageOf(r.kind, r.port), ...(r.code === undefined ? {} : { code: r.code }), ...(r.models === undefined ? {} : { models: r.models }),
    ...(installs[r.kind] === undefined ? {} : { install: installs[r.kind]! }),
  });
  const nameOf = (kind: string, r: Found | undefined): string => (kind === "omniroute" ? "OmniRoute" : kind === "freellmapi" ? "FreeLLMAPI" : kind === "ollama" ? "Ollama" : r?.name ?? kind);
  for (const kind of MAIN_KINDS) {
    const r = byKind.get(kind);
    tiles.push(r === undefined ? { id: kind, name: nameOf(kind, undefined), letter: LETTER[kind] ?? nameOf(kind, undefined).slice(0, 1), dot: "off", saved: false, aim: { kind, port: kind === "ollama" ? 11434 : kind === "omniroute" ? 20128 : 31415 }, page: keyPageOf(kind, kind === "ollama" ? 11434 : kind === "omniroute" ? 20128 : 31415), ...(installs[kind] === undefined ? {} : { install: installs[kind]! }) } : make(r, kind, nameOf(kind, r)));
  }
  for (const [kind, r] of byKind) {
    if ((MAIN_KINDS as readonly string[]).includes(kind)) continue;
    if (r.state !== "absent" || r.gatewayId !== undefined) tiles.push(make(r, kind, nameOf(kind, r)));
  }
  for (const r of list) if (r.kind === "other") tiles.push(make(r, `gw:${r.gatewayId ?? r.port}`, r.name));
  return tiles;
}

/** The state of the Claude tile: headless Claude first (board amendment of rule 4, 18/12/2026: "headless" its check answered,
 *  "check" installed and Start runs the check, "signin" its check said to sign in), then the plan of the channel connect flow. */
export type ClaudeState = "headless" | "check" | "signin" | "connected" | "plan" | "none" | "seek";

export const claudeDot = (c: ClaudeState): Dot => (c === "headless" || c === "connected" || c === "plan" ? "ready" : c === "check" ? "key" : c === "signin" ? "bad" : "off");

/** Headless Claude can be started from the Claude tile. */
export const isHeadless = (c: ClaudeState): boolean => c === "headless" || c === "check" || c === "signin";

/** Who answers the chat now: Claude, or the active saved gateway; undefined before a first choice. */
export type Current = "claude" | { gatewayId: string } | undefined;

/** Who answers now, from the browser's assistant choice and the saved local settings (on, and which gateway is active). Pure. */
export function currentOf(assistant: string | undefined, local: { enabled: boolean; active?: string | undefined } | undefined): Current {
  if (assistant === "claude-channels") return "claude";
  if (assistant === "local" && local?.enabled === true && local.active !== undefined) return { gatewayId: local.active };
  return undefined;
}

/** The tile of the assistant that answers now, while it still can (board 18/12/2026): Claude whose headless check answered or
 *  that is connected, or the active saved gateway when it is ready. Undefined otherwise, so the usual order chooses. */
export function currentTile(tiles: readonly Tile[], claude: ClaudeState, current: Current): string | undefined {
  if (current === undefined) return undefined;
  if (current === "claude") return claude === "headless" || claude === "connected" ? "claude" : undefined;
  return tiles.find((t) => t.saved && t.dot === "ready" && "gatewayId" in t.aim && t.aim.gatewayId === current.gatewayId)?.id;
}

/** The tile that is chosen already: the assistant that answers now (a lazy Enter never switches away from it), then a saved
 *  gateway that answers, one that is ready, Claude connected, one that needs a key, one with an error. Nothing found (a Claude
 *  Code that could be connected is not "found"): Ollama, which needs no key and no account. */
export function chooseTile(tiles: readonly Tile[], claude: ClaudeState, keep?: string, current?: Current): string {
  // After "Start it" the tile just started stays chosen once it answers, so the screen goes on to its key step by itself.
  if (keep !== undefined && tiles.some((x) => x.id === keep && x.dot !== "off")) return keep;
  const now = currentTile(tiles, claude, current);
  if (now !== undefined) return now;
  const first = (f: (t: Tile) => boolean): Tile | undefined => tiles.find(f);
  const hit = first((t) => t.saved && t.dot === "ready") ?? first((t) => t.dot === "ready");
  if (hit !== undefined) return hit.id;
  if (claude === "connected" || isHeadless(claude)) return "claude";
  return (first((t) => t.dot === "key") ?? first((t) => t.dot === "bad") ?? first((t) => t.dot === "off" && t.install !== undefined))?.id ?? "ollama";
}

/** Which of the words under a tile: its key into the i18n files. */
export const DOT_WORD: Record<Dot, "cs.dot.ready" | "cs.dot.key" | "cs.dot.bad" | "cs.dot.off"> = {
  ready: "cs.dot.ready", key: "cs.dot.key", bad: "cs.dot.bad", off: "cs.dot.off",
};

/** The three dots of the big mark take the state of the three main gateways; hollow ones stay as they are. */
export const markDots = (tiles: readonly Tile[]): Dot[] => MAIN_KINDS.map((k) => tiles.find((t) => t.id === k)?.dot ?? "off");

/** What the lead line under the title says, as a key and the name to put in it. */
export function leadOf(tiles: readonly Tile[], chosen: string, seeking: boolean, claudeChat?: string, current?: boolean): { key: "cs.lead.off" | "cs.lead.seek" | "cs.lead.ready" | "cs.lead.key" | "cs.lead.bad" | "cs.lead.none" | "cs.lead.claude" | "cs.lead.claude.no" | "cs.lead.current"; name: string } {
  if (seeking) return { key: "cs.lead.seek", name: "" };
  const t = tiles.find((x) => x.id === chosen);
  if (chosen === "claude" && claudeChat === "no-answer") return { key: "cs.lead.claude.no", name: "Claude" };
  if (current === true) return { key: "cs.lead.current", name: chosen === "claude" ? "Claude" : t?.name ?? "" };
  if (chosen === "claude") return { key: "cs.lead.claude", name: "Claude" };
  if (t?.dot === "off" && t.install !== undefined) return { key: "cs.lead.off", name: t.name };
  if (t === undefined || t.dot === "off") return { key: "cs.lead.none", name: "Ollama" };
  return { key: t.dot === "ready" ? "cs.lead.ready" : t.dot === "key" ? "cs.lead.key" : "cs.lead.bad", name: t.name };
}

/** The Claude tile's state: an installed Claude Code runs headless; else the plan of the channel connect flow (undefined: no answer). */
export function claudeOf(plan: { state: string } | undefined, headless?: { installed: boolean; check: { ok: boolean; code?: string } | null }): ClaudeState {
  if (headless?.installed === true) return headless.check?.ok === true ? "headless" : headless.check?.code === "claude-signin" ? "signin" : "check";
  return plan?.state === "connected" ? "connected" : plan?.state === "plan" ? "plan" : "none";
}

/**
 * Whether the cockpit tabs are drawn (not the connect screen). A model is chosen, or the person chose "Look around first,
 * without a model", or the page is a phone or a paired phone. Skipping once leaves the tabs open with no assistant: the
 * model pill and Settings connect one later. Pure.
 */
export const cockpitOpen = (v: { chosen: boolean; skipped: boolean; phone: boolean; paired: boolean }): boolean => v.chosen || v.skipped || v.phone || v.paired;

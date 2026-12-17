// The assistant choice and the local model gateway settings (#132, board amendment of rule 4, 13/12/2026).
// Files in the ZenArch home, nowhere else:
//   assistant.json    { choice, local: { enabled, endpoint, model, images }, gateways: [{ id, name, endpoint, images }], active }
//                     no secret in it; `local` is the view of the active gateway, rewritten on each save (P1-099)
//   local-model.key   the key of the gateway "default", alone, owner-only mode; another gateway's key is in
//                     local-model.<id>.key. Read only by the server, never sent to the browser.
// Every endpoint must be a loopback address. Nothing here touches the network.
import { randomBytes } from "node:crypto";
import { chmodSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { resolveInside } from "./paths.ts";

export type AssistantChoice = "claude" | "local";

export interface LocalModelSettings {
  /** Off by default: no request goes to the gateway until the user turns it on. */
  enabled: boolean;
  /** The OpenAI-compatible base URL, ending in /v1, or "" when not set. */
  endpoint: string;
  model: string;
  /** The model takes images (#142). Off by default: images are refused until the user says so. */
  images: boolean;
}

/** One saved gateway (P1-099). The model is picked per use, so it is not saved here. */
export interface SavedGateway {
  id: string;
  name: string;
  endpoint: string;
  images: boolean;
  /** The connect handshake stored its greeting and its check once for this gateway (P6-128). Absent until then. */
  greeted?: true;
}

export interface AssistantSettings {
  /** Unset until the user answers the first-run question. */
  choice?: AssistantChoice;
  /** The active gateway, its model and the on/off switch. */
  local: LocalModelSettings;
  gateways: SavedGateway[];
  active?: string;
}

/** What the browser may see: the settings plus whether a key is saved, never the key. */
export interface PublicAssistantSettings {
  choice?: AssistantChoice;
  local: LocalModelSettings & { keySet: boolean };
  /** The saved gateways (P1-095), each with whether its own key is saved. */
  gateways: (SavedGateway & { keySet: boolean })[];
  active?: string;
}

const SETTINGS_FILE = "assistant.json";
const KEY_FILE = "local-model.key";
export const MAX_KEY = 512;
export const MAX_MODEL = 200;
export const MAX_NAME = 60;
/** The night run's suggestion until the board answers (#247). */
export const MAX_GATEWAYS = 10;
/** The id of the gateway read from the old single-gateway file; its key stays in local-model.key. */
export const DEFAULT_GATEWAY = "default";
const GATEWAY_ID = /^[a-z0-9][a-z0-9-]{0,31}$/;
/** The only host names accepted for the gateway (URL.hostname writes ::1 as [::1]). */
export const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(["127.0.0.1", "localhost", "[::1]"]);

const EMPTY: AssistantSettings = { local: { enabled: false, endpoint: "", model: "", images: false }, gateways: [] };
// Control characters would let a value break a header or a log line.
const CONTROL = /[\u0000-\u001f\u007f]/;

/** True for an http(s) URL on a loopback host. */
export function isLoopbackUrl(url: URL): boolean {
  return (url.protocol === "http:" || url.protocol === "https:") && LOOPBACK_HOSTS.has(url.hostname.toLowerCase());
}

/**
 * The endpoint in one form: http(s), loopback host, no user, query or fragment, path ending in /v1.
 * "http://127.0.0.1:11434" and "http://127.0.0.1:11434/v1/" both give "http://127.0.0.1:11434/v1".
 * Throws a plain sentence for the user on anything else.
 */
export function normalizeEndpoint(raw: string): string {
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    throw new Error("the endpoint is not a URL");
  }
  if (!isLoopbackUrl(url)) throw new Error("the endpoint must be http on 127.0.0.1, ::1 or localhost");
  if (url.username !== "" || url.password !== "") throw new Error("put the key in the key field, not in the URL");
  if (url.search !== "" || url.hash !== "") throw new Error("the endpoint takes no query or fragment");
  let path = url.pathname.replace(/\/+$/, "");
  if (!path.endsWith("/v1")) path += "/v1";
  return `${url.protocol}//${url.host}${path}`;
}

export function checkKey(key: string): void {
  if (key.length > MAX_KEY) throw new Error(`the key is over ${MAX_KEY} characters`);
  if (CONTROL.test(key)) throw new Error("the key has a line break or a control character");
}

export function checkModel(model: string): void {
  if (model.length > MAX_MODEL) throw new Error(`the model name is over ${MAX_MODEL} characters`);
  if (CONTROL.test(model)) throw new Error("the model name has a control character");
}

function settingsPath(home: string): string {
  return resolveInside(home, SETTINGS_FILE);
}

function keyPath(home: string, id: string): string {
  if (!GATEWAY_ID.test(id)) throw new Error("invalid gateway id");
  return resolveInside(home, id === DEFAULT_GATEWAY ? KEY_FILE : `local-model.${id}.key`);
}

export function checkName(name: string): void {
  if (name.length > MAX_NAME) throw new Error(`the gateway name is over ${MAX_NAME} characters`);
  if (CONTROL.test(name)) throw new Error("the gateway name has a control character");
}

/** A saved gateway from a hand-editable value, or undefined when any part is wrong. */
function readGateway(v: unknown): SavedGateway | undefined {
  const g = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const { id, name, endpoint } = g;
  if (typeof id !== "string" || !GATEWAY_ID.test(id) || typeof name !== "string" || typeof endpoint !== "string") return undefined;
  try {
    checkName(name);
    return { id, name, endpoint: normalizeEndpoint(endpoint), images: g["images"] === true, ...(g["greeted"] === true ? { greeted: true as const } : {}) };
  } catch {
    // silent: a hand-edited endpoint that is not loopback is never used
    return undefined; // a hand-edited non-loopback endpoint is never used
  }
}

/** Point `local` at the active gateway (the first one if the saved id is gone); with none, the model is off. */
function withActive(s: AssistantSettings): AssistantSettings {
  const g = s.gateways.find((x) => x.id === s.active) ?? s.gateways[0];
  if (g === undefined) delete s.active;
  else s.active = g.id;
  s.local = { enabled: s.local.enabled && g !== undefined, endpoint: g?.endpoint ?? "", model: s.local.model, images: g?.images ?? false };
  return s;
}

// writeFileSync sets the mode only when it creates the file; chmod keeps an old file owner-only too.
function writePrivate(file: string, text: string): void {
  writeFileSync(file, text, { mode: 0o600 });
  chmodSync(file, 0o600);
}

/** The saved settings; defaults (off, no choice) when the file is missing or broken. */
export function readSettings(home: string): AssistantSettings {
  let v: Record<string, unknown>;
  try {
    v = JSON.parse(readFileSync(settingsPath(home), "utf8")) as Record<string, unknown>;
  } catch {
    return structuredClone(EMPTY);
  }
  const out = structuredClone(EMPTY);
  if (v["choice"] === "claude" || v["choice"] === "local") out.choice = v["choice"];
  const local = (typeof v["local"] === "object" && v["local"] !== null ? v["local"] : {}) as Record<string, unknown>;
  out.local.enabled = local["enabled"] === true;
  for (const raw of Array.isArray(v["gateways"]) ? v["gateways"] : []) {
    const g = readGateway(raw);
    if (g !== undefined && out.gateways.length < MAX_GATEWAYS && !out.gateways.some((x) => x.id === g.id)) out.gateways.push(g);
  }
  // A file from before P1-099 has one gateway in `local`: it becomes "default", named after its host.
  if (!Array.isArray(v["gateways"])) {
    const g = readGateway({ ...local, id: DEFAULT_GATEWAY, name: "" });
    if (g !== undefined) out.gateways.push({ ...g, name: new URL(g.endpoint).host });
  }
  if (typeof v["active"] === "string") out.active = v["active"];
  if (typeof local["model"] === "string") {
    try {
      checkModel(local["model"]);
      out.local.model = local["model"];
    } catch {
      // silent: keep ""
    }
  }
  return withActive(out);
}

export interface SettingsPatch {
  choice?: AssistantChoice;
  enabled?: boolean;
  images?: boolean;
  endpoint?: string;
  model?: string;
  /** A new key; "" removes the saved key. Undefined keeps it. */
  key?: string;
}

function setKey(home: string, id: string, raw: string): void {
  const key = raw.trim();
  checkKey(key);
  if (key === "") rmSync(keyPath(home, id), { force: true });
  else writePrivate(keyPath(home, id), key);
}

function write(home: string, s: AssistantSettings): void {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  writePrivate(settingsPath(home), `${JSON.stringify(withActive(s), null, 2)}\n`);
}

/** Apply a patch to the active gateway, check every value, write the files, and return what the browser may see. */
export function saveSettings(home: string, patch: SettingsPatch): PublicAssistantSettings {
  const next = readSettings(home);
  const id = next.active ?? DEFAULT_GATEWAY;
  if (patch.choice !== undefined) next.choice = patch.choice;
  if (patch.model !== undefined) {
    checkModel(patch.model.trim());
    next.local.model = patch.model.trim();
  }
  if (patch.enabled !== undefined) next.local.enabled = patch.enabled;
  let g = next.gateways.find((x) => x.id === id);
  if (patch.endpoint !== undefined && patch.endpoint.trim() === "") {
    // An empty endpoint forgets the active gateway. Only the "default" key stays, as before P1-099.
    next.gateways = next.gateways.filter((x) => x !== g);
    if (id !== DEFAULT_GATEWAY) rmSync(keyPath(home, id), { force: true });
    g = undefined;
  } else if (patch.endpoint !== undefined) {
    const endpoint = normalizeEndpoint(patch.endpoint);
    if (g === undefined) next.gateways.unshift((g = { id, name: new URL(endpoint).host, endpoint, images: false }));
    else g.endpoint = endpoint;
  }
  if (patch.images !== undefined && g !== undefined) g.images = patch.images;
  if (next.local.enabled && g === undefined) throw new Error("set the endpoint before turning the local model on");
  if (patch.key !== undefined) setKey(home, g?.id ?? id, patch.key);
  if (g !== undefined) next.active = g.id;
  write(home, next);
  return publicSettings(home);
}

export interface GatewayInput {
  /** Unset to add a new gateway. */
  id?: string;
  name: string;
  endpoint: string;
  images?: boolean;
  /** A new key; "" removes it. Undefined keeps it. */
  key?: string;
}

/** Add or change one saved gateway; returns its id. The active gateway does not change. */
export function saveGateway(home: string, input: GatewayInput): string {
  const next = readSettings(home);
  const name = input.name.trim();
  checkName(name);
  const endpoint = normalizeEndpoint(input.endpoint);
  if (input.key !== undefined) checkKey(input.key.trim());
  let g = next.gateways.find((x) => x.id === input.id);
  if (input.id !== undefined && g === undefined) throw new Error("no saved gateway has this id");
  if (g === undefined) {
    if (next.gateways.length >= MAX_GATEWAYS) throw new Error(`at most ${MAX_GATEWAYS} gateways can be saved`);
    next.gateways.push((g = { id: `g-${randomBytes(4).toString("hex")}`, name: "", endpoint, images: false }));
  }
  g.name = name === "" ? new URL(endpoint).host : name;
  g.endpoint = endpoint;
  if (input.images !== undefined) g.images = input.images;
  if (input.key !== undefined) setKey(home, g.id, input.key);
  write(home, next);
  return g.id;
}

/** Remember that the greeting and the check of this gateway were stored (P6-128); `false` forgets it. */
export function markGreeted(home: string, id: string, greeted = true): void {
  const next = readSettings(home);
  const g = next.gateways.find((x) => x.id === id);
  if (g === undefined) throw new Error("no saved gateway has this id");
  if (greeted) g.greeted = true;
  else delete g.greeted;
  write(home, next);
}

/** Forget a saved gateway and its key. Removing the active one makes the first left active. */
export function removeGateway(home: string, id: string): void {
  const next = readSettings(home);
  if (!next.gateways.some((x) => x.id === id)) throw new Error("no saved gateway has this id");
  next.gateways = next.gateways.filter((x) => x.id !== id);
  rmSync(keyPath(home, id), { force: true });
  write(home, next);
}

/** Make a saved gateway active with one of its models. */
export function useGateway(home: string, id: string, model: string): void {
  const next = readSettings(home);
  if (!next.gateways.some((x) => x.id === id)) throw new Error("no saved gateway has this id");
  checkModel(model.trim());
  next.active = id;
  next.local.model = model.trim();
  write(home, next);
}

/** The key of a gateway (the active one by default), or undefined. Server only; never return it to a client. */
export function readKey(home: string, id = readSettings(home).active ?? DEFAULT_GATEWAY): string | undefined {
  try {
    const key = readFileSync(keyPath(home, id), "utf8").trim();
    return key === "" ? undefined : key;
  } catch {
    // silent: no readable key file means no key; the gateway then answers key-refused if it needs one
    return undefined;
  }
}

/** The settings, the active gateway as `local`, and the saved gateways (P1-095): whether a key is set, never the key. */
export function publicSettings(home: string): PublicAssistantSettings {
  const s = readSettings(home);
  const gateways = s.gateways.map((g) => ({ ...g, keySet: readKey(home, g.id) !== undefined }));
  return {
    ...(s.choice === undefined ? {} : { choice: s.choice }),
    local: { ...s.local, keySet: readKey(home) !== undefined },
    gateways,
    ...(s.active === undefined ? {} : { active: s.active }),
  };
}

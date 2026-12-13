// The assistant choice and the local model gateway settings (#132, board amendment of rule 4, 13/12/2026).
// Two files in the ZenArch home, nowhere else:
//   assistant.json    { choice, local: { enabled, endpoint, model } }   no secret in it
//   local-model.key   the gateway key, alone, owner-only mode; read only by the server, never sent to the browser
// The endpoint must be a loopback address. Nothing here touches the network.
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

export interface AssistantSettings {
  /** Unset until the user answers the first-run question. */
  choice?: AssistantChoice;
  local: LocalModelSettings;
}

/** What the browser may see: the settings plus whether a key is saved, never the key. */
export interface PublicAssistantSettings {
  choice?: AssistantChoice;
  local: LocalModelSettings & { keySet: boolean };
}

const SETTINGS_FILE = "assistant.json";
const KEY_FILE = "local-model.key";
export const MAX_KEY = 512;
export const MAX_MODEL = 200;
/** The only host names accepted for the gateway (URL.hostname writes ::1 as [::1]). */
export const LOOPBACK_HOSTS: ReadonlySet<string> = new Set(["127.0.0.1", "localhost", "[::1]"]);

const EMPTY: AssistantSettings = { local: { enabled: false, endpoint: "", model: "", images: false } };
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

function keyPath(home: string): string {
  return resolveInside(home, KEY_FILE);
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
  out.local.images = local["images"] === true;
  if (typeof local["endpoint"] === "string" && local["endpoint"] !== "") {
    try {
      out.local.endpoint = normalizeEndpoint(local["endpoint"]);
    } catch {
      out.local.enabled = false; // a hand-edited non-loopback endpoint is never used
    }
  }
  if (typeof local["model"] === "string") {
    try {
      checkModel(local["model"]);
      out.local.model = local["model"];
    } catch {
      // keep ""
    }
  }
  return out;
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

/** Apply a patch, check every value, write the files, and return what the browser may see. */
export function saveSettings(home: string, patch: SettingsPatch): PublicAssistantSettings {
  mkdirSync(home, { recursive: true, mode: 0o700 });
  const next = readSettings(home);
  if (patch.choice !== undefined) next.choice = patch.choice;
  if (patch.endpoint !== undefined) next.local.endpoint = patch.endpoint.trim() === "" ? "" : normalizeEndpoint(patch.endpoint);
  if (patch.model !== undefined) {
    checkModel(patch.model.trim());
    next.local.model = patch.model.trim();
  }
  if (patch.enabled !== undefined) next.local.enabled = patch.enabled;
  if (patch.images !== undefined) next.local.images = patch.images;
  if (next.local.enabled && next.local.endpoint === "") throw new Error("set the endpoint before turning the local model on");
  if (patch.key !== undefined) {
    const key = patch.key.trim();
    checkKey(key);
    if (key === "") rmSync(keyPath(home), { force: true });
    else writePrivate(keyPath(home), key);
  }
  writePrivate(settingsPath(home), `${JSON.stringify(next, null, 2)}\n`);
  return publicSettings(home);
}

/** The key for the gateway request, or undefined. Server only; never return it to a client. */
export function readKey(home: string): string | undefined {
  try {
    const key = readFileSync(keyPath(home), "utf8").trim();
    return key === "" ? undefined : key;
  } catch {
    return undefined;
  }
}

export function publicSettings(home: string): PublicAssistantSettings {
  const s = readSettings(home);
  return { ...(s.choice === undefined ? {} : { choice: s.choice }), local: { ...s.local, keySet: readKey(home) !== undefined } };
}

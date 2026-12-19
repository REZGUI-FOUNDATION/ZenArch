// The user's preferences, the only thing the UI stores (in the browser, docs/ui.md). Pure parse
// and defaults; a bad or old value falls back field by field, never breaking the screen.
import type { Lang } from "./i18n.ts";
import { parseChatSize } from "./chat-size.ts";
import type { ChatSize } from "./chat-size.ts";
import { parseIds } from "./pins.ts";
import { SETTINGS_TABS } from "./settings-tabs.ts";
import type { SettingsTab } from "./settings-tabs.ts";

export type Theme = "system" | "light" | "dark";
export type Level = "seat" | "ops" | "hq";
export const TABS = ["command", "needs", "sessions", "agents", "tasks", "plans", "quota", "health", "security", "settings"] as const;
export type TabId = (typeof TABS)[number];

export type Assistant = "claude-channels" | "local";
/**
 * Switch for the "local model gateway" choice (FreeLLMAPI, OmniRoute, Ollama, LM Studio...). Keep it false until
 * the local-model Settings card exists; then set it to true and open that card from Welcome.tsx and Settings.tsx.
 */
export const LOCAL_MODEL_READY = true;
/** The assistant choices offered today. */
export const ASSISTANTS: readonly Assistant[] = LOCAL_MODEL_READY ? ["claude-channels", "local"] : ["claude-channels"];

export interface Prefs {
  /** Unset: follow the browser language. */
  lang?: Lang;
  theme: Theme;
  level: Level;
  /** Tabs turned off. Settings stays on, or there would be no way back. */
  tabsOff: TabId[];
  /** Browser notifications when something new needs you. Off until the user turns it on. */
  notify: boolean;
  /** A short beep when something new needs you. Off until the user turns it on. */
  sound: boolean;
  /** Session ids hidden from Needs you, alerts and sound (at most 200). */
  muted: string[];
  /** Session ids kept at the top of the session lists (at most 200). */
  pinned: string[];
  /** Voice dictation with the browser's speech service. Off until the user turns it on. */
  voice: boolean;
  /** The assistant (main model) the user chose on first entry. Unset: not chosen yet. */
  assistant?: Assistant;
  /** The one-time "development channels warning" notice of New chat was shown (#162). */
  launchNoticeSeen?: boolean;
  /** The size of the chat (P6-135). Unset: the first time, which depends on whether a model or a live chat is there. */
  chat?: ChatSize;
  /** "Look around first, without a model" was chosen on the connect screen (P6-134): it does not come back by itself. */
  connectSkipped?: boolean;
  /** The sub-tab of Settings that was open last. */
  settingsTab?: SettingsTab;
}

export const DEFAULT_PREFS: Prefs = { theme: "system", level: "seat", tabsOff: [], notify: false, sound: false, muted: [], pinned: [], voice: false };
export const PREFS_KEY = "zenarch.prefs.v1";

const pick = <T extends string>(value: unknown, allowed: readonly T[]): T | undefined =>
  allowed.find((a) => a === value);

export function parsePrefs(text: string | null): Prefs {
  let raw: Record<string, unknown> = {};
  try {
    const value: unknown = JSON.parse(text ?? "{}");
    if (typeof value === "object" && value !== null && !Array.isArray(value)) raw = value as Record<string, unknown>;
  } catch {
    // silent: keep the defaults
  }
  const off = Array.isArray(raw["tabsOff"]) ? raw["tabsOff"] : [];
  const prefs: Prefs = {
    theme: pick(raw["theme"], ["system", "light", "dark"]) ?? DEFAULT_PREFS.theme,
    level: pick(raw["level"], ["seat", "ops", "hq"]) ?? DEFAULT_PREFS.level,
    tabsOff: TABS.filter((t) => t !== "settings" && off.includes(t)),
    notify: raw["notify"] === true,
    sound: raw["sound"] === true,
    muted: parseIds(raw["muted"]),
    pinned: parseIds(raw["pinned"]),
    voice: raw["voice"] === true,
  };
  const lang = pick(raw["lang"], ["en", "ar"]);
  if (lang) prefs.lang = lang;
  const assistant = pick(raw["assistant"], ["claude-channels", "local"]);
  if (assistant) prefs.assistant = assistant;
  if (raw["launchNoticeSeen"] === true) prefs.launchNoticeSeen = true;
  if (raw["connectSkipped"] === true) prefs.connectSkipped = true;
  const settingsTab = pick(raw["settingsTab"], SETTINGS_TABS);
  if (settingsTab) prefs.settingsTab = settingsTab;
  const chat = parseChatSize(raw["chat"]);
  if (chat) prefs.chat = chat;
  return prefs;
}

/** The theme to put on the page: undefined lets the CSS follow the system. */
export function themeAttr(theme: Theme): "light" | "dark" | undefined {
  return theme === "system" ? undefined : theme;
}

/** Tabs of each level (docs/ui.md): the seat keeps five sections at most; Settings is always reachable. */
const LEVEL_TABS: Record<Level, readonly TabId[]> = {
  seat: ["command", "needs", "sessions", "agents", "quota", "settings"],
  ops: ["command", "needs", "sessions", "agents", "tasks", "plans", "quota", "health", "security", "settings"],
  hq: TABS,
};

/**
 * Tabs that are on in Settings but not shown at this level, with the first level that shows them (audit 18/12/2026,
 * section 3): Settings says so instead of a checked box that seems to do nothing. Pure.
 */
export function hiddenAtLevel(level: Level, tabsOff: readonly TabId[]): { tabs: TabId[]; from: Level } | undefined {
  const order: readonly Level[] = ["seat", "ops", "hq"];
  const tabs = TABS.filter((t) => !tabsOff.includes(t) && !LEVEL_TABS[level].includes(t));
  if (tabs.length === 0) return undefined;
  const from = order.slice(order.indexOf(level) + 1).find((l) => tabs.every((t) => LEVEL_TABS[l].includes(t))) ?? "hq";
  return { tabs, from };
}

export function visibleTabs(level: Level, tabsOff: readonly TabId[]): TabId[] {
  return LEVEL_TABS[level].filter((t) => !tabsOff.includes(t));
}

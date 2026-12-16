// The form that adds or changes a bot profile (P6-073, design docs/design/P6-060-bot-profile.md). A draft in, the
// first problem of each field or the profile out; pure. The server checks the whole profile again, takes it only
// from the human and audits it.
import { errorOf, parseBots } from "./bots.ts";
import type { Bot } from "./bots.ts";
import type { Key } from "./i18n.ts";

/** The action kinds a bot may have, in the core's order (test/ui-bot-form.test.ts keeps them the same). */
export const BOT_KINDS = ["read", "edit-project-files", "run-shell", "fetch-web", "call-mcp-tool", "git-push", "publish", "send-message", "spend", "change-security-settings", "change-autonomy"] as const;
export const CEILINGS = ["L0", "L1", "L2"] as const;
/** The choice "a chat plugin": its name is typed. The other choices are whole channel ids. */
export const PLUGIN = "channel:";

export interface Draft { id: string; name: string; pick: string; plugin: string; owner: string; capabilities: string[]; autonomy: Bot["autonomy"]; ceiling: Bot["ceiling"] }

/** The strictest start: it asks for every action and may do nothing until the human ticks it. */
export const EMPTY: Draft = { id: "", name: "", pick: "none", plugin: "", owner: "human", capabilities: [], autonomy: "ask", ceiling: "L0" };

export function draftOf(b: Bot): Draft {
  const plugin = b.channel.startsWith(PLUGIN);
  return { id: b.id, name: b.name, pick: plugin ? PLUGIN : b.channel, plugin: plugin ? b.channel.slice(PLUGIN.length) : "", owner: b.owner, capabilities: b.capabilities, autonomy: b.autonomy, ceiling: b.ceiling };
}

/** An id from a name, "" when the name has no Latin letter (the human then types one). */
export function idFrom(name: string): string {
  const s = name.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^[^a-z]+/, "");
  return s.slice(0, 40).replace(/-+$/, "");
}

export type Field = "name" | "id" | "plugin";

/** What is wrong, per field, in the order of the form. `taken`: the ids in use when adding; undefined when changing. */
export function problems(d: Draft, taken?: readonly string[]): Partial<Record<Field, Key>> {
  const out: Partial<Record<Field, Key>> = {};
  if (d.name.trim() === "" || d.name.trim().length > 80) out.name = "bots.bad.name";
  if (!/^[a-z][a-z0-9-]{0,39}$/.test(d.id)) out.id = "bots.bad.id";
  else if (taken?.includes(d.id)) out.id = "bots.bad.taken";
  if (d.pick === PLUGIN && !/^[a-z][a-z0-9-]{0,63}$/.test(d.plugin.trim())) out.plugin = "bots.bad.plugin";
  return out;
}

/** The profile the server takes, format 1. The kinds keep the core's order, whatever order they were ticked in. */
export function profileOf(d: Draft): { profile: 1 } & Bot {
  return { profile: 1, id: d.id, name: d.name.trim(), channel: d.pick === PLUGIN ? `${PLUGIN}${d.plugin.trim()}` : d.pick, owner: d.owner, capabilities: BOT_KINDS.filter((k) => d.capabilities.includes(k)), autonomy: d.autonomy, ceiling: d.ceiling };
}

export interface HookChoice { channel: string; name: string }

/** The live webhook connections as channels, from the answer of GET /api/connections. Pure. */
export function hookChoices(v: unknown): HookChoice[] {
  const list = typeof v === "object" && v !== null ? (v as { connections?: unknown }).connections : undefined;
  if (!Array.isArray(list)) return [];
  return (list as (Record<string, unknown> | null)[]).flatMap((c) => (c !== null && c["kind"] === "webhook" && c["revoked"] === undefined && typeof c["id"] === "string" && typeof c["name"] === "string" ? [{ channel: `hook:${c["id"]}`, name: c["name"] }] : []));
}

/** The webhook choices; none when they cannot be read, and the form still works. */
export async function fetchHooks(doFetch: typeof fetch = fetch): Promise<HookChoice[]> {
  try {
    const res = await doFetch("/api/connections", { credentials: "same-origin", cache: "no-store" });
    return res.ok ? hookChoices(await res.json()) : [];
  } catch {
    return [];
  }
}

/** Add or change a bot; the saved profile comes from the server's answer. */
export async function saveBot(change: boolean, d: Draft, doFetch: typeof fetch = fetch): Promise<{ ok: true; bot: Bot } | { ok: false; why?: string }> {
  let res: Response;
  try {
    res = await doFetch(change ? "/api/bots/change" : "/api/bots", { method: "POST", credentials: "same-origin", headers: { "content-type": "application/json" }, body: JSON.stringify(profileOf(d)) });
  } catch {
    return { ok: false };
  }
  const body = await res.text().catch(() => "");
  if (!res.ok) return { ok: false, why: errorOf(body) ?? `HTTP ${res.status}` };
  try {
    const bot = parseBots({ bots: [(JSON.parse(body) as { bot?: unknown } | null)?.bot] })[0];
    return bot === undefined ? { ok: false } : { ok: true, bot };
  } catch {
    return { ok: false };
  }
}

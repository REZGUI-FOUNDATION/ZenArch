// Bot profile format v1 (task P6-069, design docs/design/P6-060-bot-profile.md).
// One small versioned profile per bot. Pure: a value in, a profile or the first problem in plain words out.
// A reader accepts the format versions it knows and refuses a higher one, as the plugin contract does.
// The ceiling can only refuse: L3 and L4 are never a bot's ceiling.
import { ACTION_KINDS, type ActionKind } from "./autonomy.ts";

export const PROFILE_VERSIONS = [1] as const;
export const BOT_ID = /^[a-z][a-z0-9-]{0,39}$/;
export const BOT_CEILINGS = ["L0", "L1", "L2"] as const;
export type BotCeiling = (typeof BOT_CEILINGS)[number];

export interface BotProfile {
  profile: 1;
  id: string;
  name: string;
  /** A destination id (`channel:<plugin>`, `hook:<id>`) or `none`. */
  channel: string;
  /** `human`, or the register id of the agent that runs the bot. */
  owner: string;
  capabilities: ActionKind[];
  autonomy: "ask" | "rules";
  ceiling: BotCeiling;
}

const FIELDS = ["profile", "id", "name", "channel", "owner", "capabilities", "autonomy", "ceiling"];
const CHANNEL = /^(none|channel:[a-z][a-z0-9-]{0,63}|hook:[0-9a-f-]{36})$/;
const OWNER = /^(human|session:[A-Za-z0-9-]{1,100}|agent:[^\s/]{1,200}\/[^\s]{1,200})$/;

export type ProfileCheck = { ok: true; profile: BotProfile } | { ok: false; problem: string };

const no = (problem: string): ProfileCheck => ({ ok: false, problem });

/** Check one profile. Pure. */
export function checkBotProfile(value: unknown): ProfileCheck {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return no("a profile is an object");
  const p = value as Record<string, unknown>;
  const v = p["profile"];
  if (typeof v !== "number" || !Number.isInteger(v)) return no("profile is the format version, a whole number");
  if (!(PROFILE_VERSIONS as readonly number[]).includes(v)) return no(`format version ${v} is not known; this ZenArch reads version ${PROFILE_VERSIONS.join(", ")}`);
  const extra = Object.keys(p).find((k) => !FIELDS.includes(k));
  if (extra !== undefined) return no(`unknown field ${JSON.stringify(extra)}`);
  const { id, name, channel, owner, capabilities, autonomy, ceiling } = p;
  if (typeof id !== "string" || !BOT_ID.test(id)) return no("id is 1 to 40 lower-case letters, digits or hyphens, starting with a letter");
  if (typeof name !== "string" || name.trim().length < 1 || name.length > 80) return no("name is 1 to 80 characters");
  if (typeof channel !== "string" || !CHANNEL.test(channel)) return no("channel is none, channel:<plugin> or hook:<id>");
  if (typeof owner !== "string" || !OWNER.test(owner)) return no("owner is human or a register id");
  if (!Array.isArray(capabilities) || capabilities.length > ACTION_KINDS.length) return no(`capabilities is a list of at most ${ACTION_KINDS.length} action kinds`);
  const unknown = capabilities.find((c) => !(ACTION_KINDS as readonly unknown[]).includes(c));
  if (unknown !== undefined) return no(`unknown capability ${JSON.stringify(unknown)}`);
  if (new Set(capabilities).size !== capabilities.length) return no("a capability is listed twice");
  if (autonomy !== "ask" && autonomy !== "rules") return no("autonomy is ask or rules");
  if (!(BOT_CEILINGS as readonly unknown[]).includes(ceiling)) return no("ceiling is L0, L1 or L2; L3 and L4 are never a bot's ceiling");
  return { ok: true, profile: { profile: 1, id, name: name.trim(), channel, owner, capabilities: capabilities as ActionKind[], autonomy, ceiling: ceiling as BotCeiling } };
}

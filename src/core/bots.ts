// Bot profiles in the control state (task P6-062, design docs/design/P6-060-bot-profile.md, "Where it lives").
// Control document bots.json { v: 1, bots: [profile, ...] }, at most 200. Add, change and remove are for the
// human only; each is audited (bot.add, bot.change, bot.remove, bot.refused). A bad profile is refused whole
// with the first problem in plain words (bot-profile.ts). The register shows each bot as `bot:<id>`.
import { AuditLog } from "./audit.ts";
import { type BotProfile, checkBotProfile } from "./bot-profile.ts";
import { readDoc, type Source, writeDoc } from "./control.ts";
import type { JournalRecord } from "./journal.ts";

export const BOTS_DOC = "bots";
export const MAX_BOTS = 200;

const audit = (home: string, actor: string, action: string, target: string, detail: Record<string, unknown>, now: Date): void => {
  new AuditLog(home).append({ actor, action, target, detail }, { at: now });
};

/** Every bot profile. A damaged file throws: nothing is guessed. */
export function listBots(home: string): BotProfile[] {
  const raw = readDoc(home, BOTS_DOC) as { v?: unknown; bots?: unknown } | undefined;
  if (raw === undefined) return [];
  if (raw.v !== 1 || !Array.isArray(raw.bots) || raw.bots.length > MAX_BOTS) throw new Error("the bots file is damaged");
  return raw.bots.map((b) => {
    const c = checkBotProfile(b);
    if (!c.ok) throw new Error(`the bots file is damaged: ${c.problem}`);
    return c.profile;
  });
}

function save(home: string, bots: BotProfile[]): void {
  const doc: { v: 1; bots: BotProfile[] } = { v: 1, bots };
  writeDoc(home, BOTS_DOC, doc);
}

function refuse(home: string, source: Source, what: string, target: string, reason: string, now: Date): never {
  audit(home, source.kind, "bot.refused", target.slice(0, 40), { action: what, reason }, now);
  throw new Error(reason);
}

function checked(home: string, source: Source, what: string, value: unknown, now: Date): BotProfile {
  const id = typeof value === "object" && value !== null && typeof (value as { id?: unknown }).id === "string" ? (value as { id: string }).id : "bot";
  if (source.kind !== "human") refuse(home, source, what, id, `only the human may ${what} a bot, not ${source.kind}`, now);
  const c = checkBotProfile(value);
  if (!c.ok) refuse(home, source, what, id, c.problem, now);
  return c.profile;
}

/** Add a bot for the human. Its id must be new. */
export function addBot(home: string, source: Source, value: unknown, now: Date = new Date()): BotProfile {
  const bot = checked(home, source, "add", value, now);
  const bots = listBots(home);
  if (bots.some((b) => b.id === bot.id)) refuse(home, source, "add", bot.id, `a bot named ${bot.id} exists`, now);
  if (bots.length >= MAX_BOTS) refuse(home, source, "add", bot.id, `at most ${MAX_BOTS} bots`, now);
  save(home, [...bots, bot]);
  audit(home, "human", "bot.add", bot.id, { channel: bot.channel, ceiling: bot.ceiling, autonomy: bot.autonomy }, now);
  return bot;
}

/** Replace a bot's profile for the human. The id names the bot and does not change. */
export function changeBot(home: string, source: Source, value: unknown, now: Date = new Date()): BotProfile {
  const bot = checked(home, source, "change", value, now);
  const bots = listBots(home);
  const at = bots.findIndex((b) => b.id === bot.id);
  if (at < 0) refuse(home, source, "change", bot.id, "unknown bot", now);
  bots[at] = bot;
  save(home, bots);
  audit(home, "human", "bot.change", bot.id, { channel: bot.channel, ceiling: bot.ceiling, autonomy: bot.autonomy }, now);
  return bot;
}

/** Remove a bot for the human. An unknown id throws. */
export function removeBot(home: string, source: Source, id: string, now: Date = new Date()): void {
  if (source.kind !== "human") refuse(home, source, "remove", id, `only the human may remove a bot, not ${source.kind}`, now);
  const bots = listBots(home);
  if (!bots.some((b) => b.id === id)) refuse(home, source, "remove", id, "unknown bot", now);
  save(home, bots.filter((b) => b.id !== id));
  audit(home, "human", "bot.remove", id, {}, now);
}

/** The last signal time of each channel, from the journal: webhook calls by hook source, chat messages by channel. Pure. */
export function channelSignals(records: readonly JournalRecord[]): Map<string, string> {
  const last = new Map<string, string>();
  const note = (channel: string, ts: string) => {
    if ((last.get(channel) ?? "") < ts) last.set(channel, ts);
  };
  for (const r of records) {
    if (r.type === "webhook.received" && r.source?.startsWith("hook:")) note(r.source, r.ts);
    const ch = r.type === "channel.message" && typeof r.data === "object" && r.data !== null ? (r.data as { channel?: unknown }).channel : undefined;
    if (typeof ch === "string") note(`channel:${ch}`, r.ts);
  }
  return last;
}

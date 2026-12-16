// The limits of a bot on one action (P6-089, design docs/design/P6-060-bot-profile.md, "Security under the policy
// engine"). requestAction passes every action through here, before the policy engine. It only tightens: it refuses,
// or it turns an allow of the engine into a question; nothing is allowed because of it. A bot is a source whose id
// is `bot:<id>`. An id with no profile (never added, or removed) is refused, and so is a bot that says it is the human.
import { listBots } from "./bots.ts";
import type { BotProfile } from "./bot-profile.ts";
import type { Source } from "./control.ts";
import type { PolicyDecision } from "../sensors/policy-engine.mjs";
import { type Classified, higher } from "../sensors/risk.mjs";

const BOT = /^\s*bot:/i;

/** The decision for one action: the engine's own for anyone who is not a bot; for a bot, its limits first. */
export function withBotLimits(home: string, source: Source, action: Classified, engine: () => PolicyDecision): PolicyDecision {
  if (source.id === undefined || !BOT.test(source.id)) return engine();
  const no = (rule: string, why: string): PolicyDecision => ({ decision: "deny", level: action.level, kind: action.kind, rule: `bot:${rule}`, why: `Refused: ${why}.` });
  if (source.kind === "human") return no("human", "a bot cannot act as the human");
  let bot: BotProfile | undefined;
  try {
    bot = listBots(home).find((b) => `bot:${b.id}` === source.id);
  } catch {
    return no("damaged", "the list of bots cannot be read, so the limits of this bot are not known");
  }
  if (bot === undefined) return no("unknown", "no bot with this id is registered; it was never added, or it was removed");
  if (!bot.capabilities.includes(action.kind)) return no("capability", `${action.kind} is not in the list of what this bot may do`);
  if (higher(action.level, bot.ceiling) !== bot.ceiling) return no("ceiling", `this action is ${action.level}, above the highest level of this bot (${bot.ceiling})`);
  const verdict = engine();
  if (bot.autonomy === "ask" && verdict.decision === "allow") return { ...verdict, decision: "ask", rule: "bot:ask", why: "Asks: this bot is set to ask for every action." };
  return verdict;
}

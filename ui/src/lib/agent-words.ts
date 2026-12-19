// An agent company's own words (role, status) and adapter ids, shown in the page language when ZenArch knows them,
// and the claim-only parts of a track record. Pure; an unknown word is shown as it came, never guessed.
import { count } from "./format.ts";
import type { Key, Lang, T } from "./i18n.ts";
import { agentWordsEn } from "./i18n-agentwords.ts";

const has = (key: string): key is Key => Object.hasOwn(agentWordsEn, key);
const by = (prefix: string, raw: string, t: T): string => {
  const key = `${prefix}.${raw.trim().toLowerCase().replace(/\s+/g, "_")}`;
  return has(key) ? t(key) : raw;
};

export const roleWord = (role: string | undefined, t: T): string => (role === undefined ? "" : by("role", role, t));
export const nativeWord = (status: string, t: T): string => by("native", status, t);

/** Product names stay as they are; only ZenArch's own adapter gets words. */
const PRODUCTS: Record<string, string> = { "claude-code": "Claude Code", paperclip: "Paperclip", openclaw: "OpenClaw", telegram: "Telegram" };
export const adapterName = (id: string, t: T): string => PRODUCTS[id] ?? by("adapter", id, t);

/** The new reliability fields (PR #816), when the server sent them: claims stay apart from proof. */
export interface ClaimParts { planSteps?: number; orchestratorDone?: number }
export function claimLines(r: ClaimParts | undefined, t: T, lang: Lang): string[] {
  if (r === undefined) return [];
  const out: string[] = [];
  if ((r.planSteps ?? 0) > 0) out.push(t("record.planSteps", { n: count(r.planSteps!, lang) }));
  if ((r.orchestratorDone ?? 0) > 0) out.push(t("record.orchestratorDone", { n: count(r.orchestratorDone!, lang) }));
  return out;
}

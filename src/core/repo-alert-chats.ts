// The Telegram chat ids kept for the agents repos alerts (P5-075, board decision 18/12/2026; rule 4 covers keys and
// tokens, not a chat id, and chats.ts keeps a hash for everything else). One owner-only file in the ZenArch home,
// `repo-alerts-chat.key` (`.key`, so a backup leaves it out): paired chat id -> the service's chat id. It exists only
// while the alerts switch is on. Never logged, journaled, audited or sent to the browser. Same handling as telegram-bot.key.
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

import { resolveInside } from "./paths.ts";

export const ALERT_CHATS_FILE = "repo-alerts-chat.key";
const ID = /^-?\d{1,20}$/;

/** Paired chat id -> service chat id. Empty when the file is missing or is not what we wrote. */
export function readAlertChats(home: string): Record<string, string> {
  const file = resolveInside(home, ALERT_CHATS_FILE);
  if (!existsSync(file)) return {};
  try {
    const raw: unknown = JSON.parse(readFileSync(file, "utf8"));
    const out: Record<string, string> = {};
    if (typeof raw === "object" && raw !== null && !Array.isArray(raw)) {
      for (const [k, v] of Object.entries(raw)) if (typeof v === "string" && ID.test(v)) out[k] = v;
    }
    return out;
  } catch {
    // silent: a file that is not ours counts as no chat; the next message from the chat writes it again
    return {};
  }
}

/** Keep the service chat id of a paired chat. False when it was already kept. */
export function rememberAlertChat(home: string, pairedId: string, chatId: string): boolean {
  if (!ID.test(chatId)) return false;
  const all = readAlertChats(home);
  if (all[pairedId] === chatId) return false;
  all[pairedId] = chatId;
  write(home, all);
  return true;
}

/** Forget one chat (it was revoked). The file goes away when nothing is left. */
export function forgetAlertChat(home: string, pairedId: string): void {
  const all = readAlertChats(home);
  if (!(pairedId in all)) return;
  delete all[pairedId];
  if (Object.keys(all).length === 0) clearAlertChats(home);
  else write(home, all);
}

/** Forget every chat (the switch is off). */
export function clearAlertChats(home: string): void {
  rmSync(resolveInside(home, ALERT_CHATS_FILE), { force: true });
}

function write(home: string, all: Record<string, string>): void {
  const file = resolveInside(home, ALERT_CHATS_FILE);
  mkdirSync(home, { recursive: true, mode: 0o700 });
  writeFileSync(file, `${JSON.stringify(all)}\n`, { mode: 0o600 });
  chmodSync(file, 0o600);
}

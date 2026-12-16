// The Telegram bot token (task P6-023, board Q3 and the rule 4 amendment of 15/12/2026): the token the user
// enters for the official chat channel. Like the local gateway key: one owner-only file in the ZenArch home
// (`.key`, so a backup leaves it out), never logged, never sent to the browser, never in an audit line. Off by
// default: with no file the plugin does nothing. Only the human sets or removes it.
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

import { AuditLog } from "../../core/audit.ts";
import type { Source } from "../../core/control.ts";
import { resolveInside } from "../../core/paths.ts";

export const TOKEN_FILE = "telegram-bot.key";
const SHAPE = /^\d{3,20}:[A-Za-z0-9_-]{20,128}$/;

/** The saved token, or undefined when none is set or the file is not a token. */
export function readTelegramToken(home: string): string | undefined {
  const file = resolveInside(home, TOKEN_FILE);
  if (!existsSync(file)) return undefined;
  const value = readFileSync(file, "utf8").trim();
  return SHAPE.test(value) ? value : undefined;
}

/** Save (a token in BotFather's form `<digits>:<letters>`) or remove (undefined). Human only; audited without the value. */
export function setTelegramToken(home: string, source: Source, value: string | undefined, now: Date = new Date()): void {
  const audit = new AuditLog(home);
  const who = `${source.kind}${source.id ? `:${source.id}` : ""}`;
  if (source.kind !== "human") {
    audit.append({ actor: who, action: "telegram.token.refused", detail: { reason: "only the human sets the bot token" } }, { at: now });
    throw new Error(`only the human sets the Telegram bot token, not ${source.kind}`);
  }
  const file = resolveInside(home, TOKEN_FILE);
  if (value === undefined) {
    rmSync(file, { force: true });
    audit.append({ actor: who, action: "telegram.token.remove" }, { at: now });
    return;
  }
  const token = value.trim();
  if (!SHAPE.test(token)) throw new Error("the bot token looks like 123456:ABC-DEF… (from BotFather)");
  mkdirSync(home, { recursive: true, mode: 0o700 });
  writeFileSync(file, `${token}\n`, { mode: 0o600 });
  chmodSync(file, 0o600);
  audit.append({ actor: who, action: "telegram.token.set" }, { at: now });
}

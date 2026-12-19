// The policy in plain words (P6-163): a fixed deny rule by its name, a long remembered command as its first line with
// the rest behind "Show all", and temporary work folders told apart from project folders. Pure.
import type { Key, T } from "./i18n.ts";
import { policyEn } from "./i18n-policy.ts";

/** "D2" reads "Changing ZenArch's own records…"; a rule ZenArch has no name for keeps its code. */
export function ruleName(rule: string, t: T): string {
  const key = `policy.rule.${rule}`;
  return Object.hasOwn(policyEn, key) ? t(key as Key) : rule;
}

/** The first line that says something, cut at 80 characters, and how many more lines there are. */
export function commandHead(command: string): { head: string; more: number; cut: boolean } {
  const lines = command.split(/\r?\n/).map((l) => l.trim()).filter((l) => l !== "" && !l.startsWith("#"));
  const first = lines[0] ?? command.trim();
  const head = first.length > 80 ? `${first.slice(0, 79)}…` : first;
  return { head, more: Math.max(0, lines.length - 1), cut: first.length > 80 || lines.length > 1 };
}

/** A folder that a tool makes for a short job: the system temp folder, /tmp, or a scratchpad. */
export function isTempFolder(path: string): boolean {
  return /[\\/]AppData[\\/]Local[\\/]Temp([\\/]|$)/i.test(path) || /^\/(tmp|var\/tmp)(\/|$)/.test(path) || /^\/(private\/)?var\/folders\//.test(path) || /[\\/]scratchpad([\\/]|$)/i.test(path);
}

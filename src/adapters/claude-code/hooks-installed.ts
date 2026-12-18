// Which guard hooks are written in Claude Code's settings file (P6-151). Read only; never writes. The level of a
// session needs both facts: installed here, and seen in that session's own signals (docs/design/P6-150-honest-status.md).
// The settings format is the one of https://code.claude.com/docs/en/hooks (read 15/12/2026).
import { isOurs, readSettings } from "./setup.ts";
import { isPolicyCommand } from "./setup-policy.ts";

export interface InstalledGuards {
  /** The decision hook (`PermissionRequest`), added by `zenarch setup`. */
  permission: boolean;
  /** The policy hook (`PreToolUse`), added by `zenarch setup --policy`. */
  policy: boolean;
}

type Json = Record<string, unknown>;
const isObject = (v: unknown): v is Json => v !== null && typeof v === "object" && !Array.isArray(v);

function commandsOf(settings: Json, event: string): string[] {
  const hooks = settings["hooks"];
  const groups = isObject(hooks) ? hooks[event] : undefined;
  if (!Array.isArray(groups)) return [];
  return groups.flatMap((g) => (isObject(g) && Array.isArray(g["hooks"]) ? g["hooks"] : [])).flatMap((h) => (isObject(h) && typeof h["command"] === "string" ? [h["command"]] : []));
}

/** The guard hooks in the settings file, or undefined when the file cannot be read (nothing is then claimed). */
export function installedGuards(file: string): InstalledGuards | undefined {
  try {
    const settings = readSettings(file);
    return {
      permission: commandsOf(settings, "PermissionRequest").some((c) => isOurs(c) && /decide\.mjs"$/.test(c.trim())),
      policy: commandsOf(settings, "PreToolUse").some((c) => isPolicyCommand(c)),
    };
  } catch {
    // silent: an unreadable settings file means "not known"; the level then rests on what the journal shows
    return undefined;
  }
}

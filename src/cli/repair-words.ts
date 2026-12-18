// Plain words for `zenarch repair` (P6-133): what is wrong and what a repair would do. English only, one line each.
// A code without a word here is printed as it is. The Health page has the same words in English and Arabic.
export const FAULT: Readonly<Record<string, string>> = {
  "disk-low": "Little space is left on the disk.",
  "disk-full": "The disk is almost full, so ZenArch cannot save safely.",
  "audit-tail-damaged": "The last line of the audit log is damaged.",
  "audit-clock-back": "The clock of this PC went back, so the audit log cannot go on.",
  "document-damaged": "A settings file cannot be read.",
  "index-unreadable": "The search index cannot be read.",
  "sensors-missing": "ZenArch's entries are gone from the settings of Claude Code.",
  "sensors-partial": "Some of ZenArch's entries are missing from the settings of Claude Code.",
  "sensors-moved": "The entries in Claude Code point to a place where ZenArch is not any more.",
  "sensors-other-copy": "The entries in Claude Code belong to another copy of ZenArch.",
  "sensors-silent": "Claude Code works, but its sensors send nothing.",
  "settings-unreadable": "The settings file of Claude Code cannot be read.",
  "plugin-stopped": "A plugin stopped and does not stay up.",
  "adapter-silent": "A connected tool answered before and does not now.",
  "model-none": "No model can answer yet: no Claude chat answered a check and no gateway answers.",
  "check-failed": "The check itself failed, so the state is not known.",
  "check-slow": "The check took too long, so the state is not known.",
};

export const DO: Readonly<Record<string, string>> = {
  "adapter-retry": "Ask the tool again now. Nothing changes.",
  "audit-segment": "Start a new part of the audit log after the damaged line. No line is deleted.",
  "audit-clock-segment": "Start a new part of the audit log after the jump of the clock. No line is deleted.",
  "halt-stopped": "Keep everything stopped, and write a clean file that says so.",
  "policy-strict": "Write a clean policy file with godmode off.",
  "autonomy-strict": "Write a clean file with no trust and no rule that allows.",
  "approvals-none": "Write a clean file with no remembered approval.",
  "stops-again": "Make this file again from what ZenArch knows.",
  "audited-again": "Make this file again from what ZenArch knows.",
  "document-uncut": "Put back the last good copy, because a save was cut short.",
  "document-restore": "Put back the last good copy of the file.",
  "index-remove": "Remove the damaged index. It is built again from the records, so nothing is lost.",
  "sensors-put-back": "Put back ZenArch's entries in the settings of Claude Code, as you accepted them, after a copy.",
  "sensors-install": "Write this version's entries in the settings of Claude Code, after a copy.",
  "plugin-start": "Start the plugin once more.",
};

/** Why a repair did not run, by the rule that said no. */
export function refusedWhy(rule: string | null): string {
  if (rule === "halt") return "everything is stopped (emergency stop)";
  if (rule === "settings") return "a policy setting is damaged";
  if (rule === "audit") return "the audit log cannot take the line";
  if (rule === "disk") return "the disk is too full to write a copy first";
  if (rule === "repair-level") return "ZenArch never does this by itself";
  return rule === null ? "refused" : `refused by the rule ${rule}`;
}

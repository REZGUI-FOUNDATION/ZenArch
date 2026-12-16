// The one setting of the repairs (P6-096): may ZenArch repair outside its own folder (level 3) alone while the
// godmode switch is on? `ask` is the default, and what a missing or damaged document means. Only the human changes
// it, each change is audited first, and nothing changes it while everything is stopped.
import { AuditLog } from "../audit.ts";
import { readDoc, type Source, writeDoc } from "../control.ts";
import { readHalt } from "../halt.ts";

export const REPAIR_DOC = "repair";
export type RepairOutside = "ask" | "godmode";

export class RepairSettingRefused extends Error {
  override name = "RepairSettingRefused";
}

export function readRepairOutside(home: string): RepairOutside {
  try {
    const d = readDoc(home, REPAIR_DOC) as { v?: unknown; repairOutside?: unknown } | undefined;
    return d?.v === 1 && d.repairOutside === "godmode" ? "godmode" : "ask";
  } catch {
    return "ask";
  }
}

export function saveRepairOutside(home: string, source: Source, value: unknown, now: Date = new Date()): RepairOutside {
  const audit = new AuditLog(home);
  const actor = `${source.kind}${source.id === undefined ? "" : `:${source.id}`}`;
  const refuse = (why: string): never => {
    audit.append({ actor, action: "repair.setting.refused", detail: { why } }, { at: now });
    throw new RepairSettingRefused(why);
  };
  if (source.kind !== "human") refuse("only the human changes how ZenArch repairs");
  if (readHalt(home).halted) refuse("everything is stopped: resume first");
  if (value !== "ask" && value !== "godmode") throw new Error("repairOutside is ask or godmode");
  readDoc(home, REPAIR_DOC); // a damaged document throws here, before the audit line says it changed
  audit.append({ actor, action: "repair.setting", detail: { before: readRepairOutside(home), after: value } }, { at: now });
  const doc = { v: 1, repairOutside: value };
  writeDoc(home, REPAIR_DOC, doc);
  return value;
}

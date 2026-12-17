// Two read-only tools about the assistant's own place (P6-147): `zenarch_health` (the state of each part, from the
// repair checks the server already runs) and `zenarch_settings` (the assistant's own settings and a few switches).
// Never a key, a token, a path or an address: booleans, names and short words only.
import { readGuardianOn } from "../core/guardian.ts";
import { readHalt } from "../core/halt.ts";
import { readLeadCap } from "../core/limits.ts";
import { publicSettings } from "../core/local-model.ts";
import { readPolicy } from "../core/policy-store.ts";
import { readQuiet } from "../core/quiet-hours.ts";
import type { PartView } from "../core/repair/engine.ts";
import { readRepairOutside } from "../core/repair/setting.ts";
import { readUpdateConfig } from "../core/update.ts";

/** What the server gives the health tool: the parts as the repair engine sees them now. */
export type PartsNow = () => readonly PartView[];

export const healthText = (parts: PartsNow | undefined): string => {
  if (parts === undefined) return JSON.stringify({ state: "unknown", note: "The health checks are not available here. Point to the Health page." });
  const now = parts();
  const state = now.length === 0 ? "unknown" : now.some((p) => p.state === "broken") ? "broken" : now.some((p) => p.state === "weak") ? "weak" : "ok";
  return JSON.stringify({
    state,
    note: state === "unknown" ? "The first check has not ended yet." : "ZenArch signs its own checks. Say what is here and point to the Health page; do not write a report.",
    parts: now.map((p) => ({
      part: p.part, state: p.state, ...(p.symptom === undefined ? {} : { symptom: p.symptom }), since: p.since, repair: p.repair,
      ...(p.waits === undefined ? {} : { waits: { remedy: p.waits.remedy, level: p.waits.level } }),
    })),
  }, null, 2);
};

const safe = <T, F>(read: () => T, fallback: F): T | F => {
  try {
    return read();
  } catch { // silent: one unreadable setting shows as "unknown" and does not stop the others
    return fallback;
  }
};

export function settingsText(home: string): string {
  const s = safe(() => publicSettings(home), undefined);
  const gateway = s?.gateways.find((g) => g.id === s.active);
  return JSON.stringify({
    assistant: s === undefined ? "unknown" : {
      choice: s.choice ?? "not chosen yet",
      localModelOn: s.local.enabled,
      gateway: gateway === undefined ? "none" : { id: gateway.id, name: gateway.name, keySaved: s.local.keySet },
      model: s.local.model === "" ? "automatic" : s.local.model,
      savedGateways: s.gateways.map((g) => ({ id: g.id, name: g.name, keySaved: g.keySet })),
    },
    language: "Kept in the browser (Settings, Language). The server does not know it: answer in the language the person writes in.",
    guardian: safe(() => (readGuardianOn(home) ? "on" : "off"), "unknown"),
    repairOutside: safe(() => readRepairOutside(home), "unknown"),
    godmode: safe(() => (readPolicy(home).godmode ? "on" : "off"), "unknown"),
    stopped: safe(() => readHalt(home).halted, "unknown"),
    updates: safe(() => readUpdateConfig(home).mode, "unknown"),
    quietHours: safe(() => (readQuiet(home).on ? "on" : "off"), "unknown"),
    leadCap: safe(() => readLeadCap(home), "unknown"),
  }, null, 2);
}

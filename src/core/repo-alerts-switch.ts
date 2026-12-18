// The Telegram alerts switch of the agents repos (P5-075). On = the autonomy allow rule (agent `agents-repo`, kind
// `send-message`) exists; Off = it does not. The change goes through the autonomy store: human only, audited.
// Turning it off also forgets the kept chat ids (repo-alert-chats.ts).
import type { Source } from "./control.ts";
import { readAutonomy, saveAutonomy } from "./autonomy-store.ts";
import { listChats } from "./chats.ts";
import { clearAlertChats, readAlertChats } from "./repo-alert-chats.ts";

export const ALERT_AGENT = "agents-repo";
export type AlertsState = "off" | "no-chat" | "waiting" | "ready";
export interface AlertsStatus { on: boolean; state: AlertsState; paired: number; ready: number }

const isRule = (r: { agent?: string | undefined; project?: string | undefined; kind: string }): boolean => r.agent === ALERT_AGENT && r.project === undefined && r.kind === "send-message";

/** True when the board's allow rule exists. A damaged rules file counts as off. */
export function alertsOn(home: string): boolean {
  try {
    return readAutonomy(home).some((r) => isRule(r) && r.decision === "allow");
  } catch {
    // silent: damaged rules mean nothing is allowed
    return false;
  }
}

/** Turn the alerts on or off for the human. Throws for any other source (audited by the store). */
export function setAlerts(home: string, source: Source, on: boolean, now: Date = new Date()): AlertsStatus {
  const rules = readAutonomy(home);
  const rest = rules.filter((r) => !isRule(r) || (!on && r.decision !== "allow"));
  saveAutonomy(home, source, on ? [...rest, { agent: ALERT_AGENT, kind: "send-message", decision: "allow" }] : rest, now);
  if (!on) clearAlertChats(home);
  return alertsStatus(home);
}

/** What the screen says: counts only, never a chat id. */
export function alertsStatus(home: string): AlertsStatus {
  const on = alertsOn(home);
  if (!on) return { on, state: "off", paired: 0, ready: 0 };
  const ids = readAlertChats(home);
  const live = listChats(home).filter((c) => c.channel === "telegram" && c.revoked === undefined);
  const ready = live.filter((c) => c.id in ids).length;
  return { on, state: live.length === 0 ? "no-chat" : ready === 0 ? "waiting" : "ready", paired: live.length, ready };
}

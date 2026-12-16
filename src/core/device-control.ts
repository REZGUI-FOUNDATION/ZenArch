// Device settings and the observe week (task P9-074, design docs/design/P9-060-device-safety.md, rules 1 and 6).
// The control document `devices.json` is { v: 1, actions: [<device kind>] }: the kinds whose actions the human
// turned on. Every kind starts off. Only the human changes it; each change is audited as `device.change`.
// `mayAct` is pure: a device acts only when its kind is on, it was first seen seven days ago or more, and it is
// placed in a room. Even then each action is L3 and asks (device-levels.mjs); this check only refuses earlier.
import { readDoc, writeDoc } from "./control.ts";
import type { Source } from "./control.ts";
import { DEVICE_KINDS } from "./devices.ts";
import type { Device, DeviceKind } from "./devices.ts";
import { MOTION_KINDS, SAFETY_KINDS } from "../sensors/device-levels.mjs";

export const DEVICES_DOC = "devices";
export const OBSERVE_MS = 7 * 24 * 3_600_000;
const DAY_MS = 24 * 3_600_000;
export type AuditFn = (entry: { action: string; target: string; detail: unknown }) => void;

/** Kinds that can never be turned on: their actions are L4 (deny list case D6). */
export const LOCKED_KINDS: readonly string[] = [...SAFETY_KINDS, ...MOTION_KINDS];

/** The kinds turned on; a missing or wrong-shaped document means none. */
export function readDeviceActions(home: string): DeviceKind[] {
  const doc = readDoc(home, DEVICES_DOC);
  const list = typeof doc === "object" && doc !== null ? (doc as Record<string, unknown>)["actions"] : undefined;
  if (!Array.isArray(list)) return [];
  return [...new Set(list.filter((k): k is DeviceKind => (DEVICE_KINDS as readonly unknown[]).includes(k) && !LOCKED_KINDS.includes(k as string)))];
}

/** Turn the actions of one device kind on or off. Only the human may. Returns whether anything changed. */
export function changeDeviceActions(home: string, source: Source, change: { op: unknown; kind: unknown }, audit: AuditFn = () => undefined): boolean {
  if (source.kind !== "human") throw new Error("only the human turns device actions on or off");
  const { op, kind } = change;
  if (op !== "on" && op !== "off") throw new Error("op is on or off");
  if (typeof kind !== "string" || !(DEVICE_KINDS as readonly string[]).includes(kind)) throw new Error("kind is a device kind");
  if (op === "on" && LOCKED_KINDS.includes(kind)) throw new Error(`a ${kind} is never controlled by ZenArch: its own safety system keeps control`);
  const actions = readDeviceActions(home);
  const has = actions.includes(kind as DeviceKind);
  if ((op === "on") === has) return false;
  const next = op === "on" ? [...actions, kind as DeviceKind] : actions.filter((k) => k !== kind);
  const doc = { v: 1, actions: next };
  writeDoc(home, DEVICES_DOC, doc);
  audit({ action: "device.change", target: kind, detail: { op } });
  return true;
}

/** Whether a device may be offered an action now; when not, the reason shown to the human. Pure. */
export function mayAct(device: Pick<Device, "kind" | "firstSeen" | "room" | "state">, actions: readonly string[], now: Date): { ok: true } | { ok: false; reason: string } {
  if (LOCKED_KINDS.includes(device.kind)) return { ok: false, reason: `a ${device.kind} is never controlled by ZenArch` };
  if (!actions.includes(device.kind)) return { ok: false, reason: `actions for ${device.kind} devices are off` };
  if (device.state !== "live") return { ok: false, reason: `the device is ${device.state}` };
  const seen = Date.parse(device.firstSeen);
  const left = Number.isNaN(seen) ? OBSERVE_MS : seen + OBSERVE_MS - now.getTime();
  if (left > 0) return { ok: false, reason: `observing: ${Math.ceil(left / DAY_MS)} days left` };
  if (device.room === undefined || device.room === "") return { ok: false, reason: "place the device in a room first" };
  return { ok: true };
}

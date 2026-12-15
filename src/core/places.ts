// Desired against actual state, and the read-only twin of a place (task P9-065, design
// docs/design/P9-060-device-safety.md, rules 5 and 6). Pure: device rows and commands in, views out; no file, clock
// or network access. A command never acts from here; this only says whether its desired state was reached.
import type { Attribute, Device } from "./devices.ts";

/** Default and longest wait for a desired state. */
export const DEFAULT_WAIT_MS = 30_000;
export const MAX_WAIT_MS = 10 * 60_000;

/** An approved command: the state the human wanted, from when, and until when ZenArch waits for it. */
export interface Command { id: string; device: string; attribute: string; value: Attribute["value"]; at: string; waitMs?: number }
export interface CommandView { id: string; device: string; attribute: string; desired: Attribute["value"]; actual?: Attribute["value"]; state: "reached" | "waiting" | "gap"; deadline: string }

/** Compare each command with the device's last state after it. A passed deadline is a gap: never retried, never sent late. */
export function desiredFold(commands: readonly Command[], devices: readonly Device[], now: Date): CommandView[] {
  const byId = new Map(devices.map((d) => [d.id, d]));
  return commands.map((c) => {
    const wait = Math.min(Math.max(c.waitMs ?? DEFAULT_WAIT_MS, 1_000), MAX_WAIT_MS);
    const start = Date.parse(c.at);
    const deadline = new Date((Number.isNaN(start) ? 0 : start) + wait).toISOString();
    const attr = byId.get(c.device)?.attributes[c.attribute];
    const after = attr !== undefined && Date.parse(attr.at) >= start ? attr : undefined;
    const view = { id: c.id, device: c.device, attribute: c.attribute, desired: c.value, deadline, ...(attr !== undefined ? { actual: attr.value } : {}) };
    if (after !== undefined && after.value === c.value && Date.parse(after.at) <= Date.parse(deadline)) return { ...view, state: "reached" as const };
    return { ...view, state: now.toISOString() > deadline ? ("gap" as const) : ("waiting" as const) };
  });
}

export interface TwinDevice { id: string; name: string; kind: Device["kind"]; state: Device["state"]; attributes: Record<string, Attribute> }
export interface Twin { rooms: { name: string; devices: TwinDevice[] }[]; unplaced: TwinDevice[] }

/** Rooms, their devices and their last states, sorted by name; devices with no room listed apart. Read only. */
export function placeTwin(devices: readonly Device[]): Twin {
  const rooms = new Map<string, TwinDevice[]>();
  const unplaced: TwinDevice[] = [];
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name);
  for (const d of devices) {
    const view: TwinDevice = { id: d.id, name: d.name, kind: d.kind, state: d.state, attributes: d.attributes };
    if (d.room === undefined || d.room === "") unplaced.push(view);
    else rooms.set(d.room, [...(rooms.get(d.room) ?? []), view]);
  }
  return {
    rooms: [...rooms.entries()].map(([name, list]) => ({ name, devices: list.sort(byName) })).sort(byName),
    unplaced: unplaced.sort(byName),
  };
}

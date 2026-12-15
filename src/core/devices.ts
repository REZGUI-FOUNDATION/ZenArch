// Devices and places, observe only (task P9-062, design docs/design/P9-061-device-family.md). A device plugin
// (manifest kind `adapter-device`) reports journal events; this module checks them and folds them into one row
// per device. Pure: records in, rows out; no file, clock or network access. An event never acts: nothing here
// turns a state into a command. Vehicles and machines are read only in phase 9 (P9-070): a `device.seen` that
// gives one a capability is refused.

export const DEVICE_KINDS = ["light", "switch", "plug", "thermostat", "sensor", "meter", "lock", "door", "camera", "network", "alarm", "smoke", "gas", "water-leak", "interlock", "limit", "vehicle", "machine", "other"] as const;
export type DeviceKind = (typeof DEVICE_KINDS)[number];
export interface Capability { name: string; inverse?: string; safety?: true }
export interface Attribute { value: number | boolean | string; unit?: string; at: string }
export interface Device {
  id: string;
  plugin: string;
  name: string;
  kind: DeviceKind;
  room?: string;
  capabilities: Capability[];
  attributes: Record<string, Attribute>;
  /** First and last time a signal of this device was recorded. */
  firstSeen: string;
  lastSignal: string;
  state: "live" | "stale" | "gone";
  reason?: string;
}

export const MAX_DEVICES = 2_000;
export const MAX_ATTRIBUTES = 50;
/** A device with no signal for this long is stale. */
export const STALE_MS = 10 * 60_000;
const ID = /^[a-z0-9][a-z0-9._-]{0,59}\/[A-Za-z0-9][A-Za-z0-9._:-]{0,59}$/;
const NAME = /^[a-z][a-z0-9_.-]{0,39}$/;
const READ_ONLY_KINDS: readonly DeviceKind[] = ["vehicle", "machine"];

type Rec = Record<string, unknown>;
const obj = (v: unknown): Rec | undefined => (typeof v === "object" && v !== null && !Array.isArray(v) ? (v as Rec) : undefined);
const text = (v: unknown, max: number): string | undefined => (typeof v === "string" && v.trim() !== "" && v.length <= max && !/[\u0000-\u001f]/.test(v) ? v.trim() : undefined);

/** A checked `device.seen`, or the reason it is refused. Pure. */
export function checkSeen(data: unknown): Omit<Device, "attributes" | "firstSeen" | "lastSignal" | "state"> | { error: string } {
  const d = obj(data);
  const id = d && typeof d["device"] === "string" && ID.test(d["device"]) ? d["device"] : undefined;
  if (!d || !id) return { error: "device is <plugin>/<id>" };
  const plugin = id.split("/")[0]!;
  if (d["plugin"] !== undefined && d["plugin"] !== plugin) return { error: "the device id does not start with its plugin" };
  const kind = DEVICE_KINDS.find((k) => k === d["kind"]);
  if (!kind) return { error: `kind is one of ${DEVICE_KINDS.join(", ")}` };
  const name = text(d["name"], 120) ?? id;
  const caps = d["capabilities"] ?? [];
  if (!Array.isArray(caps) || caps.length > 20) return { error: "capabilities is a list of at most 20" };
  const capabilities: Capability[] = [];
  for (const c of caps) {
    const o = obj(c);
    const cname = o && typeof o["name"] === "string" && NAME.test(o["name"]) ? o["name"] : undefined;
    if (!o || !cname) return { error: "a capability has a lowercase name" };
    const cap: Capability = { name: cname };
    if (typeof o["inverse"] === "string" && NAME.test(o["inverse"])) cap.inverse = o["inverse"];
    if (o["safety"] === true) cap.safety = true;
    capabilities.push(cap);
  }
  if (READ_ONLY_KINDS.includes(kind) && capabilities.length > 0) return { error: "vehicles and machines are read only in this phase" };
  const out: Omit<Device, "attributes" | "firstSeen" | "lastSignal" | "state"> = { id, plugin, name, kind, capabilities };
  const room = text(d["room"], 80);
  if (room) out.room = room;
  return out;
}

/** A checked `device.state`, or the reason it is refused. Pure. */
export function checkState(data: unknown): { device: string; attribute: string; value: Attribute["value"]; unit?: string; at?: string } | { error: string } {
  const d = obj(data);
  if (!d || typeof d["device"] !== "string" || !ID.test(d["device"])) return { error: "device is <plugin>/<id>" };
  if (typeof d["attribute"] !== "string" || !NAME.test(d["attribute"])) return { error: "attribute is a lowercase name" };
  const v = d["value"];
  const ok = typeof v === "boolean" || (typeof v === "number" && Number.isFinite(v)) || (typeof v === "string" && v.length <= 200);
  if (!ok) return { error: "value is a number, a boolean or a string of at most 200 characters" };
  const out: { device: string; attribute: string; value: Attribute["value"]; unit?: string; at?: string } = { device: d["device"], attribute: d["attribute"], value: v as Attribute["value"] };
  const unit = text(d["unit"], 16);
  if (unit) out.unit = unit;
  if (typeof d["at"] === "string" && Number.isFinite(Date.parse(d["at"]))) out.at = new Date(d["at"]).toISOString();
  return out;
}

/** One row per device from journal records, oldest first; refused and over-limit events are counted. Pure. */
export function foldDevices(records: readonly { ts: string; type: string; data: unknown }[], now: Date): { devices: Device[]; dropped: number } {
  const byId = new Map<string, Device>();
  let dropped = 0;
  for (const r of records) {
    if (r.type === "device.seen") {
      const s = checkSeen(r.data);
      if ("error" in s) { dropped++; continue; }
      const old = byId.get(s.id);
      if (!old && byId.size >= MAX_DEVICES) { dropped++; continue; }
      byId.set(s.id, { ...s, attributes: old?.attributes ?? {}, firstSeen: old?.firstSeen ?? r.ts, lastSignal: r.ts, state: "live" });
    } else if (r.type === "device.state") {
      const s = checkState(r.data);
      const dev = "error" in s ? undefined : byId.get(s.device);
      if ("error" in s || !dev || (!(s.attribute in dev.attributes) && Object.keys(dev.attributes).length >= MAX_ATTRIBUTES)) { dropped++; continue; }
      dev.attributes[s.attribute] = { value: s.value, ...(s.unit ? { unit: s.unit } : {}), at: s.at ?? r.ts };
      dev.lastSignal = r.ts;
      if (dev.state === "gone") { dev.state = "live"; delete dev.reason; }
    } else if (r.type === "device.gone") {
      const d = obj(r.data);
      const dev = d && typeof d["device"] === "string" ? byId.get(d["device"]) : undefined;
      if (!dev) { dropped++; continue; }
      dev.state = "gone";
      dev.reason = text(d!["reason"], 200) ?? "the plugin says the device is gone";
      dev.lastSignal = r.ts;
    }
  }
  for (const dev of byId.values()) {
    if (dev.state === "live" && now.getTime() - Date.parse(dev.lastSignal) > STALE_MS) { dev.state = "stale"; dev.reason = "no signal for 10 minutes"; }
  }
  return { devices: [...byId.values()], dropped };
}

// Phone access settings (task P6-012, design docs/design/P6-001-phone-access.md).
// One control document, <home>/control/phone.json { v: 1, on, address?, port }. Off by default. The second
// listener (P6-003) may bind only an address that is private and assigned to a network interface of this PC
// now; loopback, wildcard, link-local and public addresses are refused (rule 6). Only the human changes it;
// every change and every refusal is audited. The address check is pure: the interface list is passed in.
import { BlockList, isIP } from "node:net";
import { networkInterfaces } from "node:os";

import { AuditLog } from "./audit.ts";
import { readDoc, type Source, writeDoc } from "./control.ts";

export const PHONE_DOC = "phone";
export const DEFAULT_PHONE_PORT = 3701;

export interface PhoneSettings { on: boolean; address?: string; port: number }

export const PHONE_OFF: Readonly<PhoneSettings> = Object.freeze({ on: false, port: DEFAULT_PHONE_PORT });

const PRIVATE = new BlockList();
for (const [net, bits] of [["10.0.0.0", 8], ["172.16.0.0", 12], ["192.168.0.0", 16], ["100.64.0.0", 10]] as const) PRIVATE.addSubnet(net, bits, "ipv4");
PRIVATE.addSubnet("fc00::", 7, "ipv6");

/** True for a private IPv4 or IPv6 address (no zone id). Loopback, link-local and public are false. Pure. */
export function isPrivateAddress(address: string): boolean {
  const family = isIP(address);
  if (family === 0 || address.includes("%")) return false;
  return PRIVATE.check(address, family === 4 ? "ipv4" : "ipv6");
}

/** The addresses assigned to this PC's network interfaces now. */
export function localAddresses(): string[] {
  return Object.values(networkInterfaces()).flatMap((list) => (list ?? []).map((i) => i.address));
}

/** Why the second listener may not bind this address, or undefined when it may. Pure. */
export function addressProblem(address: unknown, interfaces: readonly string[]): string | undefined {
  if (typeof address !== "string" || isIP(address) === 0) return "the address is not an IP address";
  if (!isPrivateAddress(address)) return "only a private-network address is allowed, never a loopback, wildcard or public one";
  if (!interfaces.includes(address)) return "no network interface of this PC has this address now";
  return undefined;
}

const validPort = (port: unknown): port is number => typeof port === "number" && Number.isInteger(port) && port >= 1024 && port <= 65535;

/** The saved settings; a missing or damaged document means off. */
export function readPhoneSettings(home: string): PhoneSettings {
  const doc = readDoc(home, PHONE_DOC);
  if (typeof doc !== "object" || doc === null) return { ...PHONE_OFF };
  const d = doc as Record<string, unknown>;
  const port = validPort(d["port"]) ? d["port"] : DEFAULT_PHONE_PORT;
  const address = typeof d["address"] === "string" && isPrivateAddress(d["address"]) ? d["address"] : undefined;
  return { on: d["v"] === 1 && d["on"] === true && address !== undefined, port, ...(address === undefined ? {} : { address }) };
}

function refuse(home: string, source: Source, reason: string, now: Date): never {
  new AuditLog(home).append({ actor: `${source.kind}${source.id ? `:${source.id}` : ""}`, action: "phone.refused", detail: { action: "settings", reason } }, { at: now });
  throw new Error(reason);
}

/**
 * Change the settings for the human. `address` and `port` keep their saved value when omitted. Turning it on
 * needs an address that `addressProblem` accepts against `interfaces`. Returns the saved settings.
 */
export function setPhoneSettings(home: string, source: Source, input: { on?: unknown; address?: unknown; port?: unknown }, interfaces: readonly string[] = localAddresses(), now: Date = new Date()): PhoneSettings {
  if (source.kind !== "human") refuse(home, source, `only the human changes phone access, not ${source.kind}`, now);
  const saved = readPhoneSettings(home);
  if (input.on !== undefined && typeof input.on !== "boolean") refuse(home, source, "on is true or false", now);
  if (input.port !== undefined && !validPort(input.port)) refuse(home, source, "the port is a whole number from 1024 to 65535", now);
  const address = input.address ?? saved.address;
  const on = input.on ?? saved.on;
  if (input.address !== undefined || on) {
    const problem = addressProblem(address, interfaces);
    if (problem !== undefined) refuse(home, source, problem, now);
  }
  const next: PhoneSettings = { on, port: (input.port as number | undefined) ?? saved.port, ...(typeof address === "string" ? { address } : {}) };
  writeDoc(home, PHONE_DOC, { v: 1, ...next });
  new AuditLog(home).append({ actor: "human", action: "phone.settings", detail: { ...next } }, { at: now });
  return next;
}

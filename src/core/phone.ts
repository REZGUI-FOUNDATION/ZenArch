// Phone access settings (task P6-012, design docs/design/P6-001-phone-access.md).
// One control document, <home>/control/phone.json { v: 1, on, address?, port }. Off by default. The second
// listener (P6-003) may bind only an address that is private and assigned to a network interface of this PC
// now; loopback, wildcard, link-local and public addresses are refused (rule 6). Only the human changes it;
// every change and every refusal is audited. The address check is pure: the interface list is passed in.
// HTTPS (P6-015, design P6-002 option A): optional `cert` and `key`, absolute paths to files the user already
// has; ZenArch keeps the two paths, never the files, and makes no certificate.
import { readFileSync, statSync } from "node:fs";
import { BlockList, isIP } from "node:net";
import path from "node:path";
import { createSecureContext } from "node:tls";
import { networkInterfaces } from "node:os";

import { AuditLog } from "./audit.ts";
import { readDoc, type Source, writeDoc } from "./control.ts";

export const PHONE_DOC = "phone";
export const DEFAULT_PHONE_PORT = 3701;
/** A certificate chain or a key is a small text file. */
const MAX_PEM = 1024 * 1024;

export interface PhoneSettings { on: boolean; address?: string; port: number; cert?: string; key?: string }

export const PHONE_OFF: Readonly<PhoneSettings> = Object.freeze({ on: false, port: DEFAULT_PHONE_PORT });

const PRIVATE = new BlockList();
for (const [net, bits] of [["10.0.0.0", 8], ["172.16.0.0", 12], ["192.168.0.0", 16], ["100.64.0.0", 10]] as const) PRIVATE.addSubnet(net, bits, "ipv4");
PRIVATE.addSubnet("fc00::", 7, "ipv6");

/** Why a change is refused. The sentence is for the audit log and the CLI; the screen shows its own words for the code. */
export const PHONE_REASONS = Object.freeze({
  "phone-not-ip": "the address is not an IP address",
  "phone-not-private": "only a private-network address is allowed, never a loopback, wildcard or public one",
  "phone-not-here": "no network interface of this PC has this address now",
  "phone-port": "the port is a whole number from 1024 to 65535",
  "tls-both": "give both a certificate file and a key file, or neither",
  "tls-path": "the certificate and key are full file paths",
  "tls-missing": "the certificate or key file is not there",
  "tls-unreadable": "the certificate or key file cannot be read",
  "tls-pair": "these two files are not a certificate and its key in PEM form, without a password",
});
/** The code of a refusal sentence, or undefined. Pure. */
export const phoneReason = (sentence: string): string | undefined => Object.entries(PHONE_REASONS).find(([, text]) => text === sentence)?.[0];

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
  if (typeof address !== "string" || isIP(address) === 0) return PHONE_REASONS["phone-not-ip"];
  if (!isPrivateAddress(address)) return PHONE_REASONS["phone-not-private"];
  if (!interfaces.includes(address)) return PHONE_REASONS["phone-not-here"];
  return undefined;
}

const validPort = (port: unknown): port is number => typeof port === "number" && Number.isInteger(port) && port >= 1024 && port <= 65535;

/** The saved settings; a missing or wrong-shaped document means off. */
export function readPhoneSettings(home: string): PhoneSettings {
  const doc = readDoc(home, PHONE_DOC);
  if (typeof doc !== "object" || doc === null) return { ...PHONE_OFF };
  const d = doc as Record<string, unknown>;
  const port = validPort(d["port"]) ? d["port"] : DEFAULT_PHONE_PORT;
  const address = typeof d["address"] === "string" && isPrivateAddress(d["address"]) ? d["address"] : undefined;
  const tls = typeof d["cert"] === "string" && typeof d["key"] === "string" && path.isAbsolute(d["cert"]) && path.isAbsolute(d["key"]) ? { cert: d["cert"], key: d["key"] } : {};
  return { on: d["v"] === 1 && d["on"] === true && address !== undefined, port, ...(address === undefined ? {} : { address }), ...tls };
}

/**
 * Why these certificate and key paths may not be used, or undefined. Both or neither; null clears both. The files are
 * read here to see that they work together; what is in them is never kept, shown or logged.
 */
export function tlsProblem(cert: unknown, key: unknown): string | undefined {
  if (cert === null && key === null) return undefined;
  if (typeof cert !== "string" || typeof key !== "string") return PHONE_REASONS["tls-both"];
  if (!path.isAbsolute(cert) || !path.isAbsolute(key)) return PHONE_REASONS["tls-path"];
  const files: Buffer[] = [];
  for (const file of [cert, key]) {
    try {
      if (!statSync(file).isFile() || statSync(file).size > MAX_PEM) return PHONE_REASONS["tls-pair"];
      files.push(readFileSync(file));
    } catch (e) {
      return (e as NodeJS.ErrnoException).code === "ENOENT" ? PHONE_REASONS["tls-missing"] : PHONE_REASONS["tls-unreadable"];
    }
  }
  try {
    createSecureContext({ cert: files[0]!, key: files[1]! });
  } catch {
    return PHONE_REASONS["tls-pair"]; // the reason of the TLS library is not passed on
  }
  return undefined;
}

function refuse(home: string, source: Source, reason: string, now: Date): never {
  new AuditLog(home).append({ actor: `${source.kind}${source.id ? `:${source.id}` : ""}`, action: "phone.refused", detail: { action: "settings", reason } }, { at: now });
  throw new Error(reason);
}

/**
 * Change the settings for the human. `address`, `port`, `cert` and `key` keep their saved value when omitted. Turning it on
 * needs an address that `addressProblem` accepts against `interfaces`. Returns the saved settings.
 */
export function setPhoneSettings(home: string, source: Source, input: { on?: unknown; address?: unknown; port?: unknown; cert?: unknown; key?: unknown }, interfaces: readonly string[] = localAddresses(), now: Date = new Date()): PhoneSettings {
  if (source.kind !== "human") refuse(home, source, `only the human changes phone access, not ${source.kind}`, now);
  const saved = readPhoneSettings(home);
  if (input.on !== undefined && typeof input.on !== "boolean") refuse(home, source, "on is true or false", now);
  if (input.port !== undefined && !validPort(input.port)) refuse(home, source, PHONE_REASONS["phone-port"], now);
  const address = input.address ?? saved.address;
  const on = input.on ?? saved.on;
  if (input.address !== undefined || on) {
    const problem = addressProblem(address, interfaces);
    if (problem !== undefined) refuse(home, source, problem, now);
  }
  let tls = saved.cert === undefined || saved.key === undefined ? {} : { cert: saved.cert, key: saved.key };
  if (input.cert !== undefined || input.key !== undefined) {
    const problem = tlsProblem(input.cert, input.key);
    if (problem !== undefined) refuse(home, source, problem, now);
    tls = input.cert === null ? {} : { cert: input.cert as string, key: input.key as string };
  }
  const next: PhoneSettings = { on, port: (input.port as number | undefined) ?? saved.port, ...(typeof address === "string" ? { address } : {}), ...tls };
  writeDoc(home, PHONE_DOC, { v: 1, ...next });
  new AuditLog(home).append({ actor: "human", action: "phone.settings", detail: { ...next } }, { at: now });
  return next;
}

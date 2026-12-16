// The human's host list for browser and computer control (task P9-047, design docs/design/P9-040-computer-control.md):
// the control document `computer.json` as { v: 1, payments: [<host>], security: [<host>] }. It starts empty.
// `computer-levels.mjs` raises an action on a payments host to L3 spend and any action on a security host to L4.
// Only the human changes it; each change is audited as `computer.change` with the list and the host.
import { readDoc, writeDoc } from "./control.ts";
import type { Source } from "./control.ts";

export const COMPUTER_DOC = "computer";
export const MAX_HOSTS = 100;
export type HostList = "payments" | "security";
export interface ComputerHosts { payments: string[]; security: string[] }
export type AuditFn = (entry: { action: string; target: string; detail: unknown }) => void;

const HOST = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

/** A host name in lower case, or undefined when it is not one (no scheme, port, path or wildcard). */
export function normHost(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const h = value.trim().toLowerCase().replace(/\.$/, "");
  return HOST.test(h) ? h : undefined;
}

const listOf = (v: unknown): string[] => (Array.isArray(v) ? v.map(normHost).filter((h): h is string => h !== undefined).slice(0, MAX_HOSTS) : []);

/** The host lists; a missing or wrong-shaped document means both are empty. */
export function readHosts(home: string): ComputerHosts {
  const doc = readDoc(home, COMPUTER_DOC);
  const d = typeof doc === "object" && doc !== null ? (doc as Record<string, unknown>) : {};
  return { payments: listOf(d["payments"]), security: listOf(d["security"]) };
}

/** Add or remove one host of one list. Only the human may. Returns whether anything changed. */
export function changeHosts(home: string, source: Source, change: { op: unknown; list: unknown; host: unknown }, audit: AuditFn = () => undefined): boolean {
  if (source.kind !== "human") throw new Error("only the human marks payments and account security hosts");
  const { op, list } = change;
  if (op !== "add" && op !== "remove") throw new Error("op is add or remove");
  if (list !== "payments" && list !== "security") throw new Error("list is payments or security");
  const host = normHost(change.host);
  if (host === undefined) throw new Error("the host is a host name, such as pay.example.com");
  const hosts = readHosts(home);
  const items = hosts[list];
  if (op === "remove") {
    if (!items.includes(host)) return false;
    items.splice(items.indexOf(host), 1);
  } else {
    if (items.includes(host)) return false;
    if (items.length >= MAX_HOSTS) throw new Error(`at most ${MAX_HOSTS} ${list} hosts`);
    items.push(host);
  }
  const doc = { v: 1, payments: hosts.payments, security: hosts.security };
  writeDoc(home, COMPUTER_DOC, doc);
  audit({ action: "computer.change", target: list, detail: { op, host } });
  return true;
}

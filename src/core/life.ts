// Life dashboard sources (task P9-008, design docs/design/P9-001-life-dashboard.md): the calendar folders and
// the mail folders or mbox files the human picked, in the control document `life.json` as
// { v: 1, calendars: [<folder>], mail: [<folder or file>] }. Nothing is read until the human adds a source.
// Only the human changes it; each change is audited as `life.change` with its kind, never the path text.
import { statSync } from "node:fs";
import path from "node:path";
import { readDoc, writeDoc } from "./control.ts";
import type { Source } from "./control.ts";

export const LIFE_DOC = "life";
export const MAX_SOURCES = 10;
const MAX_PATH = 1000;
export type SourceKind = "calendar" | "mail";
export interface LifeSources { calendars: string[]; mail: string[] }
export type AuditFn = (entry: { action: string; target: string; detail: unknown }) => void;

const listOf = (v: unknown): string[] => (Array.isArray(v) ? v.filter((p): p is string => typeof p === "string" && path.isAbsolute(p)).slice(0, MAX_SOURCES) : []);

/** The sources; a missing or wrong-shaped document means none, so nothing is read. */
export function readLife(home: string): LifeSources {
  const doc = readDoc(home, LIFE_DOC);
  const d = typeof doc === "object" && doc !== null ? (doc as Record<string, unknown>) : {};
  return { calendars: listOf(d["calendars"]), mail: listOf(d["mail"]) };
}

/**
 * Add or remove one source. Only the human may. A calendar source is a folder; a mail source is a folder of
 * `.eml` files or one mbox file; both must exist and have an absolute path. Returns whether anything changed.
 */
export function changeLife(home: string, source: Source, change: { op: unknown; kind: unknown; path: unknown }, audit: AuditFn = () => undefined): boolean {
  if (source.kind !== "human") throw new Error("only the human picks what the life dashboard reads");
  const { op, kind, path: p } = change;
  if (op !== "add" && op !== "remove") throw new Error("op is add or remove");
  if (kind !== "calendar" && kind !== "mail") throw new Error("kind is calendar or mail");
  if (typeof p !== "string" || p.length > MAX_PATH || p.includes("\0") || !path.isAbsolute(p)) throw new Error("the source is an absolute path");
  const sources = readLife(home);
  const list = kind === "calendar" ? sources.calendars : sources.mail;
  const at = path.normalize(p);
  if (op === "remove") {
    if (!list.includes(at)) return false;
    list.splice(list.indexOf(at), 1);
  } else {
    if (list.includes(at)) return false;
    if (list.length >= MAX_SOURCES) throw new Error(`at most ${MAX_SOURCES} ${kind} sources`);
    let st;
    try { st = statSync(at); } catch { throw new Error("the source does not exist"); }
    if (kind === "calendar" && !st.isDirectory()) throw new Error("a calendar source is a folder of .ics files");
    if (kind === "mail" && !st.isDirectory() && !st.isFile()) throw new Error("a mail source is a folder of .eml files or one mbox file");
    list.push(at);
  }
  const doc = { v: 1, calendars: sources.calendars, mail: sources.mail };
  writeDoc(home, LIFE_DOC, doc);
  audit({ action: "life.change", target: kind, detail: { op } });
  return true;
}

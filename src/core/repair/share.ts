// Offering a repair to others (P6-107, design docs/design/P6-091-shared-learning.md, "Consent"). Three choices of the
// human: `ask` (the default), `always`, `never`. Nothing leaves without one of the two yeses: a click on this one repair,
// or the standing choice `always`. Everything kept here is in control/share.json; a damaged one offers and sends
// nothing. Only a repair this PC learned by itself is offered: the core's own are on every PC already.
import { createHash } from "node:crypto";
import { z } from "zod";

import { AuditLog } from "../audit.ts";
import { DamagedDocument, readDoc, writeDoc } from "../control.ts";
import type { Source } from "../control.ts";
import { readHalt } from "../halt.ts";
import { lessonOf, moment } from "./lessons.ts";
import type { Remedy } from "./remedies.ts";
import { makeShared, platform } from "./shared.ts";
import type { Platform, SharedRepair } from "./shared.ts";
import { REPOSITORY } from "./shared-load.ts";

export const SHARE_DOC = "share";
export const MODES = ["ask", "always", "never"] as const;
export type ShareMode = (typeof MODES)[number];
/** "Not now" keeps quiet about this repair for a month. */
export const LATER_DAYS = 30;
const KEPT = 100;

/**
 * `opened`: the page was opened in the browser, and only the human knows whether they sent it. `sent`: the issue is
 * there. `found`: an issue with this repair was already there, so none was opened. `unknown`: ZenArch lost sight in the
 * middle, so it never tries again by itself. `failed`: nothing was sent.
 */
export type SentState = "opened" | "sending" | "sent" | "found" | "unknown" | "failed";
export interface Sent { id: string; at: string; how: "browser" | "gh"; state: SentState; link: string | null; text: string; seen: boolean }

const schema = z.strictObject({
  v: z.literal(1),
  mode: z.enum(MODES),
  never: z.array(z.string()),
  later: z.record(z.string(), z.iso.datetime()),
  sent: z.array(z.strictObject({ id: z.string(), at: z.iso.datetime(), how: z.enum(["browser", "gh"]), state: z.enum(["opened", "sending", "sent", "found", "unknown", "failed"]), link: z.string().nullable(), text: z.string(), seen: z.boolean() })),
});
export type ShareDoc = z.infer<typeof schema>;

/** Throws when the document is damaged. */
export function loadShare(home: string): ShareDoc {
  const d = readDoc(home, SHARE_DOC);
  if (d === undefined) return { v: 1, mode: "ask", never: [], later: {}, sent: [] };
  const parsed = schema.safeParse(d);
  if (!parsed.success) throw new DamagedDocument(SHARE_DOC);
  return parsed.data;
}
const save = (home: string, d: ShareDoc): void => writeDoc(home, SHARE_DOC, { ...d, sent: d.sent.slice(-KEPT) } as ShareDoc);

export interface Ready { id: string; path: string; title: string; reason: string; text: string; repair: SharedRepair }

/** The repairs this PC learned that could help others, each with its exact file. `edit` is the human's own title or reason. */
export function readyToShare(home: string, remedies: readonly Remedy[], at: Date, on: Platform = platform()): Ready[] {
  return remedies.filter((r) => r.origin === "local").flatMap((r): Ready[] => {
    const lesson = lessonOf(home, r);
    const made = lesson === undefined ? undefined : makeShared(r, lesson, moment(at), on);
    return made === undefined || !("text" in made) ? [] : [{ id: made.id, path: made.path, title: made.repair.title, reason: made.repair.reason, text: made.text, repair: made.repair }];
  });
}

/** Those the human is asked about: not refused, not put off, not shared already. A sending that failed is asked about again. */
export function offered(d: ShareDoc, ready: readonly Ready[], at: Date): Ready[] {
  if (d.mode === "never") return [];
  const out = new Set(d.sent.filter((s) => s.state !== "failed").map((s) => s.id));
  return ready.filter((r) => !d.never.includes(r.id) && !out.has(r.id) && !(Date.parse(d.later[r.id] ?? "") > at.getTime()));
}

export const shaOf = (text: string): string => createHash("sha256").update(text).digest("hex");

/** Under what GitHub's server takes in one address; a longer file goes by copy and paste. [TO VERIFY] the exact limit. */
export const MAX_URL = 6000;
const FORM = `https://github.com/${REPOSITORY}/issues/new`;
export const issueTitle = (id: string): string => `[Repair] ${id}`;

/** The project's contribution form, already filled in, or the empty form when the file is too long for an address. Pure. */
export function shareUrl(id: string, text: string): { url: string; prefilled: boolean } {
  const q = new URLSearchParams({ template: "shared_repair.yml", title: issueTitle(id) });
  const short = `${FORM}?${q.toString()}`;
  q.set("file", text);
  const full = `${FORM}?${q.toString()}`;
  return full.length <= MAX_URL ? { url: full, prefilled: true } : { url: short, prefilled: false };
}

export class ShareRefused extends Error {
  override name = "ShareRefused";
}
export const actorOf = (s: Source): string => `${s.kind}${s.id === undefined ? "" : `:${s.id}`}`;

function humanOnly(home: string, source: Source, op: string, at: Date): void {
  if (source.kind === "human") return;
  const why = "only the human decides what is shared";
  new AuditLog(home).append({ actor: actorOf(source), action: "repair.share.refused", detail: { op, why } }, { at });
  throw new ShareRefused(why);
}

/** The place "Help develop ZenArch". Audited first. `always` waits until the human resumes after a stop. */
export function setShareMode(home: string, source: Source, mode: ShareMode, at: Date = new Date()): void {
  humanOnly(home, source, "mode", at);
  if (mode === "always" && readHalt(home).halted) throw new ShareRefused("everything is stopped: resume first");
  const d = loadShare(home);
  new AuditLog(home).append({ actor: actorOf(source), action: "repair.share.mode", detail: { before: d.mode, after: mode } }, { at });
  save(home, { ...d, mode });
}

/** Not now, Never for this one, or ask about it again. One audit line with the id. */
export function answerShare(home: string, source: Source, id: string, choice: "later" | "never" | "again", at: Date = new Date()): void {
  humanOnly(home, source, choice, at);
  const d = loadShare(home);
  new AuditLog(home).append({ actor: actorOf(source), action: "repair.share.answer", target: id, detail: { choice } }, { at });
  const { [id]: _old, ...later } = d.later;
  const never = d.never.filter((x) => x !== id);
  if (choice === "later") later[id] = new Date(at.getTime() + LATER_DAYS * 86_400_000).toISOString();
  save(home, { ...d, never: choice === "never" ? [...never, id] : never, later });
}

/** Write one sending, in place of the last one of the same id and way. */
export function keepSent(home: string, s: Sent): void {
  const d = loadShare(home);
  save(home, { ...d, sent: [...d.sent.filter((x) => x.id !== s.id || x.how !== s.how || x.at !== s.at), s] });
}

/** The human saw the notice of a sending. */
export function markSeen(home: string, source: Source, id: string, at: Date = new Date()): void {
  humanOnly(home, source, "seen", at);
  const d = loadShare(home);
  save(home, { ...d, sent: d.sent.map((s) => (s.id === id ? { ...s, seen: true } : s)) });
}

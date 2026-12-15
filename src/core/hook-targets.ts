// Outgoing webhooks (task P6-043, board Q5: A; design docs/design/P6-040-webhooks.md, "Outgoing").
// Destinations are added one by one by the human, in control document hook-targets.json; the URL is
// https, or http on loopback, and it is never shown back or logged (such URLs often hold a secret).
// A send is the action `webhook.send` (send-message, L2: it asks until an autonomy rule allows it) through
// requestAction, then the send gate for `hook:<id>` (ceiling S1), then one POST with a 10-second timeout and
// no redirect followed. The response body is not kept; the audit line has the status and size only.
import { randomUUID } from "node:crypto";
import { z } from "zod";

import { AuditLog } from "./audit.ts";
import { readDoc, type Source, writeDoc } from "./control.ts";
import { type ActionOutcome, HANDLERS, type Handler, requestAction } from "./request-action.ts";
import { auditHeld, gateText } from "./send-gate.ts";
import { destinationFor } from "./sensitivity.ts";

export const HOOK_TARGETS_DOC = "hook-targets";
export const MAX_TARGETS = 20;
export const SEND_TIMEOUT_MS = 10_000;
const LOOPBACK = /^(localhost|127(\.\d{1,3}){3}|\[::1\])$/;

const Item = z.object({ id: z.string().uuid(), name: z.string().trim().min(1).max(60), url: z.string().max(2000), added: z.string(), removed: z.string().optional() }).strict();
const Doc = z.object({ v: z.literal(1), items: z.array(Item).max(200) });
type Item = z.infer<typeof Item>;

/** A destination as the screen sees it: the host only, never the full URL. */
export interface HookTarget { id: string; name: string; host: string; added: string; removed?: string }

const view = (i: Item): HookTarget => ({ id: i.id, name: i.name, host: new URL(i.url).host, added: i.added, ...(i.removed === undefined ? {} : { removed: i.removed }) });

/** Why this URL may not be a destination, or undefined. */
export function targetUrlProblem(url: unknown): string | undefined {
  if (typeof url !== "string" || url.length > 2000 || !URL.canParse(url)) return "a destination is one URL of at most 2000 characters";
  const u = new URL(url);
  if (u.username !== "" || u.password !== "") return "a destination URL carries no user name or password";
  if (u.protocol === "https:" || (u.protocol === "http:" && LOOPBACK.test(u.hostname))) return undefined;
  return "a destination is https, or http on this PC only";
}

function items(home: string): Item[] {
  const raw = readDoc(home, HOOK_TARGETS_DOC);
  if (raw === undefined) return [];
  const parsed = Doc.safeParse(raw);
  if (!parsed.success) throw new Error("the hook targets file is damaged");
  return parsed.data.items;
}

function save(home: string, list: Item[]): void {
  const doc: { v: 1; items: Item[] } = { v: 1, items: list };
  writeDoc(home, HOOK_TARGETS_DOC, doc);
}

function humanOnly(home: string, source: Source, what: string, now: Date): void {
  if (source.kind === "human") return;
  new AuditLog(home).append({ actor: source.kind, action: "hook-target.refused", detail: { action: what, reason: "only the human changes webhook destinations" } }, { at: now });
  throw new Error(`only the human may ${what} a webhook destination, not ${source.kind}`);
}

export function listHookTargets(home: string): HookTarget[] {
  return items(home).map(view);
}

/** Add a destination for the human. */
export function addHookTarget(home: string, source: Source, input: { name: unknown; url: unknown }, now: Date = new Date()): HookTarget {
  humanOnly(home, source, "add", now);
  const name = Item.shape.name.safeParse(input.name);
  const problem = targetUrlProblem(input.url);
  if (!name.success) throw new Error("a destination needs a name of 1 to 60 characters");
  if (problem !== undefined) throw new Error(problem);
  const list = items(home);
  if (list.filter((i) => i.removed === undefined).length >= MAX_TARGETS) throw new Error(`at most ${MAX_TARGETS} destinations`);
  const item: Item = { id: randomUUID(), name: name.data, url: input.url as string, added: now.toISOString() };
  save(home, [...list, item]);
  new AuditLog(home).append({ actor: "human", action: "hook-target.add", target: item.id, detail: { name: item.name, host: new URL(item.url).host } }, { at: now });
  return view(item);
}

/** Remove a destination for the human. Twice is a no-op; an unknown id throws. */
export function removeHookTarget(home: string, source: Source, id: string, now: Date = new Date()): HookTarget {
  humanOnly(home, source, "remove", now);
  const list = items(home);
  const item = list.find((i) => i.id === id);
  if (item === undefined) throw new Error("unknown destination");
  if (item.removed !== undefined) return view(item);
  item.removed = now.toISOString();
  save(home, list);
  new AuditLog(home).append({ actor: "human", action: "hook-target.remove", target: id, detail: { name: item.name } }, { at: now });
  return view(item);
}

/** The core handler of an allowed `webhook.send`: a live destination, the send gate, one POST. */
export function webhookSendHandler(send: typeof fetch = fetch): Handler {
  return async (home, action, now) => {
    const item = items(home).find((i) => i.id === action.target && i.removed === undefined);
    if (item === undefined) throw new Error("unknown or removed destination");
    const destination = destinationFor(`hook:${item.id}`);
    const gated = gateText(String(action.params["text"]), "status", destination);
    if (gated.held !== undefined) auditHeld(home, destination, gated.held, {}, now);
    const body = JSON.stringify({ text: gated.text });
    const res = await send(item.url, { method: "POST", headers: { "content-type": "application/json" }, body, redirect: "manual", signal: AbortSignal.timeout(SEND_TIMEOUT_MS) });
    await res.body?.cancel();
    new AuditLog(home).append({ actor: "zenarch", action: "webhook.sent", target: item.id, detail: { status: res.status, size: Buffer.byteLength(body) } }, { at: now });
    if (res.status < 200 || res.status > 299) throw new Error(`the destination answered ${res.status}`);
    return { status: res.status, held: gated.held !== undefined };
  };
}

/** Send one text to a destination, the one way out. */
export function sendWebhook(home: string, input: { target: string; text: string }, source: Source, now: Date = new Date(), send: typeof fetch = fetch): Promise<ActionOutcome> {
  return requestAction({ kind: "webhook.send", target: input.target, params: { text: input.text }, source }, { home, now, handlers: { ...HANDLERS, "webhook.send": webhookSendHandler(send) } });
}

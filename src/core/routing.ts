// Routing rules (P7-040, P7-044): the control document `routing.json`, { v: 1, rules: [{ id, kind, target }],
// orchestra? }. A rule sends a kind of task (a short label the human gives) to a target: `session:<id>`, a
// register session, or `gateway:<id>`, a saved loopback gateway. The first rule whose kind matches wins; no
// rule means no routing. `orchestra` names the lead session that may use the rules (board Q9). Only the human
// changes the document; each change is audited (`routing.change`, the rule ids, never a prompt). Nothing
// here routes: each routed request is an action through the policy engine (P7-049). A wrong-shaped document reads
// as no rules.
import { AuditLog } from "./audit.ts";
import { readDoc, writeDoc } from "./control.ts";
import type { Source } from "./control.ts";

export const ROUTING_DOC = "routing";
export const MAX_RULES = 100;
export const MAX_KIND = 40;
const ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const SESSION = /^session:[A-Za-z0-9-]{1,100}$/;
const TARGET = /^(session:[A-Za-z0-9-]{1,100}|gateway:[a-z0-9][a-z0-9-]{0,31})$/;
const CONTROL = /[\u0000-\u001f\u007f]/;

export interface RoutingRule { id: string; kind: string; target: string }
export interface Routing { rules: RoutingRule[]; orchestra?: string }
export interface RoutingPatch { rules?: unknown; orchestra?: unknown }

export const isKind = (v: unknown): v is string => typeof v === "string" && v.trim() !== "" && v.length <= MAX_KIND && !CONTROL.test(v);

function checkRule(v: unknown): RoutingRule | undefined {
  if (typeof v !== "object" || v === null || Array.isArray(v)) return undefined;
  const r = v as Record<string, unknown>;
  if (typeof r["id"] !== "string" || !ID.test(r["id"]) || !isKind(r["kind"]) || typeof r["target"] !== "string" || !TARGET.test(r["target"])) return undefined;
  return { id: r["id"], kind: r["kind"].trim(), target: r["target"] };
}

function checkRules(v: unknown): RoutingRule[] | undefined {
  if (!Array.isArray(v) || v.length > MAX_RULES) return undefined;
  const rules = v.map(checkRule);
  if (rules.some((r) => r === undefined)) return undefined;
  return new Set(rules.map((r) => r!.id)).size === rules.length ? (rules as RoutingRule[]) : undefined;
}

/** The routing of a parsed document; rules that do not check, as a whole, read as none. Pure. */
export function parseRouting(doc: unknown): Routing {
  const d = typeof doc === "object" && doc !== null ? (doc as Record<string, unknown>) : {};
  const o = d["orchestra"];
  return { rules: checkRules(d["rules"]) ?? [], ...(typeof o === "string" && SESSION.test(o) ? { orchestra: o } : {}) };
}

export function readRouting(home: string): Routing {
  return parseRouting(readDoc(home, ROUTING_DOC));
}

/** The first rule for this kind, or undefined: no rule means no routing. Pure. */
export function routeFor(rules: readonly RoutingRule[], kind: unknown): RoutingRule | undefined {
  if (!isKind(kind)) return undefined;
  const k = kind.trim();
  return rules.find((r) => r.kind === k);
}

/** Replace the rules and/or the orchestra lead (null removes it); only the human may. Returns the new routing. */
export function setRouting(home: string, source: Source, patch: RoutingPatch, now: Date = new Date()): Routing {
  if (source.kind !== "human") throw new Error("only the human changes the routing rules");
  const next = readRouting(home);
  const fields: string[] = [];
  if (patch.rules !== undefined) {
    const rules = checkRules(patch.rules);
    if (rules === undefined) throw new Error(`at most ${MAX_RULES} rules, each with a unique id, a kind of 1 to ${MAX_KIND} characters and a session: or gateway: target`);
    next.rules = rules;
    fields.push("rules");
  }
  if (patch.orchestra !== undefined) {
    if (patch.orchestra === null) delete next.orchestra;
    else if (typeof patch.orchestra === "string" && SESSION.test(patch.orchestra)) next.orchestra = patch.orchestra;
    else throw new Error("the orchestra lead is a session: id, or null");
    fields.push("orchestra");
  }
  if (fields.length === 0) throw new Error("nothing to change");
  const doc = { v: 1, ...next };
  writeDoc(home, ROUTING_DOC, doc);
  new AuditLog(home).append({ actor: "board", action: "routing.change", target: ROUTING_DOC, detail: { fields, rules: next.rules.map((r) => r.id) } }, { at: now });
  return next;
}

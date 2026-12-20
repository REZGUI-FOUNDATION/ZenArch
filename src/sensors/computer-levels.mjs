// The risk level of one browser or computer action (task P9-041, design docs/design/P9-040-computer-control.md,
// board answer Q18 A of 15/12/2026). Pure and table driven, zero dependencies, in the shape of `classify` in
// risk.mjs. It reads only the tool's input (the action, the URL, the text to type), never the screen (rule 13).
import { redact } from "./secrets.mjs";

/** Verbs of the action vocabulary and their level and kind. */
export const VERBS = Object.freeze({
  read: ["L0", "read"], screenshot: ["L0", "read"], "list-tabs": ["L0", "read"],
  open: ["L1", "fetch-web"], navigate: ["L1", "fetch-web"], scroll: ["L1", "fetch-web"], "switch-tab": ["L1", "fetch-web"],
  click: ["L2", "call-mcp-tool"], type: ["L2", "call-mcp-tool"], choose: ["L2", "call-mcp-tool"], drag: ["L2", "call-mcp-tool"],
  download: ["L2", "call-mcp-tool"], upload: ["L2", "call-mcp-tool"], script: ["L2", "call-mcp-tool"],
  submit: ["L3", "send-message"], send: ["L3", "send-message"],
});

/**
 * Tool name -> function from the tool's input to `{ verb, url?, text? }`. Empty on purpose: a tool joins only
 * after its name and input are checked in its own documentation [TO VERIFY per tool, see the design note].
 */
export const TOOLS = Object.freeze({});

/** The most typed text read; longer text is scanned in its first part only. */
export const MAX_TEXT = 4096;

function hostOf(url) {
  try { return new URL(String(url)).hostname.toLowerCase(); } catch { return ""; }
}

/** True when `host` is one of `list` or below one of them. */
export function onHost(host, list) {
  if (!host || !Array.isArray(list)) return false;
  return list.some((h) => typeof h === "string" && h !== "" && (host === h.toLowerCase() || host.endsWith(`.${h.toLowerCase()}`)));
}

function luhn(digits) {
  let sum = 0;
  for (let i = 0; i < digits.length; i++) {
    let d = Number(digits[digits.length - 1 - i]);
    if (i % 2 === 1) { d *= 2; if (d > 9) d -= 9; }
    sum += d;
  }
  return sum % 10 === 0;
}

/**
 * True when the text holds a 13 to 19 digit number (spaces or dashes allowed) that passes the Luhn check.
 * In a longer run of digit groups each stretch from one group edge to another is checked too, so a card next to
 * other numbers is found (#791). Not every digit window: that would flag most long numbers.
 */
export function hasCardNumber(text) {
  for (const m of String(text).matchAll(/\d(?:[ -]?\d)*/g)) {
    const groups = m[0].split(/[ -]/);
    const digits = groups.join("");
    if (digits.length < 13) continue;
    const edges = [0];
    for (const g of groups) edges.push(edges[edges.length - 1] + g.length);
    for (const a of edges) {
      for (const b of edges) {
        if (b - a >= 13 && b - a <= 19 && luhn(digits.slice(a, b))) return true;
      }
    }
  }
  return false;
}

/**
 * The level of one action `{ verb, url?, text? }`. `hosts` is the human's list `{ payments, security }`.
 * Returns `{ level, kind, why }`; an unknown verb is L2, never lower.
 */
export function classifyAction(action, hosts = {}) {
  const verb = action && typeof action.verb === "string" ? action.verb : "";
  const host = hostOf(action?.url);
  const text = typeof action?.text === "string" ? action.text.slice(0, MAX_TEXT) : "";
  if (text !== "" && Object.keys(redact(text).found).length > 0) return { level: "L4", kind: "change-security-settings", why: "the text to type holds a secret" };
  if (text !== "" && hasCardNumber(text)) return { level: "L4", kind: "change-security-settings", why: "the text to type holds a card number" };
  if (onHost(host, hosts.security)) return { level: "L4", kind: "change-security-settings", why: `${host} is marked as an account security host` };
  // Own keys only: `constructor` or `__proto__` must not reach Object.prototype (#786).
  const known = Object.hasOwn(VERBS, verb);
  const [level, kind] = known ? VERBS[verb] : ["L2", "call-mcp-tool"];
  if (onHost(host, hosts.payments) && level !== "L0" && level !== "L1") return { level: "L3", kind: "spend", why: `${host} is marked as a payments host` };
  if (!known) return { level, kind, why: "an action the table does not know" };
  return { level, kind, why: `${verb}${host ? ` on ${host}` : ""}` };
}

/** The level of one tool call, or undefined when the tool is not in `tools` (the default table). */
export function classifyComputer(tool, input, hosts = {}, tools = TOOLS) {
  const read = typeof tool === "string" && Object.hasOwn(tools, tool) ? tools[tool] : undefined;
  if (typeof read !== "function") return undefined;
  let action;
  // silent: an input that cannot be read is classified as an action the table does not know
  try { action = read(input); } catch { action = undefined; }
  return classifyAction(action ?? {}, hosts);
}

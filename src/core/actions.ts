// Actions (P3-004, P3-039): the envelope `{ kind, target, params, source }` of everything an agent, the CLI or
// the browser asks ZenArch to do, and the closed list of phase 3 kinds. Each kind has a pure parameter check:
// unknown fields, oversize text and malformed ids are refused before the policy engine sees the request. The
// handlers that run an allowed action, and the policy step, come with `requestAction` (P3-040).
import type { Source } from "./control.ts";
import { REPO_NAME } from "./agents-repos.ts";
import { checkFields, STATUSES } from "./tasks.ts";

export const ACTION_KINDS = ["task.create", "task.edit", "task.move", "task.handoff", "task.report", "task.ask", "lock.take", "lock.release", "channel.send", "webhook.send", "task.delegate", "task.review", "claude.connect", "claude.connect-undo", "repair.run", "repair.share", "repo.act", "app.start"] as const;
export type ActionKind = (typeof ACTION_KINDS)[number];

export interface ActionEnvelope {
  kind: ActionKind;
  /** A task id (`t-` and 8 hex digits), an absolute file path for a lock, a channel name, a webhook destination id, or "" for `task.create`. */
  target: string;
  params: Record<string, unknown>;
  source: Source;
}

export const MAX_SUMMARY = 1000;
export const MAX_REPORT = 64 * 1024;
export const MAX_QUESTION = 2000;
export const MAX_EVIDENCE = 50;
export const MAX_EVIDENCE_ITEM = 500;
export const MAX_PATH = 1000;
export const MAX_SESSION = 200;
/** A message to a chat channel (P6-022): the length the design allows a channel message. */
export const MAX_CHANNEL_TEXT = 2000;
export const CHANNEL_NAME = /^[a-z][a-z0-9-]{0,39}$/;
const TASK_ID = /^t-[0-9a-f]{8}$/;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
/** A part of ZenArch as the health checks name it, the id of a remedy and the name of one fixed step (P6-096). */
export const PART = /^[a-z]{1,20}(:[a-z0-9-]{1,60})?$/;
export const REMEDY_ID = /^[a-z][a-z0-9-]{0,39}$/;
const STEP_NAME = /^[a-z]{1,20}\.[a-z-]{1,20}$/;
/** P5-068: the verbs of `repo.act`, the labels the cockpit may set and the largest comment. */
export const REPO_VERBS: readonly string[] = ["comment", "create", "assign", "label"];
export const REPO_LABELS: readonly string[] = ["needs-board", "ready", "proposal", "question", "handoff", "fetch-local"];
export const MAX_REPO_BODY = 4000;
const GH_LOGIN = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})$/;
const CONTROL = /[\u0000-\u001f\u007f]/;
const SOURCES = ["human", "agent", "automation", "device"];
const ENVELOPE_FIELDS = ["kind", "target", "params", "source"];

type Check = { params: Record<string, unknown> } | { error: string };
const isObject = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

function onlyFields(p: Record<string, unknown>, allowed: readonly string[]): string | undefined {
  const extra = Object.keys(p).filter((k) => !allowed.includes(k));
  return extra.length === 0 ? undefined : `unknown field: ${extra.join(", ")}`;
}

function text(v: unknown, max: number, what: string, oneLine = false): string | undefined {
  if (typeof v !== "string" || v.trim() === "" || v.length > max || (oneLine && CONTROL.test(v))) return `${what} is 1 to ${max} characters${oneLine ? " on one line" : ""}`;
  return undefined;
}

function taskFields(p: Record<string, unknown>, creating: boolean): Check {
  const bad = onlyFields(p, creating ? ["title", "goal", "project", "assignee", "status"] : ["title", "goal", "project", "assignee"]);
  if (bad !== undefined) return { error: bad };
  const { status, ...rest } = p;
  if (!creating && Object.keys(rest).length === 0) return { error: "nothing to change" };
  if (status !== undefined && status !== "inbox" && status !== "ready") return { error: "a new task starts in inbox or ready" };
  const f = checkFields(rest, creating);
  if ("error" in f) return f;
  return { params: status === undefined ? { ...f } : { ...f, status } };
}

function evidence(v: unknown): string | undefined {
  if (v === undefined) return undefined;
  if (!Array.isArray(v) || v.length > MAX_EVIDENCE) return `the evidence is a list of at most ${MAX_EVIDENCE} items`;
  return v.some((e) => text(e, MAX_EVIDENCE_ITEM, "x", true) !== undefined) ? `each evidence item is 1 to ${MAX_EVIDENCE_ITEM} characters on one line` : undefined;
}

/** The pure parameter check of each kind; returns the checked params or a plain sentence. */
const PARAMS: Record<ActionKind, (p: Record<string, unknown>) => Check> = {
  "task.create": (p) => taskFields(p, true),
  "task.edit": (p) => taskFields(p, false),
  "task.move": (p) => {
    const bad = onlyFields(p, ["status"]);
    if (bad !== undefined) return { error: bad };
    if (!(STATUSES as readonly unknown[]).includes(p["status"])) return { error: `the status is one of ${STATUSES.join(", ")}` };
    return { params: { status: p["status"] } };
  },
  "task.handoff": (p) => {
    const bad = onlyFields(p, ["to", "session"]);
    if (bad !== undefined) return { error: bad };
    // The default is a new session (board answer Q5).
    if (p["to"] === undefined || p["to"] === "new") return p["session"] === undefined ? { params: { to: "new" } } : { error: "a new session takes no session id" };
    if (p["to"] !== "live") return { error: "the hand-off goes to a new session or a live one" };
    const s = text(p["session"], MAX_SESSION, "the session id", true);
    return s === undefined ? { params: { to: "live", session: p["session"] } } : { error: s };
  },
  "task.report": (p) => {
    const bad = onlyFields(p, ["summary", "report", "evidence"]) ?? text(p["summary"], MAX_SUMMARY, "the summary") ?? evidence(p["evidence"]);
    if (bad !== undefined) return { error: bad };
    if (p["report"] !== undefined && (typeof p["report"] !== "string" || Buffer.byteLength(p["report"]) > MAX_REPORT)) return { error: `the report is Markdown of at most ${MAX_REPORT} bytes` };
    return { params: { ...p } };
  },
  "task.ask": (p) => {
    const bad = onlyFields(p, ["question"]) ?? text(p["question"], MAX_QUESTION, "the question");
    return bad === undefined ? { params: { question: p["question"] } } : { error: bad };
  },
  "task.delegate": (p) => {
    const bad = onlyFields(p, ["title", "goal", "lead"]) ?? text(p["title"], 200, "the title", true) ?? (p["goal"] === undefined ? undefined : text(p["goal"], 16 * 1024, "the goal"));
    if (bad !== undefined) return { error: bad };
    if (typeof p["lead"] !== "string" || !/^session:[A-Za-z0-9-]{1,100}$/.test(p["lead"])) return { error: "the lead is a session of the register" };
    return { params: { ...p } };
  },
  "task.review": (p) => {
    const bad = onlyFields(p, ["verdict", "reasons"]) ?? (p["reasons"] === undefined ? undefined : typeof p["reasons"] === "string" && p["reasons"].length <= 2000 ? undefined : "the reasons are at most 2000 characters");
    if (bad !== undefined) return { error: bad };
    if (p["verdict"] !== "pass" && p["verdict"] !== "fail") return { error: "the verdict is pass or fail" };
    return { params: { verdict: p["verdict"], reasons: p["reasons"] ?? "" } };
  },
  "lock.take": (p) => {
    const bad = onlyFields(p, []);
    return bad === undefined ? { params: {} } : { error: bad };
  },
  "lock.release": (p) => {
    const bad = onlyFields(p, []);
    return bad === undefined ? { params: {} } : { error: bad };
  },
  "channel.send": (p) => {
    const chat = p["chat"];
    const bad = onlyFields(p, ["chat", "text"]) ?? text(p["text"], MAX_CHANNEL_TEXT, "the message");
    if (bad !== undefined) return { error: bad };
    if (!(Number.isSafeInteger(chat) || text(chat, 100, "x", true) === undefined)) return { error: "the chat is the service's chat id" };
    return { params: { chat: String(chat), text: p["text"] } };
  },
  // P1-103: the plan id the human saw; the handler lives in the server and the MCP server never lists this kind.
  "claude.connect-undo": (p) => PARAMS["claude.connect"](p),
  "claude.connect": (p) => {
    const bad = onlyFields(p, ["plan"]);
    if (bad !== undefined) return { error: bad };
    return typeof p["plan"] === "string" && /^[0-9a-f]{64}$/.test(p["plan"]) ? { params: { plan: p["plan"] } } : { error: "the plan is the id of the plan shown" };
  },
  // P6-096: one repair of one part. The level is never a parameter: the core reads it from the steps. The handler
  // lives in the repair engine, so nobody else can run this kind, and the MCP server never lists it.
  "repair.run": (p) => {
    const bad = onlyFields(p, ["remedy", "steps", "symptom", "origin"]);
    if (bad !== undefined) return { error: bad };
    if (typeof p["remedy"] !== "string" || !REMEDY_ID.test(p["remedy"])) return { error: "the remedy is a short id" };
    if (p["symptom"] !== undefined && (typeof p["symptom"] !== "string" || !REMEDY_ID.test(p["symptom"]))) return { error: "the symptom is a short id" };
    if (p["origin"] !== undefined && p["origin"] !== "local" && p["origin"] !== "community") return { error: "the origin is local or community" };
    const steps = p["steps"];
    if (!Array.isArray(steps) || steps.length < 1 || steps.length > 5 || !steps.every((s) => typeof s === "string" && STEP_NAME.test(s))) return { error: "the steps are 1 to 5 step names" };
    return { params: { remedy: p["remedy"], steps: [...steps], ...(p["symptom"] === undefined ? {} : { symptom: p["symptom"] }), ...(p["origin"] === undefined ? {} : { origin: p["origin"] }) } };
  },
  // P6-107: one shared repair goes out to the project's public page. The file itself is not a parameter, only its id
  // and its SHA-256; the handlers live with the sharing code, so nobody else can run this kind.
  "repair.share": (p) => {
    const bad = onlyFields(p, ["id", "sha256"]);
    if (bad !== undefined) return { error: bad };
    if (typeof p["id"] !== "string" || !REMEDY_ID.test(p["id"])) return { error: "the repair is a short id" };
    return typeof p["sha256"] === "string" && /^[0-9a-f]{64}$/.test(p["sha256"]) ? { params: { id: p["id"], sha256: p["sha256"] } } : { error: "the file is named by its SHA-256" };
  },
  // P5-068: one act on a configured shared repo (comment, new ready Issue, assign, label). The handler lives in the
  // server route, so nobody else can run this kind, and the MCP server never lists it.
  "repo.act": (p) => {
    const bad = onlyFields(p, ["verb", "number", "body", "title", "login", "label", "remove"]);
    if (bad !== undefined) return { error: bad };
    const verb = p["verb"];
    if (typeof verb !== "string" || !REPO_VERBS.includes(verb)) return { error: `the verb is one of ${REPO_VERBS.join(", ")}` };
    const need: Record<string, string[]> = { comment: ["number", "body"], create: ["title", "body"], assign: ["number", "login"], label: ["number", "label", "remove"] };
    const given = Object.keys(p).filter((k) => k !== "verb" && p[k] !== undefined);
    const allowed = need[verb]!;
    // `remove` of a label and the body of a new Issue may be left out (a new ready task may have only a title).
    const optional = verb === "create" ? "body" : "remove";
    if (given.some((k) => !allowed.includes(k)) || allowed.some((k) => k !== optional && p[k] === undefined)) return { error: `the verb ${verb} takes ${allowed.join(", ")}` };
    if (p["number"] !== undefined && !(Number.isSafeInteger(p["number"]) && (p["number"] as number) >= 1 && (p["number"] as number) <= 999_999_999)) return { error: "the number is the number of an Issue" };
    const wrong = p["body"] === undefined ? undefined : text(p["body"], MAX_REPO_BODY, "the body");
    const title = p["title"] === undefined ? undefined : text(p["title"], 200, "the title", true);
    if (wrong !== undefined || title !== undefined) return { error: (wrong ?? title)! };
    if (p["login"] !== undefined && (typeof p["login"] !== "string" || !GH_LOGIN.test(p["login"]))) return { error: "the login is a GitHub login" };
    if (p["label"] !== undefined && !REPO_LABELS.includes(p["label"] as string)) return { error: `the label is one of ${REPO_LABELS.join(", ")}` };
    if (p["remove"] !== undefined && typeof p["remove"] !== "boolean") return { error: "remove is true or false" };
    return { params: { ...p } };
  },
  // The human's "Start it" on a gateway that is installed but off: the target is the kind of gateway (gateway-install.ts
  // holds the only program path that may start). No parameters. The handler lives in the server route.
  "app.start": (p) => {
    const bad = onlyFields(p, []);
    return bad === undefined ? { params: {} } : { error: bad };
  },
  "webhook.send": (p) => {
    const bad = onlyFields(p, ["text"]) ?? text(p["text"], MAX_CHANNEL_TEXT, "the message");
    return bad === undefined ? { params: { text: p["text"] } } : { error: bad };
  },
};

function targetError(kind: ActionKind, target: unknown): string | undefined {
  if (kind === "task.create") return target === undefined || target === "" ? undefined : "a new task has no target";
  if (kind.startsWith("task.")) return typeof target === "string" && TASK_ID.test(target) ? undefined : "the target is a task id";
  if (kind === "channel.send") return typeof target === "string" && CHANNEL_NAME.test(target) ? undefined : "the target is a channel name";
  if (kind === "claude.connect" || kind === "claude.connect-undo") return target === "claude-code" ? undefined : "the target is claude-code";
  if (kind === "repair.run") return typeof target === "string" && PART.test(target) ? undefined : "the target is a part of ZenArch";
  if (kind === "repair.share") return target === "REZGUI-FOUNDATION/ZenArch" ? undefined : "the target is the ZenArch repository";
  if (kind === "repo.act") return typeof target === "string" && REPO_NAME.test(target) ? undefined : "the target is a repo as owner/name";
  if (kind === "app.start") return typeof target === "string" && /^[a-z]{1,20}$/.test(target) ? undefined : "the target is a kind of gateway";
  if (kind === "webhook.send") return typeof target === "string" && UUID.test(target) ? undefined : "the target is a webhook destination id";
  const bad = text(target, MAX_PATH, "the file path", true);
  if (bad !== undefined) return bad;
  return /^(\/|[a-z]:[\\/])/i.test(target as string) ? undefined : "the file path is absolute";
}

function sourceError(v: unknown): string | undefined {
  if (!isObject(v) || !SOURCES.includes(v["kind"] as string)) return "the source is human, agent, automation or device";
  if (onlyFields(v, ["kind", "id"]) !== undefined) return "the source has only a kind and an id";
  if (v["id"] !== undefined && text(v["id"], MAX_SESSION, "the source id", true) !== undefined) return "the source id is a short name on one line";
  if (v["kind"] !== "human" && v["id"] === undefined) return "an agent, automation or device source names its id";
  return undefined;
}

export const isActionKind = (v: unknown): v is ActionKind => typeof v === "string" && (ACTION_KINDS as readonly string[]).includes(v);

/** The checked envelope, or a plain sentence saying what is wrong. Pure: no file, clock or id lookup. */
export function checkEnvelope(v: unknown): ActionEnvelope | { error: string } {
  if (!isObject(v)) return { error: "the action is not an object" };
  const bad = onlyFields(v, ENVELOPE_FIELDS);
  if (bad !== undefined) return { error: bad };
  if (!isActionKind(v["kind"])) return { error: `the kind is one of ${ACTION_KINDS.join(", ")}` };
  const kind = v["kind"];
  const problem = sourceError(v["source"]) ?? targetError(kind, v["target"]);
  if (problem !== undefined) return { error: problem };
  const params = v["params"] ?? {};
  if (!isObject(params)) return { error: "the params are an object" };
  const checked = PARAMS[kind](params);
  if ("error" in checked) return checked;
  const s = v["source"] as Record<string, unknown>;
  const source: Source = s["id"] === undefined ? { kind: s["kind"] as Source["kind"] } : { kind: s["kind"] as Source["kind"], id: s["id"] as string };
  return { kind, target: typeof v["target"] === "string" ? v["target"] : "", params: checked.params, source };
}

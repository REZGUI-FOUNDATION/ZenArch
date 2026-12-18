// The connect handshake (P6-128, design docs/design/P6-125-connect-first.md part 3). Steps: reach, key, model, hello, check.
// Each step is sent to `emit` as it happens. Nothing is written until the model has really answered a chat request
// (the hello): a failure before that leaves every file as it was. The key is read here, sent to the gateway only, and
// is in no line, no error and no audit: errors are fixed sentences and `hideKey` runs on each one anyway.
import { randomBytes } from "node:crypto";
import { systemPrompt } from "../core/assistant-skill.ts";
import { appendFromZenarch, appendOutbox, MAX_TEXT, readMessages } from "../core/chat.ts";
import { chatCompletion, codeOf, GatewayError, listModels } from "../core/local-model-client.ts";
import type { ErrorCode } from "../core/local-model-client.ts";
import { markGreeted, normalizeEndpoint, readKey, readSettings, saveGateway, saveSettings, useGateway } from "../core/local-model.ts";
import { candidates, chooseModel, routesOf } from "../core/model-choice.ts";
import type { PartState } from "../core/repair/check.ts";
import type { Area } from "../core/repair/check.ts";
import { gateTurns } from "../core/send-gate.ts";
import { DESTINATIONS } from "../core/sensitivity.ts";
import { assistantFacts } from "./assistant-facts.ts";
import { checkRows, checkText } from "./connect-check.ts";
import { hideKey } from "./gateways-route.ts";
import { DEFAULT_THREAD, LOCAL, threadSession } from "./local-threads.ts";

export type Step = "reach" | "key" | "model" | "hello" | "check";
export type Line = Record<string, unknown>;

/** What the handshake needs from the server; tests give their own. */
export interface HandshakeDeps {
  home: string;
  /** Run the checks of these areas and return the state of their parts. */
  parts(areas: readonly Area[]): Promise<PartState[]>;
  /** The ZenArch sensors are in Claude Code's settings. */
  claudeConnected(): boolean;
  /** A model was connected: check the `model` part now, not at the next round (so "No model can answer yet" goes away at once). */
  onModel?: () => void;
  /** First-byte limit of the hello; 45 s unless a test says otherwise. */
  helloFirstMs?: number;
}

export interface Target {
  endpoint: string;
  name: string;
  /** Set when a saved gateway is at this endpoint (then no second one is saved). */
  savedId?: string;
  /** The key of the request: the one the person typed, else the saved key of the same endpoint. Never discovered. */
  key?: string | undefined;
  /** Only a key the person typed now: it is saved after the hello. */
  newKey?: string | undefined;
}

export interface ConnectInput {
  target: Target;
  lang: "en" | "ar";
  model?: string | undefined;
  again: boolean;
}

export type Outcome = { ok: true; gatewayId: string; steps: Step[] } | { ok: false; code: string; steps: Step[]; gatewayId: string };

/** Models that failed in a way another model may not: try the next one. Key and quota errors stop at once. */
const RETRY: ReadonlySet<ErrorCode> = new Set(["no-model", "gateway-error", "empty", "slow"]);
const MAX_TRIES = 3;
const HELLO_FIRST_MS = 45_000;

const LANGUAGES = { en: "English", ar: "Arabic" } as const;
/** The fixed instruction of the hello. The skill prompt is the system message; no tools are sent. */
export const helloInstruction = (lang: "en" | "ar"): string =>
  `Greet the person in ${LANGUAGES[lang]}, in at most three short sentences. Say who you are, where you run, and one thing they can try. Nothing else.`;

/** The target from a body: a saved gateway, or an endpoint (a known place or typed by hand). Throws a plain sentence. */
export function resolveTarget(home: string, b: { gatewayId?: string | undefined; endpoint?: string | undefined; name?: string | undefined; key?: string | undefined }): Target {
  const saved = readSettings(home).gateways;
  if (b.gatewayId !== undefined) {
    const g = saved.find((x) => x.id === b.gatewayId);
    if (g === undefined) throw new Error("no saved gateway has this id");
    return { endpoint: g.endpoint, name: b.name?.trim() || g.name, savedId: g.id, key: b.key ?? readKey(home, g.id), newKey: b.key };
  }
  if (b.endpoint === undefined) throw new Error("say which gateway: gatewayId, kind and port, or endpoint");
  const endpoint = normalizeEndpoint(b.endpoint);
  const g = saved.find((x) => x.endpoint === endpoint);
  // A saved key goes only to the saved endpoint it belongs to; any other address gets the key typed now or none.
  return { endpoint, name: b.name?.trim() || g?.name || new URL(endpoint).host, ...(g === undefined ? {} : { savedId: g.id }), key: b.key ?? (g === undefined ? undefined : readKey(home, g.id)), newKey: b.key };
}

export async function handshake(d: HandshakeDeps, input: ConnectInput, emit: (l: Line) => void, signal: AbortSignal): Promise<Outcome> {
  const { home } = d;
  const { endpoint, key } = input.target;
  const steps: Step[] = [];
  const say = (l: Line & { step: Step }): void => {
    if (l["state"] === "now") steps.push(l.step);
    emit(l);
  };
  const gatewayId = input.target.savedId ?? "(new)";
  const stopped = (): Outcome => ({ ok: false, code: "stopped", steps, gatewayId });
  const failed = (step: Step, e: unknown): Outcome => {
    const code = codeOf(e);
    if (code === "stopped" || signal.aborted) return stopped();
    emit({ step, state: "failed", code, error: hideKey(e, key) });
    return { ok: false, code, steps, gatewayId };
  };
  const failWith = (step: Step, code: string, error: string): Outcome => {
    emit({ step, state: "failed", code, error });
    return { ok: false, code, steps, gatewayId };
  };

  // 1 reach and 2 key: one GET /models answers both. A 401 or 403 means the gateway is there and wants a key.
  say({ step: "reach", state: "now" });
  let models: string[];
  let keyNow = false;
  try {
    models = await listModels(endpoint, key, 10_000, signal);
  } catch (e) {
    const status = e instanceof GatewayError ? e.status : undefined;
    if (status !== 401 && status !== 403) return failed("reach", e);
    emit({ step: "reach", state: "done" });
    say({ step: "key", state: "now" });
    return key === undefined ? failWith("key", "needs-key", "the gateway asks for a key") : failWith("key", "key-refused", "the gateway refused the key");
  }
  emit({ step: "reach", state: "done", models: models.length });
  say({ step: "key", state: "now" });
  keyNow = key !== undefined;
  emit({ step: "key", state: "done", used: keyNow });

  // 3 model
  say({ step: "model", state: "now" });
  const settings = readSettings(home);
  const last = input.target.savedId !== undefined && input.target.savedId === settings.active && settings.local.model !== "" ? settings.local.model : undefined;
  const wanted = input.model?.trim() ?? "";
  const tries = wanted !== "" ? (models.includes(wanted) ? [wanted] : []) : candidates(models, last).slice(0, MAX_TRIES);
  if (tries.length === 0) return failWith("model", "no-model", wanted !== "" ? "the gateway does not list this model" : "the gateway lists no model to use");
  emit({ step: "model", state: "done", model: tries[0], automatic: wanted === "" && routesOf(models).some((r) => r.id === tries[0]) });

  // 4 hello: a real chat request, no tools. Another model is tried when one fails in a way another may not.
  const facts = assistantFacts(home, tries[0] ?? "");
  const system = systemPrompt({ text: "", ...(facts === undefined ? {} : { facts: { ...facts, gateway: input.target.name } }) });
  let greeting = "";
  let answered: string | undefined;
  let lastError: unknown;
  for (const [i, model] of tries.entries()) {
    say({ step: "hello", state: "now", model, attempt: i + 1 });
    const gated = gateTurns([{ role: "system", content: system }, { role: "user", content: helloInstruction(input.lang) }], DESTINATIONS["local-model"]!);
    try {
      greeting = (await chatCompletion({ endpoint, key, model, messages: gated.turns, onDelta: () => undefined, signal, firstMs: d.helloFirstMs ?? HELLO_FIRST_MS })).trim();
      answered = model;
      break;
    } catch (e) {
      lastError = e;
      if (signal.aborted || !RETRY.has(codeOf(e))) return failed("hello", e);
    }
  }
  if (answered === undefined) return failed("hello", lastError);
  emit({ step: "hello", state: "done", model: answered, text: greeting.slice(0, MAX_TEXT) });

  // Saved only now, with no await between the answer and the writes. A closed page saves nothing.
  if (signal.aborted) return stopped();
  const before = settings.gateways.find((g) => g.endpoint === endpoint);
  // "" is the automatic model: the person did not choose one and the gateway's own route answered first.
  const automatic = wanted === "" && answered === chooseModel(models) && routesOf(models).some((r) => r.id === answered && r.group === "auto");
  let id: string;
  try {
    id = saveGateway(home, { ...(before === undefined ? {} : { id: before.id }), name: input.target.name, endpoint, ...(input.target.newKey === undefined ? {} : { key: input.target.newKey }) });
    useGateway(home, id, automatic ? "" : answered);
    saveSettings(home, { choice: "local", enabled: true });
  } catch (e) {
    return failWith("check", "save-failed", hideKey(e, key));
  }

  // 5 check: made by code from the real checks, signed ZenArch. Stored once per gateway, again on `again`.
  say({ step: "check", state: "now" });
  const parts = await d.parts(["disk", "audit", "control", "index", "sensors"]).catch(() => [] as PartState[]);
  const rows = checkRows({ gateway: { name: input.target.name }, model: { id: answered, fellBack: answered !== tries[0], automatic }, parts, claudeConnected: d.claudeConnected() });
  emit({ step: "check", state: "done", rows });
  const first = before?.greeted !== true || input.again;
  let thread: string = DEFAULT_THREAD;
  if (first) {
    try {
      if (readMessages(home, LOCAL, 1).length > 0) thread = randomBytes(6).toString("hex");
      const session = threadSession(thread);
      appendOutbox(home, session, undefined, greeting.slice(0, MAX_TEXT));
      appendFromZenarch(home, session, checkText(rows), { kind: "check", rows });
      markGreeted(home, id);
    } catch (e) {
      return failWith("check", "store-failed", hideKey(e, key));
    }
  }
  emit({ done: true, thread, gatewayId: id, model: answered, automatic, greeted: first });
  return { ok: true, gatewayId: id, steps };
}

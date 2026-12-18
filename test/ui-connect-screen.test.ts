import assert from "node:assert/strict";
import { test } from "node:test";
import { allWell, checkOf, claudeOn, moreText, shownRows, starters } from "../ui/src/lib/check-card.ts";
import type { ChatMessage } from "../ui/src/lib/chat.ts";
import { pillOf } from "../ui/src/lib/connect-pill.ts";
import { chooseTile, claudeOf, cockpitOpen, currentOf, currentTile, leadOf, localTiles, markDots, parseDetect } from "../ui/src/lib/connect-screen.ts";
import type { Found } from "../ui/src/lib/connect-screen.ts";
import { reduceRun, start, wantsKey } from "../ui/src/lib/connect-steps.ts";
import type { Run } from "../ui/src/lib/connect-steps.ts";
import { CODES, codeOfText, wordsOf } from "../ui/src/lib/error-words.ts";
import { translate } from "../ui/src/lib/i18n.ts";
import type { Key } from "../ui/src/lib/i18n.ts";

const row = (kind: string, port: number, state: Found["state"], extra: Partial<Found> = {}): Found => ({ kind, port, endpoint: `http://127.0.0.1:${port}/v1`, name: kind, state, confirmed: false, ...extra });
const en = (key: Key, vars?: Record<string, string | number>): string => translate("en", key, vars);
const ar = (key: Key, vars?: Record<string, string | number>): string => translate("ar", key, vars);

test("the detect answer keeps the good rows and drops the others", () => {
  const rows = parseDetect({ gateways: [row("ollama", 11434, "ready"), { kind: "x" }, { ...row("a", 1, "ready"), state: "weird" }, row("omniroute", 20128, "needs-key", { code: "x" })] });
  assert.deepEqual(rows?.map((r) => r.kind), ["ollama", "omniroute"]);
  assert.equal(parseDetect({}), undefined);
});

test("FreeLLMAPI has two ports and one tile: the best state wins", () => {
  const tiles = localTiles([row("freellmapi", 31415, "absent"), row("freellmapi", 3001, "ready"), row("omniroute", 20128, "absent"), row("ollama", 11434, "absent")]);
  assert.deepEqual(tiles.map((t) => t.id), ["omniroute", "freellmapi", "ollama"]);
  const f = tiles.find((t) => t.id === "freellmapi");
  assert.equal(f?.dot, "ready");
  assert.deepEqual(f?.aim, { kind: "freellmapi", port: 3001 });
});

test("LM Studio and other saved gateways appear only when found or saved", () => {
  assert.equal(localTiles([row("lmstudio", 1234, "absent")]).some((t) => t.id === "lmstudio"), false);
  assert.equal(localTiles([row("lmstudio", 1234, "ready")]).some((t) => t.id === "lmstudio"), true);
  const saved = localTiles([row("other", 5000, "absent", { gatewayId: "g1", name: "Mine" })]);
  const mine = saved.find((t) => t.name === "Mine");
  assert.deepEqual(mine?.aim, { gatewayId: "g1" });
  assert.equal(mine?.saved, true);
  assert.equal(localTiles(undefined).length, 3, "before the first answer the three main tiles are there");
});

test("the dots take the state of the three gateways, in order", () => {
  const tiles = localTiles([row("omniroute", 20128, "ready"), row("freellmapi", 31415, "needs-key"), row("ollama", 11434, "error", { code: "no-model" })]);
  assert.deepEqual(markDots(tiles), ["ready", "key", "bad"]);
  assert.equal(tiles.find((t) => t.id === "ollama")?.code, "no-model");
});

test("the choice order: saved and answering, ready, Claude connected, needs a key, error, else Ollama", () => {
  const pick = (rows: Found[], c: Parameters<typeof chooseTile>[1] = "none"): string => chooseTile(localTiles(rows), c);
  assert.equal(pick([row("omniroute", 20128, "ready"), row("freellmapi", 3001, "ready", { gatewayId: "g" })]), "freellmapi");
  assert.equal(pick([row("omniroute", 20128, "ready"), row("ollama", 11434, "ready")]), "omniroute");
  assert.equal(pick([row("freellmapi", 3001, "needs-key")], "connected"), "claude");
  assert.equal(pick([row("ollama", 11434, "ready")], "connected"), "ollama");
  assert.equal(pick([row("freellmapi", 3001, "error"), row("omniroute", 20128, "needs-key")]), "omniroute");
  assert.equal(pick([row("freellmapi", 3001, "error")]), "freellmapi");
  assert.equal(pick([]), "ollama");
  assert.equal(pick([], "plan"), "ollama", "a Claude Code that could be connected is not found, so nothing is chosen for the person");
});

test("the lead line says what was found", () => {
  const tiles = localTiles([row("omniroute", 20128, "ready")]);
  assert.equal(leadOf(tiles, "omniroute", true).key, "cs.lead.seek");
  assert.deepEqual(leadOf(tiles, "omniroute", false), { key: "cs.lead.ready", name: "OmniRoute" });
  assert.deepEqual(leadOf(localTiles([]), "ollama", false), { key: "cs.lead.none", name: "Ollama" });
  assert.equal(leadOf(tiles, "claude", false).key, "cs.lead.claude");
  assert.equal(claudeOf({ state: "plan" }), "plan");
  assert.equal(claudeOf(undefined), "none");
});

const lines = (...l: Record<string, unknown>[]): Run => l.reduce(reduceRun, start(false));

test("the steps move only when the server says so", () => {
  let r = start(false);
  assert.deepEqual(Object.values(r.steps), ["wait", "wait", "wait", "wait"]);
  r = reduceRun(r, { step: "reach", state: "now" });
  assert.equal(r.steps.reach, "now");
  r = reduceRun(r, { step: "reach", state: "done", models: 3 });
  r = reduceRun(r, { step: "key", state: "now" });
  assert.equal(r.steps.reach, "now", "reach and key are one row");
  r = reduceRun(r, { step: "key", state: "done", used: false });
  assert.equal(r.steps.reach, "done");
  r = reduceRun(r, { step: "model", state: "now" });
  r = reduceRun(r, { step: "model", state: "done", model: "auto", automatic: true });
  assert.equal(r.model, "auto");
  assert.equal(r.automatic, true);
  r = reduceRun(r, { step: "hello", state: "now", model: "auto", attempt: 1 });
  r = reduceRun(r, { step: "hello", state: "done", model: "auto", text: "hi" });
  r = reduceRun(r, { step: "check", state: "now" });
  assert.deepEqual(Object.values(r.steps), ["done", "done", "done", "now"]);
  r = reduceRun(r, { step: "check", state: "done", rows: [] });
  r = reduceRun(r, { done: true, thread: "t1", gatewayId: "g1", model: "auto", automatic: true });
  assert.deepEqual(r.arrived, { thread: "t1", gatewayId: "g1", model: "auto", automatic: true });
  assert.deepEqual(Object.values(r.steps), ["done", "done", "done", "done"]);
  assert.equal(reduceRun(r, { nonsense: 1 }), r);
});

test("a failure marks its row, and the key step counts as reached", () => {
  const k = lines({ step: "reach", state: "now" }, { step: "reach", state: "done" }, { step: "key", state: "now" }, { step: "key", state: "failed", code: "needs-key", error: "x" });
  assert.equal(k.steps.reach, "done");
  assert.deepEqual(k.fail, { step: "key", code: "needs-key" });
  assert.equal(wantsKey(k), true);
  const h = lines({ step: "hello", state: "failed", code: "key-refused", error: "x" });
  assert.equal(h.steps.hello, "failed");
  assert.equal(wantsKey(h), true, "a gateway that lists models freely but wants a key to chat");
  assert.equal(wantsKey(lines({ step: "reach", state: "failed", code: "unreachable", error: "x" })), false);
  assert.equal(wantsKey(start(false)), false);
});

test("every error code has a plain sentence and one button, in both languages", () => {
  for (const code of CODES) {
    const w = wordsOf(code);
    assert.ok(en(w.sentence).length > 3 && ar(w.sentence).length > 3, code);
    if (w.fix !== "none") assert.ok(w.button !== undefined && en(w.button) !== w.button, code);
  }
  assert.equal(wordsOf("needs-key").fix, "key");
  assert.equal(wordsOf("key-refused").fix, "key");
  assert.equal(wordsOf("unreachable").fix, "search");
  assert.equal(wordsOf("no-model").fix, "choose");
  assert.equal(wordsOf("quota").fix, "choose");
  assert.equal(wordsOf("slow").fix, "retry");
  assert.equal(wordsOf("cut-off").fix, "retry");
  assert.equal(wordsOf("stopped").button, undefined);
  assert.equal(wordsOf("never-seen-before").fix, "retry");
  assert.equal(wordsOf(undefined).fix, "retry");
});

test("an old server's error text still gets a code", () => {
  assert.equal(codeOfText("HTTP 401"), "key-refused");
  assert.equal(codeOfText("HTTP 404"), "no-model");
  assert.equal(codeOfText("HTTP 429"), "quota");
  assert.equal(codeOfText("HTTP 500"), "gateway-error");
  assert.equal(codeOfText("could not reach the gateway"), "unreachable");
  assert.equal(codeOfText("the gateway took too long"), "slow");
  assert.equal(codeOfText("the gateway reply was cut off"), "cut-off");
  assert.equal(codeOfText("offline"), "offline");
});

const msg = (extra: Partial<ChatMessage> & Record<string, unknown>): ChatMessage => ({ id: "m", dir: "out", text: "t", at: "2026-12-17T00:00:00.000Z", ...extra });
const ROWS = [{ id: "gateway", state: "ok", more: "OmniRoute" }, { id: "model", state: "ok", more: "automatic (auto)" }, { id: "server", state: "ok" }, { id: "sensors", state: "weak", more: "not checked" }, { id: "disk", state: "ok", more: "812 MB free" }, { id: "claude-code", state: "off", more: "optional" }];

test("only a message ZenArch wrote with check rows is a check", () => {
  assert.equal(checkOf(msg({ data: { kind: "check", rows: ROWS } })), undefined, "a model cannot sign it");
  assert.equal(checkOf(msg({ from: "zenarch", data: { kind: "other" } })), undefined);
  assert.equal(checkOf(msg({ from: "zenarch", data: { kind: "check", rows: ROWS } }))?.length, 6);
  assert.equal(checkOf(msg({ from: "zenarch", data: { kind: "check", rows: [{ id: 1 }, { id: "x", state: "bad" }] } }))?.length, 0);
});

test("the check is in the words of the screen, and the sensors are optional while Claude Code is off", () => {
  const rows = checkOf(msg({ from: "zenarch", data: { kind: "check", rows: ROWS } }))!;
  const shown = shownRows(rows, en);
  assert.equal(shown.find((r) => r.id === "model")?.text, "automatic (auto)");
  assert.equal(shown.find((r) => r.id === "disk")?.text, "812 MB free");
  const sensors = shown.find((r) => r.id === "sensors");
  assert.equal(sensors?.dot, "off");
  assert.equal(sensors?.text, "not connected, optional");
  assert.equal(allWell(rows, en), true);
  assert.match(shownRows(rows, ar).find((r) => r.id === "model")?.text ?? "", /تلقائي/);
  const on = rows.map((r) => (r.id === "claude-code" ? { id: "claude-code", state: "ok" as const } : r));
  assert.equal(shownRows(on, en).find((r) => r.id === "sensors")?.dot, "weak", "with Claude Code on, a weak sensor is a real fault");
  assert.equal(allWell(on, en), false);
  assert.equal(claudeOn(on), true);
  assert.equal(claudeOn(rows), false);
  assert.equal(moreText("something else", en), "something else");
});

test("the starter questions show only while the person has said nothing", () => {
  assert.deepEqual(starters([{ dir: "out" }, { dir: "out" }], false), ["cs.starter.what", "cs.starter.claude", "cs.starter.task"]);
  assert.deepEqual(starters([{ dir: "out" }], true), ["cs.starter.what", "cs.starter.needs", "cs.starter.task"]);
  assert.deepEqual(starters([{ dir: "out" }, { dir: "in" }], false), []);
});

test("the pill says who answers or asks to connect", () => {
  assert.deepEqual(pillOf({ assistant: "local", enabled: true, name: "OmniRoute" }), { key: "cs.pill.on", name: "OmniRoute", dot: "ready" });
  assert.equal(pillOf({ assistant: "local", enabled: false, name: "OmniRoute" }).key, "cs.pill.none");
  assert.equal(pillOf({ assistant: undefined, enabled: true, name: "x" }).key, "cs.pill.none");
  assert.equal(pillOf({ assistant: "claude-channels", enabled: false, name: "" }).name, "Claude");
  assert.equal(en("cs.pill.on", { name: "OmniRoute" }), "OmniRoute, connected");
});

test("look around first: the tabs are drawn with no assistant chosen (they were empty), and a fresh first run still shows the connect screen", () => {
  const base = { chosen: false, skipped: false, phone: false, paired: false };
  assert.equal(cockpitOpen(base), false);
  assert.equal(cockpitOpen({ ...base, skipped: true }), true);
  assert.equal(cockpitOpen({ ...base, chosen: true }), true);
  assert.equal(cockpitOpen({ ...base, phone: true }), true);
  assert.equal(cockpitOpen({ ...base, paired: true }), true);
});

test("an app that is installed but off: its tile says so, offers Start it, and is chosen before Ollama", async () => {
  const { parseInstalls } = await import("../ui/src/lib/connect-screen.ts");
  const installs = parseInstalls({ installs: [{ kind: "omniroute", app: true }, { kind: "freellmapi", app: false, folder: "%APPDATA%\\FreeLLMAPI", keyFile: true }, { kind: 5 }, { kind: "x", app: "yes" }] });
  assert.deepEqual(installs, { omniroute: { app: true, keyFile: false }, freellmapi: { app: false, keyFile: true, folder: "%APPDATA%\\FreeLLMAPI" } });
  assert.deepEqual(parseInstalls({}), {});
  const rows = [row("omniroute", 20128, "absent"), row("freellmapi", 31415, "absent"), row("ollama", 11434, "absent")];
  const tiles = localTiles(rows, installs);
  assert.equal(tiles.find((t) => t.id === "omniroute")?.install?.app, true);
  assert.equal(tiles.find((t) => t.id === "ollama")?.install, undefined);
  assert.equal(tiles.find((t) => t.id === "omniroute")?.dot, "off", "installed but off is still off: the dot does not lie");
  assert.equal(chooseTile(tiles, "none"), "omniroute");
  assert.equal(chooseTile(localTiles(rows), "none"), "ollama");
  assert.deepEqual(leadOf(tiles, "omniroute", false), { key: "cs.lead.off", name: "OmniRoute" });
  // Before the first answer the three main tiles carry their installs too.
  assert.equal(localTiles(undefined, installs)[0]?.install?.app, true);
  assert.ok(en("cs.dot.installed").includes("installed") && ar("cs.dot.installed") !== en("cs.dot.installed"));
});

test("the key page of OmniRoute is its API Manager; FreeLLMAPI and Ollama keep their front page", () => {
  const tiles = localTiles([row("omniroute", 20128, "needs-key"), row("freellmapi", 31415, "needs-key")]);
  assert.equal(tiles.find((t) => t.id === "omniroute")?.page, "http://127.0.0.1:20128/dashboard/api-manager");
  assert.equal(tiles.find((t) => t.id === "freellmapi")?.page, "http://127.0.0.1:31415/");
  assert.equal(tiles.find((t) => t.id === "ollama")?.page, "http://127.0.0.1:11434/");
});

test("Second Brain in Arabic is العقل الثاني", () => {
  assert.equal(ar("road.brain"), "العقل الثاني");
});

test("the assistant that answers now stays chosen, so a lazy Enter never switches away from it (board 18/12/2026)", () => {
  const rows = [row("freellmapi", 31415, "ready"), row("omniroute", 20128, "ready", { gatewayId: "g1" })];
  const tiles = localTiles(rows);
  // Claude headless answered its check and is the assistant: Claude, not the ready FreeLLMAPI.
  assert.equal(chooseTile(tiles, "headless", undefined, currentOf("claude-channels", { enabled: true, active: "g1" })), "claude");
  assert.equal(chooseTile(tiles, "connected", undefined, "claude"), "claude");
  // Without a current assistant the old order stands: a saved gateway that answers first.
  assert.equal(chooseTile(tiles, "headless"), "omniroute");
  // Claude is the choice but cannot answer yet (check not run, or sign-in): the usual order.
  assert.equal(currentTile(tiles, "check", "claude"), undefined);
  assert.equal(currentTile(tiles, "signin", "claude"), undefined);
  // The active saved gateway is chosen over Claude only when the local model is the choice, and only while it is ready.
  assert.equal(chooseTile(tiles, "headless", undefined, currentOf("local", { enabled: true, active: "g1" })), "omniroute");
  assert.equal(currentTile(localTiles([row("omniroute", 20128, "error", { gatewayId: "g1" })]), "none", { gatewayId: "g1" }), undefined);
  assert.equal(currentOf("local", { enabled: false, active: "g1" }), undefined);
  assert.equal(currentOf(undefined, { enabled: true, active: "g1" }), undefined);
  // "Start it" still wins: the tile just started stays chosen.
  assert.equal(chooseTile(tiles, "headless", "freellmapi", "claude"), "freellmapi");
  // The lead line and the button say "keep", in English and Arabic.
  assert.deepEqual(leadOf(tiles, "claude", false, undefined, true), { key: "cs.lead.current", name: "Claude" });
  assert.deepEqual(leadOf(tiles, "claude", false, "no-answer", true), { key: "cs.lead.claude.no", name: "Claude" });
  assert.ok(en("cs.go.keep", { name: "Claude" }).includes("Continue with Claude"));
  assert.ok(ar("cs.go.keep", { name: "Claude" }).includes("Claude") && ar("cs.go.keep") !== en("cs.go.keep"));
});

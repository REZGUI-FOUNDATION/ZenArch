import assert from "node:assert/strict";
import { test } from "node:test";
import { parseDetect } from "../ui/src/lib/connect-screen.ts";
import { wordsOf } from "../ui/src/lib/error-words.ts";
import { gatewayCollapsed, showRepoLine } from "../ui/src/lib/opt-in.ts";
import { hasRepos, toRepos } from "../ui/src/lib/agents-repo.ts";
import { askable, defaultGateway, gatewayIdOf, panelTiles, parseAsk } from "../ui/src/lib/gateway-panel.ts";

const row = (kind: string, port: number, state: string, gatewayId?: string, models?: number) => ({ kind, port, endpoint: `http://127.0.0.1:${port}/v1`, name: kind, state, confirmed: false, ...(gatewayId === undefined ? {} : { gatewayId }), ...(models === undefined ? {} : { models }) });
const tiles = (rows: unknown[]) => panelTiles(parseDetect({ gateways: rows }));

test("gateway panel: OmniRoute first when saved and ready, else FreeLLMAPI, never an unsaved or down one", () => {
  const both = tiles([row("freellmapi", 31415, "ready", "f", 4), row("omniroute", 20128, "ready", "o", 9)]);
  assert.equal(gatewayIdOf(defaultGateway(both)), "o");
  assert.equal(both[0]?.models, 9);
  assert.equal(gatewayIdOf(defaultGateway(tiles([row("freellmapi", 31415, "ready", "f"), row("omniroute", 20128, "error", "o")]))), "f");
  assert.equal(defaultGateway(tiles([row("omniroute", 20128, "ready"), row("freellmapi", 31415, "needs-key", "f")])), undefined);
  assert.equal(defaultGateway(tiles([])), undefined);
});

test("gateway panel: the two main rows always show, Ollama only when found, askable means saved and ready", () => {
  assert.deepEqual(tiles([]).map((x) => x.id), ["omniroute", "freellmapi"]);
  const t = tiles([row("ollama", 11434, "ready", "l"), row("omniroute", 20128, "ready")]);
  assert.deepEqual(t.map((x) => x.id), ["omniroute", "freellmapi", "ollama"]);
  assert.deepEqual(askable(t).map((x) => x.id), ["ollama"]);
});

test("gateway panel: the answer is a draft or a code; errors get one sentence by code", () => {
  const ok = parseAsk({ draft: true, gatewayId: "o", gatewayName: "OmniRoute", model: "m", text: "<b>hi</b>", warning: "w" });
  assert.deepEqual(ok.ok && [ok.draft.text, ok.draft.gatewayName, ok.draft.warning], ["<b>hi</b>", "OmniRoute", "w"]);
  assert.deepEqual(parseAsk({ ok: false, code: "slow", error: "x" }), { ok: false, code: "slow" });
  assert.deepEqual(parseAsk("junk"), { ok: false, code: "error" });
  assert.equal(wordsOf("slow").sentence, "cs.err.slow");
  assert.equal(wordsOf("never-seen").sentence, "cs.err.error");
});

test("opt-in: no gateway found and none saved collapses the panel; a found, keyless or saved one keeps it", () => {
  assert.equal(gatewayCollapsed(tiles([])), true);
  assert.equal(gatewayCollapsed(tiles([row("omniroute", 20128, "absent")])), true);
  assert.equal(gatewayCollapsed(tiles([row("freellmapi", 31415, "needs-key")])), false);
  assert.equal(gatewayCollapsed(tiles([row("omniroute", 20128, "ready", "o")])), false);
});

test("opt-in: the connect-your-repo line shows only after the server said no repo is named", () => {
  assert.deepEqual([showRepoLine(undefined), showRepoLine([]), showRepoLine(toRepos({ repos: [{ repo: "a/b", state: "ok", agents: [] }] }))], [false, true, false]);
  assert.deepEqual([hasRepos(undefined), hasRepos([])], [false, false]);
});

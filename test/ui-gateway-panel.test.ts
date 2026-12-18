import assert from "node:assert/strict";
import { test } from "node:test";
import { parseDetect } from "../ui/src/lib/connect-screen.ts";
import { panelTiles } from "../ui/src/lib/gateway-panel.ts";

const row = (kind: string, port: number, state: string, gatewayId?: string, models?: number) => ({ kind, port, endpoint: `http://127.0.0.1:${port}/v1`, name: kind, state, confirmed: false, ...(gatewayId === undefined ? {} : { gatewayId }), ...(models === undefined ? {} : { models }) });
const tiles = (rows: unknown[]) => panelTiles(parseDetect({ gateways: rows }));

test("gateway panel: the two main rows always show, Ollama only when found, the model count is kept", () => {
  assert.deepEqual(tiles([]).map((x) => x.id), ["omniroute", "freellmapi"]);
  const t = tiles([row("ollama", 11434, "ready", "l"), row("omniroute", 20128, "ready", "o", 9)]);
  assert.deepEqual(t.map((x) => x.id), ["omniroute", "freellmapi", "ollama"]);
  assert.deepEqual([t[0]?.models, t[0]?.dot, t[0]?.saved, t[1]?.dot], [9, "ready", true, "off"]);
});

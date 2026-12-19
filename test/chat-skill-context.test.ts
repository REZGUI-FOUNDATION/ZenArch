// What the cockpit chat's Claude is told (board 18/12/2026): where it runs, where ZenArch's code is, how to read ZenArch's
// state, and that the data home is protected on purpose. The same few facts in the system text, the plugin skill and the handbook.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { pluginSkill } from "../src/cli/plugin-skill.ts";
import { CHAT_SYSTEM } from "../src/server/claude-chat-route.ts";
import { makeTools } from "../src/mcp/tools.ts";
import { tmpdir } from "node:os";
import { join } from "node:path";


test("the chat's system text, the plugin skill and the handbook say where ZenArch's code is and how to check it", () => {
  const handbook = readFileSync(new URL("../assets/assistant/handbook/chat.md", import.meta.url), "utf8");
  for (const [name, text] of [["system", CHAT_SYSTEM], ["skill", pluginSkill()], ["handbook", handbook]] as const) {
    assert.match(text, /github\.com\/REZGUI-FOUNDATION\/ZenArch\b/, `${name}: the repository`);
    assert.match(text, /pull request/, `${name}: changes go as pull requests`);
    assert.match(text, /zenarch status/, `${name}: how to check the state`);
    assert.match(text, /protected on purpose/, `${name}: the data home is protected on purpose`);
  }
  assert.match(pluginSkill(), /headless/);
});

test("the chat's system text and the plugin skill name every read tool of the MCP server, and the same facts", () => {
  // makeTools only builds the list: no file is read until a tool runs.
  const names = makeTools(join(tmpdir(), "zenarch-no-home"), "0.0.0").tools.map((t) => t.name);
  assert.equal(names.length, 8);
  for (const [name, text] of [["system", CHAT_SYSTEM], ["skill", pluginSkill()]] as const) {
    for (const tool of names) assert.ok(text.includes(tool), `${name}: names ${tool}`);
    assert.match(text, /~\/\.zenarch/, `${name}: the data home`);
    assert.match(text, /ZENARCH_HOME/, `${name}: the data home variable`);
    assert.match(text, /http:\/\/127\.0\.0\.1:3700/, `${name}: the cockpit address`);
    for (const cmd of ["zenarch doctor", "zenarch tools", "zenarch help"]) assert.ok(text.includes(cmd), `${name}: ${cmd}`);
    assert.match(text, /zenarch repair`? without `?--yes/, `${name}: repair without --yes`);
  }
});

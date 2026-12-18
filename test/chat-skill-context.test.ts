// What the cockpit chat's Claude is told (board 18/12/2026): where it runs, where ZenArch's code is, how to read ZenArch's
// state, and that the data home is protected on purpose. The same few facts in the system text, the plugin skill and the handbook.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { pluginSkill } from "../src/cli/plugin-skill.ts";
import { CHAT_SYSTEM } from "../src/server/claude-chat-route.ts";

const REPO = "https://github.com/REZGUI-FOUNDATION/ZenArch";

test("the chat's system text, the plugin skill and the handbook say where ZenArch's code is and how to check it", () => {
  const handbook = readFileSync(new URL("../assets/assistant/handbook/chat.md", import.meta.url), "utf8");
  for (const [name, text] of [["system", CHAT_SYSTEM], ["skill", pluginSkill()], ["handbook", handbook]] as const) {
    assert.ok(text.includes(REPO), `${name}: the repository`);
    assert.match(text, /pull request/, `${name}: changes go as pull requests`);
    assert.match(text, /zenarch status/, `${name}: how to check the state`);
    assert.match(text, /protected on purpose/, `${name}: the data home is protected on purpose`);
  }
  assert.match(pluginSkill(), /headless/);
});

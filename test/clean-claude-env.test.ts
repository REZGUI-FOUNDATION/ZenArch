import { test } from "node:test";
import assert from "node:assert/strict";
import { cleanClaudeEnv } from "../src/core/launch.ts";

test("cleanClaudeEnv drops CLAUDECODE and CLAUDE_CODE_* and keeps the rest", () => {
  const out = cleanClaudeEnv({ CLAUDECODE: "1", CLAUDE_CODE_ENTRYPOINT: "cli", claude_code_session_id: "x", CLAUDE_CODE_MESSAGING_SOCKET: "s", PATH: "/bin", Path: "C:\\x", USERPROFILE: "C:\\u", APPDATA: "C:\\a", ZENARCH_CHAT: "1", CLAUDE_CONFIG_DIR: "c" });
  assert.deepEqual(Object.keys(out).sort(), ["APPDATA", "CLAUDE_CONFIG_DIR", "PATH", "Path", "USERPROFILE", "ZENARCH_CHAT"]);
});

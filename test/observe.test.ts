import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, test } from "node:test";

import { Journal } from "../src/core/journal.ts";
import { buildEvent, eventType, trimResponse, truncateStrings } from "../src/sensors/observe.mjs";

const HOOK = path.resolve("src/sensors/observe.mjs");
const dirs: string[] = [];
function tempHome(): string {
  const dir = mkdtempSync(path.join(tmpdir(), "zenarch-observe-"));
  dirs.push(dir);
  return dir;
}
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

function runHook(home: string, input: string) {
  return spawnSync(process.execPath, [HOOK], { input, env: { ...process.env, ZENARCH_HOME: home }, encoding: "utf8" });
}

// Built at run time so no secret-looking literal is committed.
const fakeKey = "sk-" + "ant-" + "a1B2c3D4e5".repeat(5);

describe("observe hook", () => {
  test("records a redacted journal line and a heartbeat, prints nothing", () => {
    const home = tempHome();
    const payload = {
      session_id: "sess-1",
      transcript_path: "/x/t.jsonl",
      cwd: "/work",
      hook_event_name: "PostToolUse",
      tool_name: "Bash",
      tool_input: { command: `export KEY=${fakeKey}` },
      tool_response: { stdout: "x".repeat(5000) },
    };
    const result = runHook(home, JSON.stringify(payload));
    assert.equal(result.status, 0);
    assert.equal(result.stdout, "");
    const { records, bad } = new Journal(home).readAll();
    assert.deepEqual(bad, []);
    assert.equal(records.length, 1);
    const rec = records[0]!;
    assert.equal(rec.type, "hook.post-tool-use");
    assert.equal(rec.source, "claude-code");
    assert.ok(!JSON.stringify(rec).includes(fakeKey));
    const data = rec.data as { tool_input: { command: string }; tool_response: Record<string, unknown>; session_id: string };
    assert.equal(data.tool_input.command, "export KEY=[REDACTED:anthropic-key]");
    // Board 19/12/2026: only the shape of the tool's answer is kept, never its text.
    assert.deepEqual(data.tool_response, { trimmed: true, bytes: 5013, keys: ["stdout"] });
    assert.equal(data.session_id, "sess-1");
    const beat = JSON.parse(readFileSync(path.join(home, "sensors", "heartbeat.json"), "utf8"));
    assert.deepEqual(Object.keys(beat).sort(), ["event", "session_id", "ts"]);
    assert.equal(beat.event, "PostToolUse");
    assert.equal(beat.session_id, "sess-1");
    assert.equal(beat.ts, rec.ts);
  });

  test("lines append, one per run", () => {
    const home = tempHome();
    runHook(home, JSON.stringify({ hook_event_name: "Stop" }));
    runHook(home, JSON.stringify({ hook_event_name: "SessionEnd" }));
    const { records } = new Journal(home).readAll();
    assert.deepEqual(records.map((r) => r.type), ["hook.stop", "hook.session-end"]);
  });

  test("bad JSON still exits 0 and leaves a minimal event with an error note", () => {
    const home = tempHome();
    const result = runHook(home, `{"oops": ${fakeKey}`);
    assert.equal(result.status, 0);
    assert.equal(result.stdout, "");
    const { records } = new Journal(home).readAll();
    assert.equal(records.length, 1);
    assert.equal(records[0]!.type, "hook.unknown");
    assert.ok(!JSON.stringify(records[0]).includes(fakeKey));
    assert.match((records[0]!.data as { error: string }).error, /not valid JSON/);
  });

  test("empty input and a non-object still exit 0", () => {
    const home = tempHome();
    assert.equal(runHook(home, "").status, 0);
    assert.equal(runHook(home, "[1,2]").status, 0);
    assert.equal(new Journal(home).readAll().records.length, 2);
  });

  test("input over 1 MB is cut and noted", () => {
    const home = tempHome();
    const result = runHook(home, JSON.stringify({ hook_event_name: "Stop", pad: "y".repeat(1_200_000) }));
    assert.equal(result.status, 0);
    const rec = new Journal(home).readAll().records[0]!;
    assert.match((rec.data as { error: string }).error, /over 1048576 bytes/);
  });

  test("a failing write exits 0 and prints nothing", () => {
    const home = tempHome();
    const blocker = path.join(home, "file");
    // A path under a regular file cannot be created: every write fails.
    writeFileSync(blocker, "not a folder");
    const result = spawnSync(process.execPath, [HOOK], {
      input: "{}",
      env: { ...process.env, ZENARCH_HOME: path.join(blocker, "inner") },
      encoding: "utf8",
    });
    assert.equal(result.status, 0);
    assert.equal(result.stdout, "");
  });

  test("a relative ZENARCH_HOME writes nothing, anywhere", () => {
    const fakeUserHome = tempHome();
    const env = { ...process.env, ZENARCH_HOME: "relative/dir", HOME: fakeUserHome, USERPROFILE: fakeUserHome };
    const result = spawnSync(process.execPath, [HOOK], { input: JSON.stringify({ hook_event_name: "Stop" }), env, encoding: "utf8" });
    assert.equal(result.status, 0);
    assert.ok(!existsSync(path.join(fakeUserHome, ".zenarch")));
    assert.ok(!existsSync(path.resolve("relative")));
  });

  test("files are owner-only on POSIX", { skip: process.platform === "win32" }, () => {
    const home = tempHome();
    runHook(home, JSON.stringify({ hook_event_name: "Stop" }));
    assert.equal(statSync(path.join(home, "events")).mode & 0o777, 0o700);
    assert.equal(statSync(path.join(home, "sensors", "heartbeat.json")).mode & 0o777, 0o600);
  });
});

describe("observe helpers", () => {
  test("eventType gives journal-valid kebab types", () => {
    assert.equal(eventType("PreToolUse"), "hook.pre-tool-use");
    assert.equal(eventType("SessionStart"), "hook.session-start");
    assert.equal(eventType("Stop"), "hook.stop");
    assert.equal(eventType("../../x"), "hook.x");
    assert.equal(eventType(""), "hook.unknown");
    assert.equal(eventType(42), "hook.unknown");
  });

  test("truncateStrings cuts only long strings, deeply", () => {
    const out = truncateStrings({ a: "s", b: ["z".repeat(2001)] }) as { a: string; b: string[] };
    assert.equal(out.a, "s");
    assert.equal(out.b[0], `${"z".repeat(2000)}...[truncated 1 chars]`);
  });

  test("buildEvent redacts before it cuts", () => {
    const built = buildEvent(JSON.stringify({ hook_event_name: "Stop", note: "q".repeat(1990) + " " + fakeKey }), false);
    assert.ok(!JSON.stringify(built.data).includes("a1B2c3D4"));
  });
});

test("a relative ZENARCH_HOME gives no data home, so nothing is written", async () => {
  const { dataHome } = await import("../src/sensors/observe.mjs");
  assert.equal(dataHome({ ZENARCH_HOME: "relative/dir" }, "/home/u"), undefined);
  assert.ok(dataHome({}, process.cwd())?.endsWith(".zenarch"));
});

describe("trimResponse", () => {
  test("keeps the size, the keys and the yes/no and number fields of a tool's answer, never its text", () => {
    const out = trimResponse({ hook_event_name: "PostToolUse", tool_response: { stdout: "secret text", success: true, exitCode: 2, nested: { a: 1 } } });
    assert.deepEqual(out.tool_response, { trimmed: true, bytes: 69, keys: ["stdout", "success", "exitCode", "nested"], success: true, exitCode: 2 });
    assert.ok(!JSON.stringify(out).includes("secret text"));
    assert.deepEqual(trimResponse({ tool_response: "plain" }).tool_response, { trimmed: true, bytes: 7 });
    const pre = { hook_event_name: "PreToolUse", tool_input: { command: "ls" } };
    assert.equal(trimResponse(pre), pre);
  });
});

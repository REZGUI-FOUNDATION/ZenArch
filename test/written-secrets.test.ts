import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { secretKinds, writtenFile, writtenSecret } from "../src/sensors/written-secrets.mjs";

const HOOK = path.resolve("src/sensors/observe.mjs");
// Built at run time so no secret-looking literal is committed.
const fakeKey = ["sk", "ant", "w".repeat(32)].join("-");
const temp = (p: string) => mkdtempSync(path.join(tmpdir(), p));
const event = (file: string, tool = "Write") => ({ session_id: "s1", cwd: "/work/site", hook_event_name: "PostToolUse", tool_name: tool, tool_input: { file_path: file } });

describe("post-write secret check (P4-043)", () => {
  it("finds the kinds of secret in a written file, never the secret", () => {
    const dir = temp("zen-written-");
    const bad = path.join(dir, "config.js");
    writeFileSync(bad, `const key = "${fakeKey}";\n`);
    const clean = path.join(dir, "ok.js");
    writeFileSync(clean, "export const x = 1;\n");
    const bin = path.join(dir, "blob.bin");
    writeFileSync(bin, Buffer.concat([Buffer.from([0]), Buffer.from(fakeKey)]));
    assert.deepEqual(secretKinds(bad), ["anthropic-key"]);
    assert.deepEqual(secretKinds(clean), []);
    assert.equal(secretKinds(bin), undefined, "binary files are skipped");
    assert.equal(secretKinds(path.join(dir, "missing")), undefined);
    const found = writtenSecret(event(bad, "Edit"))!;
    assert.deepEqual(found, { session_id: "s1", cwd: "/work/site", tool_name: "Edit", file_path: bad, kinds: ["anthropic-key"] });
    assert.ok(!JSON.stringify(found).includes(fakeKey));
    assert.equal(writtenSecret(event(clean)), undefined);
  });

  it("only file writes are checked", () => {
    assert.equal(writtenFile({ ...event("/abs/x"), tool_name: "Bash" }), undefined);
    assert.equal(writtenFile({ ...event("/abs/x"), hook_event_name: "PreToolUse" }), undefined);
    assert.equal(writtenFile(event("relative/x")), undefined);
    assert.equal(writtenFile(null), undefined);
  });

  it("the hook adds one secret.written line after the event line", () => {
    const home = temp("zen-written-home-");
    const file = path.join(temp("zen-written-work-"), ".env");
    writeFileSync(file, `KEY=${fakeKey}\n`);
    const r = spawnSync(process.execPath, [HOOK], { input: JSON.stringify(event(file)), env: { ...process.env, ZENARCH_HOME: home }, encoding: "utf8" });
    assert.equal(r.status, 0);
    assert.equal(r.stdout, "");
    const lines = readdirSync(path.join(home, "events")).flatMap((f) => readFileSync(path.join(home, "events", f), "utf8").trim().split("\n")).map((l) => JSON.parse(l) as { type: string; data: { file_path?: string; kinds?: string[] } });
    assert.deepEqual(lines.map((l) => l.type), ["hook.post-tool-use", "secret.written"]);
    assert.equal(lines[1]!.data.file_path, file);
    assert.deepEqual(lines[1]!.data.kinds, ["anthropic-key"]);
    assert.equal(JSON.stringify(lines).includes(fakeKey), false);
  });
});

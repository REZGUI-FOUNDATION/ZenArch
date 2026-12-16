import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";

import { runHalt, runResume } from "../src/cli/halt.ts";
import { main } from "../src/cli/main.ts";
import { readHalt, resume } from "../src/core/halt.ts";
import { hookOutput, pendingRequest } from "../src/sensors/decide.mjs";

const dirs: string[] = [];
const fresh = () => {
  const d = mkdtempSync(path.join(tmpdir(), "zen-halt-cli-"));
  dirs.push(d);
  return d;
};
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const io = () => {
  const out: string[] = [];
  const err: string[] = [];
  return { io: { out: (s: string) => out.push(s), err: (s: string) => err.push(s) }, out, err };
};
const actions = (home: string) => readdirSync(path.join(home, "audit")).flatMap((f) => readFileSync(path.join(home, "audit", f), "utf8").split("\n").filter(Boolean).map((l) => JSON.parse(l) as { action: string; actor: string }));
const A = "11111111-1111-4111-8111-111111111111";

test("halt stops with no server, denies a pending request and is audited", () => {
  const home = fresh();
  mkdirSync(path.join(home, "decisions", "pending"), { recursive: true });
  const hook = JSON.stringify({ hook_event_name: "PermissionRequest", session_id: "s1", tool_name: "Bash", tool_input: { command: "npm i" } });
  writeFileSync(path.join(home, "decisions", "pending", `${A}.json`), JSON.stringify(pendingRequest(hook, A, new Date(), 25_000)));
  const r = io();
  assert.equal(runHalt(["--home", home], r.io), 0);
  assert.match(r.out.join(""), /Stopped.*1 pending request denied/);
  assert.equal(readHalt(home).halted, true);
  const answer = hookOutput(readFileSync(path.join(home, "decisions", "answers", `${A}.json`), "utf8"));
  assert.equal(answer?.hookSpecificOutput.decision.behavior, "deny");
  assert.deepEqual(actions(home).map((l) => [l.action, l.actor]), [["halt.on", "agent:cli"]]);
  const again = io();
  assert.equal(runHalt(["--home", home], again.io), 0);
  assert.match(again.out.join(""), /Already stopped/);
});

test("resume from the command line is refused: the stop stays and the refusal is audited", () => {
  const home = fresh();
  runHalt(["--home", home], io().io);
  const r = io();
  assert.equal(runResume(["--home", home], r.io), 1);
  assert.match(r.err.join(""), /only the human resumes/);
  assert.equal(readHalt(home).halted, true);
  assert.deepEqual(actions(home).map((l) => l.action), ["halt.on", "halt.refused"]);
  resume(home, { kind: "human" });
  assert.equal(readHalt(home).halted, false, "the human lifts it from the cockpit");
});

test("usage, a missing home and the command table", async () => {
  const bad = io();
  assert.equal(runHalt(["--nope"], bad.io), 2);
  assert.equal(runResume(["--home", path.join(fresh(), "missing")], bad.io), 1);
  const r = io();
  assert.equal(await main(["help"], r.io), 0);
  assert.match(r.out.join(""), /halt .*Emergency stop/);
  assert.match(r.out.join(""), /resume /);
});

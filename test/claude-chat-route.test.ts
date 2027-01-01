import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { sessionOf } from "../src/core/claude-headless.ts";
import { readMessages } from "../src/core/chat.ts";
import { readSettings } from "../src/core/local-model.ts";
import { claudeChatRoute } from "../src/server/claude-chat-route.ts";
import type { ClaudeChatDeps } from "../src/server/claude-chat-route.ts";
import { startServer } from "../src/server/http.ts";

const FAKE = fileURLToPath(new URL("./fixtures/fake-claude.mjs", import.meta.url));
const SID = "11111111-2222-4333-8444-555555555555";

async function withZen(env: NodeJS.ProcessEnv, fn: (z: { home: string; post: (p: string, b: unknown) => Promise<{ status: number; lines: Record<string, unknown>[] }>; get: (p: string) => Promise<unknown> }) => Promise<void>, deps: ClaudeChatDeps = {}): Promise<void> {
  const home = mkdtempSync(path.join(tmpdir(), "zen-claude-route-"));
  const s = await startServer({ home, port: 0, token: "tok", routes: [claudeChatRoute(home, { bin: () => ({ program: process.execPath, prefix: [FAKE] }), env: { ...process.env, ...env }, ...deps })] });
  const base = `http://127.0.0.1:${s.port}`;
  const post = async (p: string, b: unknown) => {
    const r = await fetch(base + p, { method: "POST", headers: { "x-zenarch-token": "tok", origin: base, "sec-fetch-site": "same-origin", "content-type": "application/json" }, body: JSON.stringify(b) });
    const text = await r.text();
    return { status: r.status, lines: text.trim() === "" ? [] : text.trim().split("\n").map((l) => JSON.parse(l) as Record<string, unknown>) };
  };
  const get = async (p: string) => (await fetch(base + p, { headers: { "x-zenarch-token": "tok" } })).json();
  try {
    await fn({ home, post, get });
  } finally {
    await s.close();
    rmSync(home, { recursive: true, force: true });
  }
}

test("a message streams Claude's reply, is stored in the thread, and the next one resumes the same session", async () => {
  const log = path.join(mkdtempSync(path.join(tmpdir(), "zen-claude-log-")), "args.jsonl");
  await withZen({ FAKE_CLAUDE_LOG: log }, async ({ home, post, get }) => {
    const r = await post("/api/chat/claude", { text: "reply with PONG", mode: "manual" });
    assert.equal(r.status, 200);
    assert.ok(r.lines[0]?.["message"] !== undefined);
    assert.equal(r.lines.filter((l) => typeof l["delta"] === "string").map((l) => l["delta"]).join(""), "PONG reply with PONG");
    assert.equal((r.lines.at(-1)?.["reply"] as { text: string }).text, "PONG reply with PONG");
    assert.equal(sessionOf(home, "default"), SID);
    await post("/api/chat/claude", { text: "again" });
    const runs = readFileSync(log, "utf8").trim().split("\n").map((l) => JSON.parse(l) as { args: string[] });
    assert.ok(!runs[0]!.args.includes("--resume") && runs[1]!.args.includes("--resume"), "the second message goes on with the first session");
    assert.equal(runs[1]!.args[runs[1]!.args.indexOf("--resume") + 1], SID);
    const view = (await get("/api/chat/claude")) as { enabled: boolean; messages: unknown[] };
    assert.equal(view.enabled, true);
    assert.equal(view.messages.length, 4);
    const audit = readFileSync(path.join(home, "audit", readdirAudit(home)), "utf8");
    assert.ok(audit.includes("chat.claude.send") && audit.includes("claude.run") && !audit.includes("reply with PONG"), "audited by ids and lengths, never the text");
  });
});

function readdirAudit(home: string): string {
  return readdirSync(path.join(home, "audit")).filter((f) => f.endsWith(".jsonl")).sort().at(-1) ?? "";
}

test("not signed in, at the limit, not installed: an error line with its code, and the message is kept", async () => {
  await withZen({ FAKE_CLAUDE: "signin" }, async ({ home, post }) => {
    const r = await post("/api/chat/claude", { text: "hi" });
    assert.deepEqual([r.lines.at(-1)?.["code"]], ["claude-signin"]);
    assert.equal(readMessages(home, "_local").length, 1);
  });
  await withZen({ FAKE_CLAUDE: "limit" }, async ({ post }) => {
    assert.equal((await post("/api/chat/claude", { text: "hi" })).lines.at(-1)?.["code"], "claude-limit");
  });
  await withZen({}, async ({ post, get }) => {
    assert.equal((await post("/api/chat/claude", { text: "hi" })).lines.at(-1)?.["code"], "claude-missing");
    assert.equal(((await get("/api/chat/claude/state")) as { installed: boolean }).installed, false);
  }, { bin: () => undefined });
  await withZen({}, async ({ post }) => {
    assert.equal((await post("/api/chat/claude", { text: "hi", mode: "yolo" })).status, 400);
  });
});

test("the connect check: a hello and ZenArch's own check open the thread, Claude becomes the assistant", async () => {
  await withZen({}, async ({ home, post, get }) => {
    const r = await post("/api/chat/claude/check", { lang: "en" });
    assert.equal(r.lines[0]?.["ok"], true);
    assert.equal(readSettings(home).choice, "claude");
    const msgs = readMessages(home, "_local");
    assert.equal(msgs.length, 2);
    assert.equal(msgs[1]?.from, "zenarch");
    assert.equal(((await get("/api/chat/claude/state")) as { check: { ok: boolean } }).check.ok, true);
  });
  await withZen({ FAKE_CLAUDE: "signin" }, async ({ home, post }) => {
    const r = await post("/api/chat/claude/check", {});
    assert.deepEqual([r.lines[0]?.["ok"], r.lines[0]?.["code"]], [false, "claude-signin"]);
    assert.equal(readSettings(home).choice, undefined, "a failed check changes no choice");
  });
});

test("a pending card of the run's session holds the silence clock; another session's card does not", async () => {
  const { cardOpen } = await import("../src/server/claude-chat-route.ts");
  const { pendingRequest, writePending } = await import("../src/sensors/decide.mjs");
  const home = mkdtempSync(path.join(tmpdir(), "zen-claude-card-"));
  try {
    assert.equal(cardOpen(home, "headless-default"), false);
    const payload = JSON.stringify({ hook_event_name: "PermissionRequest", session_id: "headless-default", cwd: home, tool_name: "Bash", tool_input: { command: "ls" } });
    const record = pendingRequest(payload, "11111111-2222-4333-8444-555555555555", new Date(), 60_000);
    assert.ok(record !== undefined);
    writePending(home, record);
    assert.equal(cardOpen(home, "headless-default"), true);
    assert.equal(cardOpen(home, "headless-other"), false);
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a second message to a thread while its reply runs: 409 claude-busy, not stored, no problem; another thread still runs", async () => {
  await withZen({ FAKE_CLAUDE: "late", FAKE_CLAUDE_FOR: "800" }, async ({ home, post }) => {
    const first = post("/api/chat/claude", { text: "long one" });
    await new Promise((r) => setTimeout(r, 200));
    const second = await post("/api/chat/claude", { text: "meanwhile" });
    assert.deepEqual([second.status, second.lines[0]?.["code"]], [409, "claude-busy"]);
    const other = await post("/api/chat/claude", { text: "other thread", thread: "abc123def456" });
    assert.equal((other.lines.at(-1)?.["reply"] as { text: string } | undefined)?.text, "PONG other thread", "another thread has its own run");
    assert.equal((await first).status, 200);
    assert.ok(!readMessages(home, "_local").some((m) => m.text === "meanwhile"), "the busy message was not stored");
    assert.ok(!existsSync(path.join(home, "problems.json")) || !readFileSync(path.join(home, "problems.json"), "utf8").includes("ZEN-CLAUDE"), "no problem raised");
    const again = await post("/api/chat/claude", { text: "after" });
    assert.equal((again.lines.at(-1)?.["reply"] as { text: string }).text, "PONG after", "the thread is free again");
  });
});

test("a reply cut by the silence limit is kept in the thread, marked cut; Try again runs the same message, never a copy", async () => {
  await withZen({ FAKE_CLAUDE: "partial" }, async ({ home, post }) => {
    const r = await post("/api/chat/claude", { text: "a long audit" });
    const kept = r.lines.find((l) => l["reply"] !== undefined)?.["reply"] as { text: string; cut?: boolean; replyTo?: string } | undefined;
    assert.deepEqual([kept?.text, kept?.cut], ["Half of", true]);
    assert.equal(r.lines.at(-1)?.["code"], "claude-slow");
    const msgs = readMessages(home, "_local");
    assert.deepEqual(msgs.map((m) => [m.dir, m.cut === true]), [["in", false], ["out", true]], "the words that arrived survive a reload");
    assert.equal(kept?.replyTo, msgs[0]?.id);
  }, { silenceMs: 2000 }); // the clock starts at spawn: a slow Node start on a CI runner must not cut before the first words
  await withZen({ FAKE_CLAUDE: "crash" }, async ({ home, post }) => {
    await post("/api/chat/claude", { text: "hi" });
    const again = await post("/api/chat/claude", { text: "hi", again: true });
    assert.equal(again.lines[0]?.["message"] !== undefined, true);
    assert.equal(readMessages(home, "_local").filter((m) => m.dir === "in").length, 1, "the same message ran again");
    await post("/api/chat/claude", { text: "other", again: true });
    assert.equal(readMessages(home, "_local").filter((m) => m.dir === "in").length, 2, "again with other words is a new message");
  });
});

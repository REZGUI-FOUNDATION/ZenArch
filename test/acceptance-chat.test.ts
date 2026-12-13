// Cockpit chat acceptance (#115): no real Claude. The server and a real `zenarch mcp` child (channel mode)
// share a temp home. A test plays the part of Claude Code on the child's stdin and stdout.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { createInterface } from "node:readline";
import { serve } from "../src/server/serve.ts";

const CLI = path.resolve(import.meta.dirname, "../src/cli/zenarch.ts");
const SESSION = "accept-chat-session-1";
const TEXT = "Hello from the cockpit: accept-chat-secret-words";

async function until<T>(what: string, probe: () => T | undefined, ms = 30000): Promise<T> {
  const end = Date.now() + ms;
  for (;;) {
    const got = probe();
    if (got !== undefined) return got;
    if (Date.now() > end) throw new Error(`timed out waiting for ${what}`);
    await new Promise((r) => setTimeout(r, 50));
  }
}

test("a message goes from the cockpit to the channel and Claude's reply comes back", { timeout: 120000 }, async () => {
  const base = mkdtempSync(path.join(tmpdir(), "zen-accept-chat-"));
  const home = path.join(base, "home");
  const projectsDir = path.join(base, "projects");
  mkdirSync(projectsDir);
  const running = await serve({ home, port: 0, paperclip: false, projectsDir, uiDir: path.join(base, "none") });
  const origin = `http://127.0.0.1:${running.server.port}`;
  const child = spawn(process.execPath, [CLI, "mcp", "--home", home], {
    env: { ...process.env, ZENARCH_CHAT: "1", CLAUDE_CODE_SESSION_ID: SESSION },
    stdio: ["pipe", "pipe", "inherit"],
  });
  const lines: Record<string, unknown>[] = [];
  createInterface({ input: child.stdout }).on("line", (l) => lines.push(JSON.parse(l) as Record<string, unknown>));
  const write = (m: object): void => void child.stdin.write(JSON.stringify(m) + "\n");
  const exited = new Promise<void>((r) => child.on("exit", () => r()));
  const link = path.join(home, "chat", SESSION, "link.json");
  try {
    write({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-11-25", capabilities: {}, clientInfo: { name: "test", version: "0" } } });
    await until("the initialize reply", () => lines.find((l) => l["id"] === 1));
    write({ jsonrpc: "2.0", method: "notifications/initialized" });
    await until("link.json", () => (existsSync(link) ? true : undefined));

    const start = await fetch(running.server.startUrl, { redirect: "manual" });
    const cookie = start.headers.get("set-cookie")!.split(";")[0]!;
    const headers = { cookie, origin, "content-type": "application/json" };
    const live = (await (await fetch(`${origin}/api/chat`, { headers: { cookie } })).json()) as { live: string[] };
    assert.deepEqual(live.live, [SESSION]);

    const sent = await fetch(`${origin}/api/chat`, { method: "POST", headers, body: JSON.stringify({ session: SESSION, text: TEXT }) });
    assert.equal(sent.status, 201);

    const note = await until("the channel notification", () => lines.find((l) => l["method"] === "notifications/claude/channel"));
    const params = note["params"] as { content: string; meta: { chat_id: string } };
    assert.equal(params.content, TEXT);
    assert.equal(params.meta.chat_id, SESSION);

    write({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "zenarch_reply", arguments: { chat_id: params.meta.chat_id, text: "Answer from Claude" } } });
    const done = await until("the tool reply", () => lines.find((l) => l["id"] === 2));
    assert.notEqual((done["result"] as { isError?: boolean }).isError, true);

    const chat = (await (await fetch(`${origin}/api/chat?session=${SESSION}`, { headers: { cookie } })).json()) as { live: boolean; messages: { dir: string; text: string }[] };
    assert.equal(chat.live, true);
    assert.deepEqual(chat.messages.map((m) => [m.dir, m.text]), [["in", TEXT], ["out", "Answer from Claude"]]);

    const auditDir = path.join(home, "audit");
    const raw = readdirSync(auditDir).map((f) => readFileSync(path.join(auditDir, f), "utf8")).join("");
    const entries = raw.split("\n").filter((l) => l !== "").map((l) => JSON.parse(l) as { action: string; target?: string; detail?: { length?: number } });
    const sendEntry = entries.find((e) => e.action === "chat.send");
    assert.ok(sendEntry, "a chat.send entry exists");
    assert.equal(sendEntry.target, SESSION);
    assert.equal(sendEntry.detail?.length, TEXT.length);
    assert.ok(!raw.includes("accept-chat-secret-words"), "the audit log holds no message text");

    child.stdin.end();
    await Promise.race([exited, until("the child to end", () => undefined, 30000)]);
    assert.equal(existsSync(link), false, "link.json is removed when the session ends");
  } finally {
    child.kill();
    await running.stop();
    rmSync(base, { recursive: true, force: true });
  }
});

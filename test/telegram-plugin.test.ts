// Task P6-023: the Telegram channel plugin against a fake local Bot API server. No real token, no real network.
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import { createServer, type Server } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { apiBase } from "../src/adapters/telegram/client.ts";
import { createTelegramPlugin } from "../src/adapters/telegram/plugin.ts";
import { readTelegramToken, setTelegramToken, TOKEN_FILE } from "../src/adapters/telegram/token.ts";
import { runTelegram } from "../src/cli/telegram.ts";
import { handleChannelMessage } from "../src/core/channel-forward.ts";
import { listenChannels } from "../src/core/channel.ts";
import { EventBus } from "../src/core/events.ts";
import { Journal } from "../src/core/journal.ts";
import { PairingCodes } from "../src/core/phones.ts";
import { Registry } from "../src/core/registry.ts";

// Built at run time: a token-shaped fake, never a real one.
const TOKEN = `${"1".repeat(9)}:${"AbC-dEf_".repeat(4)}`;
const human = { kind: "human" } as const;
const dirs: string[] = [];
const servers: Server[] = [];
after(() => { dirs.forEach((d) => rmSync(d, { recursive: true, force: true })); servers.forEach((s) => s.close()); });
const temp = () => { const d = mkdtempSync(path.join(tmpdir(), "zen-telegram-")); dirs.push(d); return d; };
const until = async (ok: () => boolean, ms = 4000) => { const end = Date.now() + ms; while (!ok()) { if (Date.now() > end) throw new Error("timed out"); await new Promise((r) => setTimeout(r, 10)); } };

/** A fake Bot API: queued updates for getUpdates, a log of sendMessage calls, a log of the paths it saw. */
async function fakeApi() {
  const updates: { update_id: number; message?: object }[] = [];
  const sent: { chat_id: unknown; text: string }[] = [];
  const paths: string[] = [];
  const server = createServer((req, res) => {
    paths.push(req.url ?? "");
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      const url = new URL(req.url ?? "/", "http://x");
      res.setHeader("content-type", "application/json");
      if (!url.pathname.startsWith(`/bot${TOKEN}/`)) { res.statusCode = 401; return res.end(JSON.stringify({ ok: false })); }
      if (url.pathname.endsWith("/getUpdates")) {
        const offset = Number(url.searchParams.get("offset"));
        return res.end(JSON.stringify({ ok: true, result: updates.filter((u) => u.update_id >= offset) }));
      }
      if (url.pathname.endsWith("/sendMessage")) { sent.push(JSON.parse(body) as { chat_id: unknown; text: string }); return res.end(JSON.stringify({ ok: true, result: {} })); }
      res.statusCode = 404;
      res.end("{}");
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  servers.push(server);
  const api = `http://127.0.0.1:${(server.address() as { port: number }).port}`;
  const say = (id: number, chat: number, text: string, type = "private") => updates.push({ update_id: id, message: { chat: { id: chat, type }, from: { id: chat }, text, date: 1_765_000_000 } });
  return { api, updates, sent, paths, say };
}

describe("the token (P6-023)", () => {
  it("is human only, owner-only, one shape, and never in the audit log", () => {
    const home = temp();
    assert.equal(readTelegramToken(home), undefined);
    assert.throws(() => setTelegramToken(home, { kind: "agent", id: "a" }, TOKEN), /only the human/);
    assert.throws(() => setTelegramToken(home, human, "not a token"), /BotFather/);
    setTelegramToken(home, human, ` ${TOKEN}\n`);
    assert.equal(readTelegramToken(home), TOKEN);
    if (process.platform !== "win32") assert.equal(statSync(path.join(home, TOKEN_FILE)).mode & 0o077, 0);
    const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    assert.match(audit, /telegram\.token\.refused/);
    assert.match(audit, /telegram\.token\.set/);
    assert.equal(audit.includes(TOKEN), false);
    setTelegramToken(home, human, undefined);
    assert.equal(readTelegramToken(home), undefined);
  });

  it("the CLI reads it from standard input and never prints it", async () => {
    const home = temp();
    const out: string[] = [];
    const err: string[] = [];
    const io = { out: (s: string) => out.push(s), err: (s: string) => err.push(s) };
    const { Readable } = await import("node:stream");
    assert.equal(await runTelegram(["token"], io, Readable.from([`${TOKEN}\n`]), home), 0);
    assert.equal(readTelegramToken(home), TOKEN);
    assert.equal(out.join("").includes(TOKEN), false);
    assert.equal(await runTelegram(["token"], io, Readable.from(["nope\n"]), home), 1);
    assert.equal(await runTelegram(["token", "--remove"], io, Readable.from([]), home), 0);
    assert.equal(readTelegramToken(home), undefined);
    assert.equal(await runTelegram(["other"], io, Readable.from([]), home), 2);
  });

  it("only api.telegram.org over https, or loopback http for a test", () => {
    assert.equal(apiBase(), "https://api.telegram.org");
    assert.equal(apiBase("http://127.0.0.1:9"), "http://127.0.0.1:9");
    for (const bad of ["http://api.telegram.org", "https://example.com", "http://10.0.0.1:80", "https://api.telegram.org.evil.net"]) assert.throws(() => apiBase(bad), /api\.telegram\.org only/);
  });
});

describe("the plugin on a fake Bot API (P6-023)", () => {
  it("does nothing with no token, then pairs a chat by the code, journals its message and answers through the core", async () => {
    const home = temp();
    const fake = await fakeApi();
    const bus = new EventBus();
    const registry = new Registry(bus);
    const codes = new PairingCodes();
    const unlisten = listenChannels(home, bus, codes, (m) => handleChannelMessage(home, bus, m));
    registry.register(createTelegramPlugin({ home, api: fake.api, pollS: 0, waitMs: 20 }));
    await registry.enable("telegram");
    try {
      fake.say(1, 42, "hello before any token");
      await new Promise((r) => setTimeout(r, 120));
      assert.equal(fake.paths.length, 0, "no token: no call at all");

      setTelegramToken(home, human, TOKEN); // picked up without a restart
      const { code } = codes.create(home, human);
      fake.say(2, -100, code, "group"); // a group is never paired, even with the right code: every member shares its chat id
      fake.say(3, 42, code);
      await until(() => existsSync(path.join(home, "control", "chats.json")));
      fake.say(4, 42, "please look at the build");
      fake.say(5, 99, "I am not paired");
      await until(() => fake.sent.length >= 1 && fake.paths.some((p) => p.includes("offset=6")));
      assert.equal((JSON.parse(readFileSync(path.join(home, "control", "chats.json"), "utf8")) as { items: unknown[] }).items.length, 1, "only the private chat is paired");
      assert.equal(fake.sent[0]!.chat_id, "42", "the help text goes to the paired chat");
      const records = new Journal(home).readAll().records.filter((r) => r.type === "channel.message");
      assert.equal(records.length, 1, "one inbox record, for the paired chat's free text only");
      assert.equal(JSON.stringify(records).includes("build"), false, "no text in the journal");
      const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
      assert.match(audit, /chat\.pair/);
      assert.match(audit, /channel\.unpaired/, "the unpaired chat was dropped and audited");
      assert.equal(audit.includes(TOKEN), false);
      assert.equal(JSON.stringify(records).includes(TOKEN), false);
      assert.ok(fake.paths.every((p) => p.startsWith(`/bot${TOKEN}/`)), "only the Bot API paths");
      const offsets = fake.paths.filter((p) => p.includes("getUpdates")).map((p) => Number(new URL(p, "http://x").searchParams.get("offset")));
      assert.ok(offsets.includes(6), "updates are confirmed with offset = last id + 1");
    } finally {
      unlisten();
      await registry.disable("telegram");
    }
  });

  it("a wrong token or a dead server is retried quietly and nothing leaks", async () => {
    const home = temp();
    const fake = await fakeApi();
    setTelegramToken(home, human, `${"2".repeat(9)}:${"ZyX-wVu_".repeat(4)}`);
    const registry = new Registry(new EventBus());
    registry.register(createTelegramPlugin({ home, api: fake.api, pollS: 0, waitMs: 20 }));
    await registry.enable("telegram");
    try {
      await until(() => fake.paths.length >= 2);
      assert.deepEqual(new Journal(home).readAll().records, []);
    } finally {
      await registry.disable("telegram");
    }
  });
});

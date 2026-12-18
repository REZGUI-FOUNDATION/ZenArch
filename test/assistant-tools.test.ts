import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { test } from "node:test";
import { capResult, chatWithTools, forgetNoTools, MAX_RESULT, ToolError } from "../src/core/assistant-tools.ts";
import type { AssistantTool } from "../src/core/assistant-tools.ts";
import { codeOf } from "../src/core/local-model-client.ts";
import { ACTIONS } from "../src/server/assistant-toolset.ts";
import { done, fakeGateway, KEY, sse, startChat, text, toolPiece } from "./assistant-fake.ts";
import type { Posted } from "./assistant-fake.ts";
import type { ServerResponse } from "node:http";

type Msg = { role: string; content: string | null; tool_calls?: { id: string; function: { name: string; arguments: string } }[]; tool_call_id?: string };
const messagesOf = (p: Posted): Msg[] => p.json["messages"] as Msg[];
const toolNames = (p: Posted): string[] => ((p.json["tools"] as { function: { name: string } }[] | undefined) ?? []).map((t) => t.function.name);
const toolResults = (p: Posted): string[] => messagesOf(p).filter((m) => m.role === "tool").map((m) => m.content ?? "");

/** A gateway that makes the given calls on its first request, then answers with `final` text. */
function scripted(calls: (res: ServerResponse) => void, final = "Done.") {
  return (p: Posted, res: ServerResponse, n: number): void => {
    sse(res);
    if (n === 1) calls(res);
    else text(res, final);
    done(res);
  };
}

/** Everything in the home except the key file, as one text. */
function homeText(home: string): string {
  return readdirSync(home, { recursive: true, withFileTypes: true })
    .filter((d) => d.isFile() && !d.name.startsWith("local-model"))
    .map((d) => readFileSync(path.join(d.parentPath, d.name), "utf8")).join("\n");
}

test("a streamed tool call split over chunks runs, and its result comes back to the model", async () => {
  forgetNoTools();
  const g = await fakeGateway(scripted((res) => {
    text(res, "Let me look.");
    toolPiece(res, 0, { id: "c1", name: "zenarch_ne" });
    toolPiece(res, 0, { args: "" });
    toolPiece(res, 0, { name: "eds_you", args: "{}" });
  }, "Nothing waits."));
  const chat = await startChat(g.url);
  try {
    const lines = await chat.ask("what needs me?");
    assert.equal(lines.filter((l) => typeof l["delta"] === "string").map((l) => l["delta"]).join(""), "Let me look.\n\nNothing waits.");
    assert.equal((lines.at(-1)!["reply"] as { text: string }).text, "Let me look.\n\nNothing waits.");
    const [first, second] = g.posts.filter((p) => p.path === "/v1/chat/completions");
    assert.deepEqual(toolNames(first!).sort(), ["zenarch_agents", "zenarch_health", "zenarch_help", "zenarch_needs_you", "zenarch_open_problems", "zenarch_pending_decisions", "zenarch_recent_activity", "zenarch_settings", "zenarch_situation_report", "zenarch_suggest"]);
    const sent = messagesOf(second!);
    const assistant = sent.find((m) => m.tool_calls !== undefined)!;
    assert.equal(assistant.tool_calls![0]!.function.name, "zenarch_needs_you");
    assert.equal(assistant.content, "Let me look.");
    assert.deepEqual(sent.filter((m) => m.role === "tool").map((m) => [m.tool_call_id, JSON.parse(m.content!)]), [["c1", { sessions: [], companies: [] }]]);
    assert.ok(toolNames(second!).length > 0, "the second round still has tools");
    const all = homeText(chat.home);
    assert.ok(all.includes("chat.local.tool") && all.includes("zenarch_needs_you"));
    assert.ok(!all.includes("companies"), "the audit has the name only, not the result");
    assert.ok(!all.includes(KEY) && !JSON.stringify(lines).includes(KEY), "the key is in no line and no file");
  } finally {
    await chat.close();
    await g.close();
  }
});

test("two tools in one round, in order; the non-stream form works too", async () => {
  forgetNoTools();
  let n = 0;
  const g = await fakeGateway((_p, res) => {
    n++;
    if (n === 1) {
      res.writeHead(200, { "content-type": "application/json" });
      return void res.end(JSON.stringify({ choices: [{ message: { content: null, tool_calls: [
        { id: "a", type: "function", function: { name: "zenarch_agents", arguments: "{}" } },
        { id: "b", type: "function", function: { name: "zenarch_help", arguments: { topic: "phone" } } },
      ] } }] }));
    }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ choices: [{ message: { content: "All seen." } }] }));
  });
  const chat = await startChat(g.url);
  try {
    const lines = await chat.ask("agents and phone?");
    assert.equal((lines.at(-1)!["reply"] as { text: string }).text, "All seen.");
    const results = toolResults(g.posts[1]!);
    assert.equal(results.length, 2);
    assert.ok(JSON.parse(results[0]!)["agents"] !== undefined || typeof JSON.parse(results[0]!) === "object");
    assert.ok(results[1]!.includes("The phone"), "zenarch_help returns the topic file");
    assert.deepEqual(messagesOf(g.posts[1]!).filter((m) => m.role === "tool").map((m) => m.tool_call_id), ["a", "b"]);
  } finally {
    await chat.close();
    await g.close();
  }
});

test("the round limit: four rounds of tools, then one request without tools", async () => {
  forgetNoTools();
  const g = await fakeGateway((p, res) => {
    sse(res);
    if (p.json["tools"] !== undefined) toolPiece(res, 0, { id: `c${g.posts.length}`, name: "zenarch_agents", args: "{}" });
    else text(res, "Enough.");
    done(res);
  });
  const chat = await startChat(g.url);
  try {
    const lines = await chat.ask("loop");
    assert.equal(g.posts.length, 5);
    assert.deepEqual(g.posts.map((p) => p.json["tools"] !== undefined), [true, true, true, true, false]);
    assert.equal((lines.at(-1)!["reply"] as { text: string }).text, "Enough.");
  } finally {
    await chat.close();
    await g.close();
  }
});

test("an invented tool, bad arguments and a bad action are answered as errors, never thrown", async () => {
  forgetNoTools();
  const g = await fakeGateway(scripted((res) => {
    toolPiece(res, 0, { id: "x", name: "delete_everything", args: "{}" });
    toolPiece(res, 1, { id: "y", name: "zenarch_recent_activity", args: "{not json" });
    toolPiece(res, 2, { id: "z", name: "zenarch_recent_activity", args: "{\"limit\": 500}" });
    toolPiece(res, 3, { id: "w", name: "zenarch_suggest", args: "{\"action\":\"format-disk\"}" });
    toolPiece(res, 4, { id: "v", name: "zenarch_help", args: "[1]" });
  }));
  const chat = await startChat(g.url);
  try {
    const lines = await chat.ask("be silly");
    assert.equal((lines.at(-1)!["reply"] as { text: string }).text, "Done.");
    assert.equal(lines.some((l) => "action" in l), false);
    const r = toolResults(g.posts[1]!);
    assert.equal(r.length, 5);
    assert.match(r[0]!, /^Error: there is no tool called "delete_everything"/);
    assert.equal(r[1], "Error: the arguments are not valid JSON.");
    assert.match(r[2]!, /^Error: limit must be an integer/);
    assert.match(r[3]!, /^Error: action must be one of: open-health/);
    assert.equal(r[4], "Error: the arguments must be a JSON object.");
    const all = homeText(chat.home);
    assert.ok(!all.includes("delete_everything"), "an invented tool is not audited");
  } finally {
    await chat.close();
    await g.close();
  }
});

test("zenarch_suggest: one button per reply, a stream line, and it runs nothing", async () => {
  forgetNoTools();
  const g = await fakeGateway(scripted((res) => {
    toolPiece(res, 0, { id: "a", name: "zenarch_suggest", args: "{\"action\":\"open-health\"}" });
    toolPiece(res, 1, { id: "b", name: "zenarch_suggest", args: "{\"action\":\"restart\"}" });
  }, "Press the button."));
  const chat = await startChat(g.url);
  try {
    const lines = await chat.ask("is everything ok?");
    assert.deepEqual(lines.filter((l) => "action" in l), [{ action: "open-health" }]);
    const r = toolResults(g.posts[1]!);
    assert.match(r[0]!, /Nothing has run/);
    assert.match(r[1]!, /^Error: one button was already offered/);
    const order = lines.map((l) => Object.keys(l)[0]);
    assert.ok(order.indexOf("action") < order.indexOf("reply"));
    assert.equal(ACTIONS.length, 9);
  } finally {
    await chat.close();
    await g.close();
  }
});

test("a gateway without tools: HTTP 400 retries once without them and is remembered; 401, 429 and 5xx do not retry", async () => {
  forgetNoTools();
  const g = await fakeGateway((p, res) => {
    if (p.json["tools"] !== undefined) {
      res.writeHead(400, { "content-type": "application/json" });
      return void res.end("{}");
    }
    sse(res);
    text(res, "Plain answer.");
    done(res);
  });
  const chat = await startChat(g.url);
  try {
    assert.equal(((await chat.ask("one")).at(-1)!["reply"] as { text: string }).text, "Plain answer.");
    assert.deepEqual(g.posts.map((p) => p.json["tools"] !== undefined), [true, false]);
    await chat.ask("two");
    assert.deepEqual(g.posts.map((p) => p.json["tools"] !== undefined), [true, false, false], "remembered: no tools are sent again");
  } finally {
    await chat.close();
    await g.close();
  }
  for (const status of [404, 422, 501]) {
    forgetNoTools();
    const h = await fakeGateway((p, res) => {
      if (p.json["tools"] !== undefined) {
        res.writeHead(status);
        return void res.end();
      }
      sse(res);
      text(res, "ok");
      done(res);
    });
    const c = await startChat(h.url);
    try {
      assert.equal(((await c.ask("x")).at(-1)!["reply"] as { text: string }).text, "ok", String(status));
      assert.equal(h.posts.length, 2);
    } finally {
      await c.close();
      await h.close();
    }
  }
  for (const [status, code] of [[401, "key-refused"], [403, "key-refused"], [429, "quota"], [500, "gateway-error"], [503, "gateway-error"]] as const) {
    forgetNoTools();
    const h = await fakeGateway((_p, res) => {
      res.writeHead(status);
      res.end();
    });
    const c = await startChat(h.url);
    try {
      const last = (await c.ask("x")).at(-1)!;
      assert.equal(last["code"], code, String(status));
      assert.equal(h.posts.length, 1, `no retry on ${status}`);
      assert.ok(!JSON.stringify(last).includes(KEY));
    } finally {
      await c.close();
      await h.close();
    }
  }
});

test("a retry without tools that fails is not remembered", async () => {
  forgetNoTools();
  const g = await fakeGateway((_p, res) => {
    res.writeHead(400);
    res.end();
  });
  const chat = await startChat(g.url);
  try {
    assert.equal((await chat.ask("a")).at(-1)!["code"], "gateway-error");
    await chat.ask("b");
    assert.deepEqual(g.posts.map((p) => p.json["tools"] !== undefined), [true, false, true, false]);
  } finally {
    await chat.close();
    await g.close();
  }
});

test("the Stop works in the second round: no third request, and the next reply can start", async () => {
  forgetNoTools();
  const g = await fakeGateway((_p, res, n) => {
    sse(res);
    if (n === 1) {
      toolPiece(res, 0, { id: "a", name: "zenarch_agents", args: "{}" });
      return done(res);
    }
    if (n === 2) return void text(res, "second round talking"); // never finishes
    text(res, "fresh");
    done(res);
  });
  const chat = await startChat(g.url);
  try {
    const lines = await chat.ask("go", (l) => l["delta"] === "second round talking");
    assert.ok(!lines.some((l) => "reply" in l));
    await new Promise((r) => setTimeout(r, 300));
    assert.equal(g.posts.length, 2, "no final request without tools after the Stop");
    let again: Record<string, unknown>[] = [];
    for (let i = 0; i < 20; i++) {
      again = await chat.ask("again");
      if (again.at(-1)!["error"] === undefined || i === 19) break;
      await new Promise((r) => setTimeout(r, 100));
    }
    assert.equal((again.at(-1)!["reply"] as { text: string }).text, "fresh");
  } finally {
    await chat.close();
    await g.close();
  }
});

test("the Stop between tools: a signal aborted during a tool run ends with the stopped code", async () => {
  forgetNoTools();
  const ctl = new AbortController();
  const g = await fakeGateway(scripted((res) => toolPiece(res, 0, { id: "a", name: "slow", args: "{}" })));
  const home = mkdtempSync(path.join(tmpdir(), "zen-tools-"));
  const slow: AssistantTool = { spec: { type: "function", function: { name: "slow", description: "d", parameters: { type: "object" } } }, run: () => { ctl.abort(); return "x"; } };
  try {
    await assert.rejects(chatWithTools({ endpoint: g.url, model: "m", messages: [{ role: "user", content: "hi" }], tools: [slow], home, onDelta: () => undefined, signal: ctl.signal }), (e) => codeOf(e) === "stopped");
    assert.equal(g.posts.length, 1);
  } finally {
    rmSync(home, { recursive: true, force: true });
    await g.close();
  }
});

test("the gate holds a result: the model gets the placeholder and the hold is audited without the secret", async () => {
  forgetNoTools();
  const secret = ["AKIA", "IOSFODNN7", "EXAMPLE"].join("");
  const g = await fakeGateway(scripted((res) => toolPiece(res, 0, { id: "a", name: "leaky", args: "{}" })));
  const home = mkdtempSync(path.join(tmpdir(), "zen-tools-"));
  const leaky: AssistantTool = { spec: { type: "function", function: { name: "leaky", description: "d", parameters: { type: "object" } } }, run: () => `the key is ${secret} ok` };
  try {
    await chatWithTools({ endpoint: g.url, model: "m", messages: [{ role: "user", content: "hi" }], tools: [leaky], home, onDelta: () => undefined });
    assert.deepEqual(toolResults(g.posts[1]!), ["[held back: protected data]"]);
    const all = homeText(home);
    assert.ok(all.includes("send.held") && all.includes("local-model") && all.includes("leaky"));
    assert.ok(!all.includes(secret));
    assert.ok(!JSON.stringify(g.posts).includes(secret));
  } finally {
    rmSync(home, { recursive: true, force: true });
    await g.close();
  }
});

test("a tool that throws gives a short error with no detail; a ToolError gives its message", async () => {
  forgetNoTools();
  const g = await fakeGateway(scripted((res) => {
    toolPiece(res, 0, { id: "a", name: "boom", args: "{}" });
    toolPiece(res, 1, { id: "b", name: "polite", args: "{}" });
  }));
  const home = mkdtempSync(path.join(tmpdir(), "zen-tools-"));
  const mk = (name: string, run: () => string): AssistantTool => ({ spec: { type: "function", function: { name, description: "d", parameters: { type: "object" } } }, run });
  try {
    await chatWithTools({ endpoint: g.url, model: "m", messages: [{ role: "user", content: "hi" }], home, onDelta: () => undefined,
      tools: [mk("boom", () => { throw new Error("C:\\secret\\path"); }), mk("polite", () => { throw new ToolError("try again later"); })] });
    assert.deepEqual(toolResults(g.posts[1]!), ["Error: the tool failed.", "Error: try again later"]);
  } finally {
    rmSync(home, { recursive: true, force: true });
    await g.close();
  }
});

test("capResult: JSON stays valid within 6000 characters, other text is cut", () => {
  assert.equal(capResult("{\n  \"a\": 1\n}"), "{\"a\":1}");
  const list = JSON.stringify({ items: Array.from({ length: 2000 }, (_, i) => ({ id: i, note: "x".repeat(20) })), total: 2000 });
  const capped = capResult(list);
  assert.ok(capped.length <= MAX_RESULT);
  const parsed = JSON.parse(capped) as { cut: string; data: { items: unknown[]; total: number } };
  assert.equal(parsed.data.total, 2000);
  assert.ok(parsed.data.items.length > 0 && parsed.data.items.length < 2000);
  const long = "line\n".repeat(5000);
  const cut = capResult(long);
  assert.ok(cut.length <= MAX_RESULT && cut.endsWith("[cut]"));
  assert.equal(capResult("short text"), "short text");
  assert.equal(capResult(JSON.stringify({ s: "y".repeat(9000) })), JSON.stringify({ cut: "too long to show" }));
});

test("tool call pieces: a split name joins, a repeated name does not double, a missing id is made", async () => {
  const { ToolCallBuffer } = await import("../src/core/tool-calls.ts");
  const b = new ToolCallBuffer();
  b.addDelta([{ index: 0, id: "q", function: { name: "zenarch_", arguments: "{\"a\"" } }, { index: 1, function: { name: "x", arguments: "" } }]);
  b.addDelta([{ index: 0, function: { name: "agents", arguments: ":1}" } }, { index: 1, function: { name: "x" } }, { index: 2, function: { arguments: "{}" } }]);
  assert.deepEqual(b.calls(), [
    { id: "q", type: "function", function: { name: "zenarch_agents", arguments: "{\"a\":1}" } },
    { id: "call_1", type: "function", function: { name: "x", arguments: "" } },
  ]);
});

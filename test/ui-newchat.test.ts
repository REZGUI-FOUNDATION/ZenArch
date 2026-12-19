import assert from "node:assert/strict";
import { test } from "node:test";
import { getLocalChat, sendLocal } from "../ui/src/lib/assistant.ts";
import { draftKey } from "../ui/src/lib/composer.ts";
import {
  chatStartLine, folderBase, getLaunchInfo, isThreadId, launchChat, newSessionId, newThreadId, parseLaunchInfo, parseLaunchResult, parsePick,
  parseThreads, readThread, saveThread, sessionName, waitState, WAIT_MAX_MS,
} from "../ui/src/lib/newchat.ts";
import { parsePrefs } from "../ui/src/lib/prefs.ts";

const reply = (body: unknown, status = 200) => (async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

test("thread ids: 16 characters, valid, kept per browser", () => {
  const id = newThreadId(() => "123e4567-e89b-12d3-a456-426614174000");
  assert.equal(id, "123e4567e89b12d3");
  assert.equal(isThreadId(id), true);
  assert.equal(isThreadId("default"), true);
  assert.equal(isThreadId("../x"), false);
  assert.equal(isThreadId("ABCDEFGH12"), false);
  assert.equal(isThreadId(7), false);
  const mem = new Map<string, string>();
  const s = { getItem: (k: string) => mem.get(k) ?? null, setItem: (k: string, v: string) => void mem.set(k, v) };
  assert.equal(readThread(s), "default");
  saveThread(id, s);
  assert.equal(readThread(s), id);
  mem.set("zenarch.thread", "bad id");
  assert.equal(readThread(s), "default");
});

test("thread list: shape checked, bad entries dropped, newest first", () => {
  const t = (id: string, at: string) => ({ id, title: "hi", at, count: 2 });
  const got = parseThreads({ threads: [t("aaaaaaaa", "2026-12-13T10:00:00Z"), { id: "no" }, t("bbbbbbbb", "2026-12-14T10:00:00Z")] });
  assert.deepEqual(got?.map((x) => x.id), ["bbbbbbbb", "aaaaaaaa"]);
  assert.equal(parseThreads({}), undefined);
  assert.equal(parseThreads(null), undefined);
});

test("launch answers are checked for shape", () => {
  const info = { folders: ["C:\\a"], terminal: "wt", command: "claude" };
  assert.deepEqual(parseLaunchInfo(info), info);
  assert.equal(parseLaunchInfo({ ...info, terminal: null })?.terminal, null);
  assert.equal(parseLaunchInfo({ ...info, terminal: "bash" }), undefined);
  assert.equal(parseLaunchInfo({ folders: [1], terminal: null, command: "" }), undefined);
  assert.deepEqual(parseLaunchResult({ ok: true, terminal: "wt", startedAt: "x" }), { ok: true, terminal: "wt", minimized: false });
  assert.deepEqual(parseLaunchResult({ ok: true, terminal: "wt", minimized: true }), { ok: true, terminal: "wt", minimized: true });
  assert.deepEqual(parseLaunchResult({ ok: false, advanced: true, channel: "server" }), { ok: false, advanced: true });
  assert.deepEqual(parseLaunchResult({ ok: false, copy: "claude" }), { ok: false, copy: "claude" });
  assert.equal(parseLaunchResult({ ok: false }), undefined);
  assert.deepEqual(parsePick({ cancelled: true }), { cancelled: true });
  assert.deepEqual(parsePick({ folder: "/a", folders: ["/a"] }), { cancelled: false, folder: "/a", folders: ["/a"] });
  assert.equal(parsePick({ folder: "/a" }), undefined);
});

test("launch sends an index, never a path; errors keep the server's words", async () => {
  let body = "";
  const f = (async (_u: string, init?: RequestInit) => { body = String(init?.body); return new Response('{"ok":true,"terminal":"wt"}'); }) as unknown as typeof fetch;
  assert.equal((await launchChat(1, f)).ok, true);
  assert.deepEqual(JSON.parse(body), { folder: 1 });
  const bad = await launchChat(0, reply({ error: "pick a folder first" }, 400));
  assert.deepEqual(bad, { ok: false, error: "pick a folder first" });
  assert.equal((await getLaunchInfo(reply({ nope: 1 }))).ok, false);
});

test("a new session is the first live id that was not there before", () => {
  assert.equal(newSessionId(new Set(["a", "b"]), ["a", "b"]), undefined);
  assert.equal(newSessionId(new Set(["a"]), ["a", "c", "d"]), "c");
  assert.equal(newSessionId(new Set(), []), undefined);
});

test("waiting stops after three minutes", () => {
  assert.equal(waitState(0, WAIT_MAX_MS - 1), "waiting");
  assert.equal(waitState(0, WAIT_MAX_MS), "timeout");
});

test("session names fall back to the folder, then to nothing", () => {
  const names = new Map([["s1", "Lab"]]);
  assert.equal(sessionName("s1", names, null), "Lab");
  assert.equal(sessionName("s2", names, "C:\\work\\proj\\"), "proj");
  assert.equal(sessionName("s2", names, "/home/me/app"), "app");
  assert.equal(sessionName("s2", names, null), null);
  assert.equal(folderBase("/"), "");
});

test("chat start line follows the platform", () => {
  assert.match(chatStartLine("Mozilla/5.0 (Windows NT 10.0)"), /^\$env:ZENARCH_CHAT/);
  assert.match(chatStartLine("Mozilla/5.0 (X11; Linux)"), /^ZENARCH_CHAT=1 claude/);
});

test("threads reach the local chat calls and the draft keys", async () => {
  const urls: string[] = [];
  const f = (async (u: string, init?: RequestInit) => { urls.push(`${u} ${init?.body ?? ""}`); return new Response(JSON.stringify({ enabled: true, model: "m", messages: [] })); }) as unknown as typeof fetch;
  await getLocalChat(f);
  await getLocalChat(f, "abc12345");
  await sendLocal("hi", () => undefined, f, undefined, [], "abc12345");
  assert.equal(urls[0], "/api/chat/local ");
  assert.equal(urls[1], "/api/chat/local?thread=abc12345 ");
  assert.match(urls[2] ?? "", /"thread":"abc12345"/);
  assert.equal(draftKey("local"), "local");
  assert.equal(draftKey({ thread: "abc12345" }), "local:abc12345");
});

test("the one-time launch notice is a remembered preference", () => {
  assert.equal(parsePrefs(`{"launchNoticeSeen":true}`).launchNoticeSeen, true);
  assert.equal(parsePrefs(`{"launchNoticeSeen":"yes"}`).launchNoticeSeen, undefined);
});

test("New chat never opens a terminal by default; the channel launch is advanced and only while channels are in use (P6-163)", async () => {
  const { newChatPlan } = await import("../ui/src/lib/newchat.ts");
  assert.deepEqual(newChatPlan({ target: "claude", picked: undefined, liveChannels: 0 }), { leaveSession: false, advancedLaunch: false });
  assert.deepEqual(newChatPlan({ target: "claude", picked: "s1", liveChannels: 1 }), { leaveSession: true, advancedLaunch: true });
  assert.deepEqual(newChatPlan({ target: "claude", picked: undefined, liveChannels: 2 }), { leaveSession: false, advancedLaunch: true });
  assert.deepEqual(newChatPlan({ target: "local", picked: "s1", liveChannels: 3 }), { leaveSession: false, advancedLaunch: false });
});

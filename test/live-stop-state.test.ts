// Task P6-123: the stop and the mode come with the live stream, to every page at once; with no stream they are not known.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { halt, resume } from "../src/core/halt.ts";
import { PairingCodes, pairPhone } from "../src/core/phones.ts";
import { savePolicy } from "../src/core/policy-store.ts";
import { startServer } from "../src/server/http.ts";
import { PHONE_COOKIE, phoneHost, startPhoneListener } from "../src/server/phone-listener.ts";
import { phoneRoutes } from "../src/server/serve.ts";
import { createStream } from "../src/server/sse.ts";
import { controlShown, offStream, parseControl, parseControlText } from "../ui/src/lib/control.ts";
import { INITIAL, reduce } from "../ui/src/lib/stream.ts";
import type { LiveEvent } from "../ui/src/lib/stream.ts";

const human = { kind: "human" } as const;
const ADDRESS = "192.168.1.20";

/** Listens to one stream: `last()` is the newest state, `until` waits for one. */
function listen(port: number, headers: Record<string, string>) {
  let text = "";
  const states = () => [...text.matchAll(/^event: state\ndata: (.*)$/gm)].map((m) => JSON.parse(m[1]!) as Record<string, unknown>);
  const req = request({ host: "127.0.0.1", port, path: "/api/stream", headers }, (res) => res.on("data", (c: Buffer) => (text += c.toString())));
  req.on("error", () => undefined);
  req.end();
  const until = async (want: Record<string, unknown>): Promise<void> => {
    const end = Date.now() + 10_000;
    const same = () => { const s = states().at(-1); return s !== undefined && Object.entries(want).every(([k, v]) => s[k] === v); };
    while (!same()) {
      if (Date.now() > end) assert.fail(`no ${JSON.stringify(want)}, last ${JSON.stringify(states().at(-1))}`);
      await new Promise((r) => setTimeout(r, 10));
    }
  };
  return { text: () => text, states, until, close: () => req.destroy() };
}

describe("the state event of the live stream (P6-123)", () => {
  it("tells every open page, on the PC and on a phone, whoever stopped; the phone is never told the mode", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-state-"));
    const codes = new PairingCodes();
    const { token } = pairPhone(home, codes, { code: codes.create(home, human).code, name: "p" });
    const stream = createStream(home, { pollMs: 100, pingMs: 60_000 });
    const pc = await startServer({ home, port: 0, token: "t", routes: [stream.route] });
    const phone = await startPhoneListener({ home, address: ADDRESS, port: 0, bind: "127.0.0.1", routes: phoneRoutes(home, path.join(home, "no-ui"), stream.route) });
    const pcHeaders = { host: `127.0.0.1:${pc.port}`, "x-zenarch-token": "t" };
    const pages = [listen(pc.port, pcHeaders), listen(pc.port, pcHeaders)];
    const mobile = listen(phone.port, { host: phoneHost(ADDRESS, phone.port), cookie: `${PHONE_COOKIE}=${token}` });
    const all = [...pages, mobile];
    try {
      await Promise.all(all.map((p) => p.until({ halted: false })));
      assert.ok(pages[0]!.text().indexOf("event: state") < pages[0]!.text().indexOf("event: sitrep"), "the stop comes before the report");
      halt(home, { kind: "agent", id: "a1" }); // the core call of the command line and of an agent, not a route of this server
      await Promise.all(all.map((p) => p.until({ halted: true })));
      resume(home, human);
      await Promise.all([...pages.map((p) => p.until({ halted: false, godmode: false })), mobile.until({ halted: false })]);
      savePolicy(home, human, { godmode: true });
      await Promise.all(pages.map((p) => p.until({ halted: false, godmode: true })));
      savePolicy(home, human, { godmode: false });
      await Promise.all(pages.map((p) => p.until({ godmode: false })));
      assert.ok(mobile.states().every((s) => s["resumeOnPc"] === true && !("godmode" in s)));

      writeFileSync(path.join(home, "control", "policy.json"), "{ broken");
      await Promise.all(pages.map((p) => p.until({ halted: false, godmode: null })));
      writeFileSync(path.join(home, "control", "halt.json"), "{ broken");
      await Promise.all(all.map((p) => p.until({ halted: true }))); // a damaged stop counts as stopped
    } finally {
      for (const p of all) p.close();
      stream.close();
      await pc.close();
      await phone.close();
    }
  });

  it("says it again with each ping, so a missed event heals", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-state-ping-"));
    mkdirSync(path.join(home, "control"), { recursive: true });
    const stream = createStream(home, { pollMs: 60_000, pingMs: 50 });
    const pc = await startServer({ home, port: 0, token: "t", routes: [stream.route] });
    const page = listen(pc.port, { host: `127.0.0.1:${pc.port}`, "x-zenarch-token": "t" });
    try {
      const end = Date.now() + 10_000;
      while (page.states().length < 3 && Date.now() < end) await new Promise((r) => setTimeout(r, 10));
      assert.ok(page.states().length >= 3);
    } finally {
      page.close();
      stream.close();
      await pc.close();
    }
  });
});

describe("what the page knows (P6-123)", () => {
  const run = (...events: LiveEvent[]) => events.reduce(reduce, INITIAL).control;
  const open: LiveEvent = { type: "open" };
  const said = (halted: boolean, godmode = true): LiveEvent => ({ type: "control", control: { halted, godmode } });
  const lost: LiveEvent = { type: "error", at: 1 };
  const read = (halted?: boolean): LiveEvent => ({ type: "read", control: halted === undefined ? {} : { halted } });

  it("only sound fields count; null, odd or broken text is not known", () => {
    assert.deepEqual(parseControl({ halted: true, godmode: false, resumeOnPc: true, by: "x" }), { halted: true, godmode: false, resumeOnPc: true });
    for (const bad of ['{"halted":null,"godmode":null}', '{"halted":"true"}', "null", "{", ""]) assert.deepEqual(parseControlText(bad), {}, bad);
  });

  it("\"not stopped\" comes only from the open stream: a loss, a waiting page or a read makes it not known", () => {
    assert.deepEqual(run(open, said(false)), { halted: false, godmode: true });
    assert.deepEqual(run(open, said(false), lost), {});
    assert.deepEqual(run(open, said(false), lost, read(false)), {}, "a read beside the stream is old at once");
    assert.deepEqual(run(open, said(false), lost, read(true)), { halted: true });
    assert.deepEqual(run(open, said(false), lost, read(true), lost), { halted: true }, "a refused stream after the read takes nothing back");
    assert.deepEqual(run(open, said(true), lost, read(true), read()), {}, "nobody answers: not known, not stopped for ever");
    assert.deepEqual(run(open, said(false), { type: "denied" }), {});
    assert.deepEqual(run(open, said(false), lost, open, said(true)), { halted: true, godmode: true });
  });

  it("while the stream is open a slow read never wins over it", () => {
    assert.deepEqual(run(open, said(true), read(false)), { halted: true, godmode: true });
    assert.deepEqual(run(open, said(false), read(true)), { halted: false, godmode: true });
  });

  it("the answer to a button shows at once; without the stream only a stop does", () => {
    assert.deepEqual(run(open, said(false), { type: "answer", control: { halted: true } }), { halted: true, godmode: true });
    assert.deepEqual(run(open, said(false), lost, { type: "answer", control: { halted: true } }), { halted: true });
    assert.deepEqual(run(open, said(true), lost, { type: "answer", control: { halted: false, godmode: false } }), {});
  });

  it("a page with nothing yet says nothing for a moment, then that it does not know", () => {
    assert.equal(run(), undefined);
    assert.deepEqual(run({ type: "still" }), {});
    assert.deepEqual(run(open, said(false), { type: "still" }), { halted: false, godmode: true });
  });

  it("a phone stays a phone through a loss", () => {
    assert.deepEqual(offStream({}, { halted: false, resumeOnPc: true }), { resumeOnPc: true });
    assert.deepEqual(run(open, { type: "control", control: { halted: false, resumeOnPc: true } }, lost, read(true)), { halted: true, resumeOnPc: true });
  });
});

it("the first seconds of a page show a placeholder, never \"not known\" (audit section 3)", () => {
  assert.equal(controlShown(undefined, true, "godmode"), "loading");
  assert.equal(controlShown({}, true, "halted"), "loading", "the page waits for its first stream: nothing was lost");
  assert.equal(controlShown({}, false, "halted"), "unknown", "after a loss the screen says not known");
  assert.equal(controlShown({ halted: false, godmode: true }, true, "godmode"), "known");
  assert.equal(controlShown({ halted: true }, false, "halted"), "known");
});

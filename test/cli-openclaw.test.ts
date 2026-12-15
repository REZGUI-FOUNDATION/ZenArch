// Task P5-048: the OpenClaw adapter is opt-in (--openclaw <loopback ws://>), and its token is set from
// standard input, never from the command line.
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { Readable } from "node:stream";
import { describe, it } from "node:test";

import { readGatewaySecret } from "../src/adapters/openclaw/secret.ts";
import { runOpenClaw } from "../src/cli/openclaw.ts";
import { runServe } from "../src/cli/serve.ts";

function io() {
  const out: string[] = [];
  const err: string[] = [];
  return { out, err, io: { out: (s: string) => void out.push(s), err: (s: string) => void err.push(s) } };
}

describe("zenarch openclaw (P5-048)", () => {
  it("reads the token from standard input, removes it, refuses a token on the command line", async () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-cli-oc-"));
    const a = io();
    assert.equal(await runOpenClaw(["secret"], a.io, Readable.from(["zen-test-tok-9\nrest"]), home), 0);
    assert.equal(readGatewaySecret(home), "zen-test-tok-9");
    assert.equal(a.out.join("\n").includes("zen-test-tok-9"), false, "never echoed");
    const audit = readdirSync(path.join(home, "audit")).map((f) => readFileSync(path.join(home, "audit", f), "utf8")).join("");
    assert.equal(audit.includes("zen-test-tok-9"), false);
    assert.equal(await runOpenClaw(["secret", "zen-test-tok-9"], io().io, Readable.from([""]), home), 2);
    assert.equal(await runOpenClaw(["secret"], io().io, Readable.from(["\n"]), home), 1, "an empty token is refused");
    assert.equal(await runOpenClaw(["secret", "--remove"], io().io, Readable.from([""]), home), 0);
    assert.equal(readGatewaySecret(home), undefined);
  });

  it("serve refuses an OpenClaw address off this PC before starting", async () => {
    const b = io();
    assert.equal(await runServe(["--openclaw", "ws://192.168.1.4:18789"], b.io), 2);
    assert.match(b.err.join("\n"), /--openclaw: loopback only/);
  });
});

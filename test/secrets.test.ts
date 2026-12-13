import assert from "node:assert/strict";
import { test, describe } from "node:test";

import { isSecretKey, redact, redactDeep } from "../src/sensors/secrets.mjs";

// Every secret is built at run time from pieces, so no secret-looking literal is committed
// (gitleaks in CI and GitHub push protection would otherwise flag this file).
const a = (n: number) => "a1B2c3D4e5".repeat(Math.ceil(n / 10)).slice(0, n);
const up = (n: number) => "Q7W8E9R1T2".repeat(Math.ceil(n / 10)).slice(0, n);
const pem = (kind: string) =>
  ["-----" + "BEGIN " + kind + "-----", a(64), a(64), "-----" + "END " + kind + "-----"].join("\n");

// [type, secret]. Each secret is fully replaced and its type counted.
const SECRETS: Array<[string, string]> = [
  ["anthropic-key", "sk-" + "ant-" + "api03-" + a(60)],
  ["openai-key", "sk-" + a(48)],
  ["openai-key", "sk-" + "proj-" + a(50) + "_" + a(20)],
  ["github-token", "gh" + "p_" + a(36)],
  ["github-token", "gh" + "o_" + a(36)],
  ["github-token", "github" + "_pat_" + a(22) + "_" + a(40)],
  ["aws-access-key-id", "AK" + "IA" + up(16)],
  ["aws-access-key-id", "AS" + "IA" + up(16)],
  ["slack-token", "xo" + "xb-" + "1234567890-" + a(24)],
  ["slack-token", "xa" + "pp-" + "1-A" + up(10) + "-" + a(30)],
  ["google-api-key", "AI" + "za" + a(35)],
  ["stripe-key", "sk" + "_live_" + a(24)],
  ["stripe-key", "rk" + "_test_" + a(24)],
  ["npm-token", "np" + "m_" + a(36)],
  ["jwt", "ey" + "J" + a(20) + ".ey" + "J" + a(30) + "." + a(43)],
  ["private-key", pem("RSA PRIVATE KEY")],
  ["private-key", pem("PRIVATE KEY")],
  ["private-key", pem("OPENSSH PRIVATE KEY")],
  ["private-key", "-----" + "BEGIN PRIVATE KEY-----\n" + a(80) + "\n(cut off, no end line)"],
  ["bearer-token", "Bearer " + a(40)],
  ["basic-auth", "Authorization: Basic " + "dXNlcjpw" + a(12)],
  ["url-credentials", "https://" + "deploy" + ":" + a(16) + "@example.org/repo.git"],
  ["password", "pass" + "word=" + a(12)],
  ["password", '{"pass' + 'word": "' + a(12) + '"}'],
  ["password", "API_" + "KEY: '" + a(20) + "'"],
  ["password", "client" + "_secret=" + a(30)],
];

describe("secrets scanner", () => {
  for (const [type, secret] of SECRETS) {
    test(`redacts ${type} (${secret.length} chars)`, () => {
      const { text, found } = redact(`before ${secret} after`);
      const core = secret.replace(/^[^:=]*[:=]\s*["']?/, "").replace(/["'}]+$/, "");
      assert.ok(!text.includes(core), `secret still present: ${text.slice(0, 80)}`);
      assert.ok((found[type] ?? 0) >= 1, `type ${type} not counted: ${JSON.stringify(found)}`);
      assert.match(text, /^before /);
      assert.match(text, / after$/);
    });
  }

  test("100% of the table is redacted when joined in one text", () => {
    const all = SECRETS.map(([, s]) => s).join("\n");
    const { text } = redact(all);
    for (const [, secret] of SECRETS) {
      const core = secret.replace(/^[^:=]*[:=]\s*["']?/, "").replace(/["'}]+$/, "");
      assert.ok(!text.includes(core));
    }
    assert.ok(!/[A-Za-z0-9]{40,}/.test(text), "a long token-like run survived");
  });

  test("a URL keeps its scheme and host", () => {
    const { text } = redact("clone https://" + "bob:" + a(12) + "@git.example.org/x.git now");
    assert.equal(text, "clone https://[REDACTED:url-credentials]@git.example.org/x.git now");
  });

  test("Bearer keeps its word", () => {
    assert.equal(redact("Authorization: Bearer " + a(30)).text, "Authorization: Bearer [REDACTED:bearer-token]");
  });

  test("normal text is left unchanged", () => {
    const normal = [
      "9fceb02d0ae598e95dc970b74767f19372d61af8",
      "123e4567-e89b-12d3-a456-426614174000",
      "The bearer of bad news said Bearer bonds are a thing.",
      "We risk-assess this task-list-for-the-quarter-planning-meeting-notes carefully.",
      "https://example.org:8080/path?q=1 and http://localhost:3000/",
      "Please reset your password in the settings page.",
      "SHA256 e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855",
      "const maxTokens = 4096; // keep it short",
      "AKIA is a prefix, and sk- is too.",
    ];
    for (const line of normal) {
      const { text, found } = redact(line);
      assert.equal(text, line);
      assert.deepEqual(found, {});
    }
  });

  test("a long hostile input stays fast", () => {
    const hostile = "-----" + "BEGIN PRIVATE KEY-----" + "A".repeat(200_000) + "eyJ" + "a".repeat(100_000) + "Bearer " + "=".repeat(100_000);
    const start = performance.now();
    redact(hostile);
    assert.ok(performance.now() - start < 1500, "redact took too long");
  });

  test("redactDeep walks a hook-like payload and does not change the input", () => {
    const key = "sk-" + "ant-" + a(40);
    const payload = {
      session_id: "s1",
      tool_name: "Bash",
      tool_input: { command: `curl -H "Authorization: Bearer ${a(30)}" https://x.example` },
      tool_response: { stdout: [`export KEY=${key}`, "ok"], exit: 0 },
      env: { API_KEY: a(20), password: a(10), cookie: { a: a(8) }, max_tokens: 100, token: "" },
    };
    const before = JSON.stringify(payload);
    const { value, found } = redactDeep(payload);
    assert.equal(JSON.stringify(payload), before);
    const out = JSON.stringify(value);
    assert.ok(!out.includes(key));
    assert.ok(!out.includes(a(30)));
    assert.ok(!out.includes(a(20)) && !out.includes(a(10)) && !out.includes(a(8)));
    assert.deepEqual((value as typeof payload).env, {
      API_KEY: "[REDACTED:secret-field]",
      password: "[REDACTED:secret-field]",
      cookie: "[REDACTED:secret-field]",
      max_tokens: 100,
      token: "",
    });
    assert.equal(found["secret-field"], 3);
    assert.equal(found["anthropic-key"], 1);
    assert.equal(found["bearer-token"], 1);
    assert.equal((value as typeof payload).session_id, "s1");
  });

  test("redactDeep survives cycles and keeps non-string values", () => {
    const loop: Record<string, unknown> = { n: 1, ok: true, nothing: null };
    loop["self"] = loop;
    const { value } = redactDeep(loop) as { value: Record<string, unknown> };
    assert.equal(value["n"], 1);
    assert.equal(value["ok"], true);
    assert.equal(value["nothing"], null);
    assert.equal(value["self"], "[TRUNCATED]");
  });

  test("isSecretKey", () => {
    for (const k of ["password", "API_KEY", "apiKey", "access_token", "Authorization", "Set-Cookie", "client-secret"]) {
      assert.ok(isSecretKey(k), k);
    }
    for (const k of ["max_tokens", "tokenizer", "session_id", "command", "keyboard"]) assert.ok(!isSecretKey(k), k);
  });

  test("review fixes (PR #33)", () => {
    const begin = "-----BEGIN " + "PRIVATE KEY-----\n";
    const longKey = begin + up(13000);
    const out = redact("before " + longKey).text;
    assert.equal(out, "before [REDACTED:private-key]");

    const url = "https://example.org:8080?q=user@example.net/x";
    assert.equal(redact(url).text, url);

    const header = "Authorization: Bearer " + "abcdefghijklmnop".repeat(2);
    assert.equal(redact(header).text, "Authorization: Bearer [REDACTED:bearer-token]");

    const tail = "second" + "-part";
    const json = JSON.stringify({ password: 'first"' + tail });
    assert.ok(!redact(json).text.includes(tail));

    const pw = "six" + "letters";
    assert.equal((redactDeep({ pwd: pw }).value as { pwd: string }).pwd, "[REDACTED:secret-field]");
    assert.ok(!redact("pwd=" + pw).text.includes(pw));

    const copy = redactDeep(JSON.parse('{"__proto__":{"visible":1},"n":2}')).value as Record<string, unknown>;
    assert.ok(Object.hasOwn(copy, "__proto__"));
    assert.equal(Object.getPrototypeOf(copy), Object.prototype);
    assert.equal(JSON.stringify(copy), '{"__proto__":{"visible":1},"n":2}');
  });
});

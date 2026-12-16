// Task P6-015: HTTPS on the phone listener with a certificate and key the user already has.
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { request } from "node:https";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { PHONE_REASONS, readPhoneSettings, setPhoneSettings, tlsProblem } from "../src/core/phone.ts";
import { phoneCookie, phoneHost, phoneRefusal, startPhoneListener } from "../src/server/phone-listener.ts";

const ADDRESS = "192.168.1.20";
const human = { kind: "human" } as const;
const at = (min: number) => new Date(Date.UTC(2026, 11, 15, 12, min));

/** A throwaway self-signed pair made by openssl at test time; nothing is kept in the repository. */
function testPair(dir: string): { cert: string; key: string } | undefined {
  const cert = path.join(dir, "cert.pem");
  const key = path.join(dir, "key.pem");
  const r = spawnSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-days", "1", "-subj", `/CN=${ADDRESS}`, "-keyout", key, "-out", cert], { stdio: "ignore" });
  return r.status === 0 ? { cert, key } : undefined;
}

describe("phone listener over https (P6-015)", () => {
  it("keeps two absolute paths, both or neither, for the human only", () => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-phone-tls-"));
    const pair = testPair(home);
    assert.match(tlsProblem("cert.pem", "key.pem")!, /full file paths/);
    assert.match(tlsProblem(path.join(home, "a.pem"), undefined)!, /both/);
    assert.match(tlsProblem(path.join(home, "a.pem"), path.join(home, "b.pem"))!, /not there/);
    assert.equal(tlsProblem(null, null), undefined);
    if (pair === undefined) return;
    writeFileSync(path.join(home, "other.pem"), "not a certificate, and a line that must not be repeated");
    assert.equal(tlsProblem(pair.cert, path.join(home, "other.pem")), PHONE_REASONS["tls-pair"]);
    assert.equal(tlsProblem(pair.key, pair.cert), PHONE_REASONS["tls-pair"], "swapped");
    assert.equal(tlsProblem(home, pair.key), PHONE_REASONS["tls-pair"], "a folder");
    assert.equal(tlsProblem(pair.cert, pair.key), undefined);
    assert.throws(() => setPhoneSettings(home, { kind: "agent", id: "x" }, pair, [ADDRESS], at(0)), /only the human/);
    setPhoneSettings(home, human, pair, [ADDRESS], at(1));
    assert.deepEqual([readPhoneSettings(home).cert, readPhoneSettings(home).key], [pair.cert, pair.key]);
    setPhoneSettings(home, human, { port: 3702 }, [ADDRESS], at(2));
    assert.equal(readPhoneSettings(home).cert, pair.cert, "kept when omitted");
    setPhoneSettings(home, human, { cert: null, key: null }, [ADDRESS], at(3));
    assert.equal(readPhoneSettings(home).cert, undefined);
  });

  it("answers over https with the saved pair, expects https Origins, and marks the cookie Secure", async (t) => {
    const home = mkdtempSync(path.join(tmpdir(), "zen-phone-tls-"));
    const pair = testPair(home);
    if (pair === undefined) return t.skip("openssl is not available");
    setPhoneSettings(home, human, pair, [ADDRESS], at(0));
    const listener = await startPhoneListener({ home, address: ADDRESS, port: 0, bind: "127.0.0.1", routes: [] });
    const host = phoneHost(ADDRESS, listener.port);
    try {
      assert.equal(listener.secure, true);
      const status = await new Promise<number>((resolve, reject) => {
        const req = request({ host: "127.0.0.1", port: listener.port, path: "/api/x", headers: { host }, ca: readFileSync(pair.cert), checkServerIdentity: () => undefined }, (res) => {
          res.resume();
          resolve(res.statusCode ?? 0);
        });
        req.on("error", reject);
        req.end();
      });
      assert.equal(status, 401, "https works; no phone cookie, so not signed in");
    } finally {
      await listener.close();
    }
    assert.equal(phoneRefusal({ method: "GET", host, origin: `https://${host}` }, ADDRESS, listener.port, "/", true), undefined);
    assert.equal(phoneRefusal({ method: "GET", host, origin: `http://${host}` }, ADDRESS, listener.port, "/", true), 403);
    assert.match(phoneCookie("t", true), /; Secure$/);
    assert.doesNotMatch(phoneCookie("t", false), /Secure/);
  });
});

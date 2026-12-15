// Records a redacted OpenClaw fixture (task P5-021): node scripts/openclaw-fixture.mjs [ws://127.0.0.1:PORT] > file.json
// Loopback only and read-only: it asks for `operator.read` and calls `sessions.list` and `agents.list`.
// The gateway requires every client to sign its connect challenge with an Ed25519 device key, even with
// auth "none" (OpenClaw 2026.12.12, docs/gateway/protocol/auth.md and handshake.md, read 15/12/2026).
// This script makes a new key for each run and keeps it nowhere; the gateway pairs it automatically on
// loopback, so each run leaves one paired-device record there. The home folder is replaced by /home/user.
import crypto from "node:crypto";
import os from "node:os";

const url = process.argv[2] ?? "ws://127.0.0.1:18789";
const host = new URL(url).hostname;
if (!["127.0.0.1", "localhost", "[::1]"].includes(host)) fail(`loopback only, not ${host}`);

const { publicKey, privateKey } = crypto.generateKeyPairSync("ed25519");
const rawKey = publicKey.export({ format: "jwk" }).x;
const deviceId = crypto.createHash("sha256").update(Buffer.from(rawKey, "base64url")).digest("hex");
const client = { id: "cli", version: "0.1.0", platform: process.platform, mode: "cli" };
const role = "operator";
const scopes = ["operator.read"];
const calls = ["sessions.list", "agents.list"];
const answers = {};

const ws = new WebSocket(url);
const timer = setTimeout(() => fail("no answer in 20 s"), 20_000);
ws.onerror = () => fail("cannot connect");
ws.onmessage = (event) => {
  const frame = JSON.parse(String(event.data));
  if (frame.type === "event" && frame.event === "connect.challenge") {
    const { nonce, ts } = frame.payload;
    // Signature payload v3: fields joined by "|", platform and device family in lower case.
    const signed = ["v3", deviceId, client.id, client.mode, role, scopes.join(","), String(ts), "", nonce, process.platform.toLowerCase(), ""].join("|");
    const signature = crypto.sign(null, Buffer.from(signed), privateKey).toString("base64url");
    const device = { id: deviceId, publicKey: rawKey, signature, signedAt: ts, nonce };
    ws.send(JSON.stringify({ type: "req", id: "connect", method: "connect", params: { minProtocol: 4, maxProtocol: 4, client, role, scopes, caps: [], commands: [], permissions: {}, device } }));
  } else if (frame.type === "res" && frame.id === "connect") {
    if (!frame.ok) fail(`connect refused: ${frame.error?.code} ${frame.error?.message}`);
    for (const method of calls) ws.send(JSON.stringify({ type: "req", id: method, method, params: {} }));
  } else if (frame.type === "res" && calls.includes(frame.id)) {
    if (!frame.ok) fail(`${frame.id} refused: ${frame.error?.code}`);
    answers[frame.id] = frame.payload;
    if (Object.keys(answers).length === calls.length) done();
  }
};

function done() {
  clearTimeout(timer);
  ws.close();
  const recorded = `recorded ${new Date().toISOString().slice(0, 10)} from ${url}; paths redacted`;
  const text = JSON.stringify({ recorded, ...answers }, null, 1).split(os.homedir()).join("/home/user");
  process.stdout.write(text + "\n");
}

function fail(why) {
  process.stderr.write(`openclaw-fixture: ${why}\n`);
  process.exit(1);
}

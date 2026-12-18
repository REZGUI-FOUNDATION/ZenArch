// Audit 1.3: the server log never holds the sign-in token. The background server writes its output to the log, so it
// prints the start address without the token; tokens an older version left there are hidden when the log is opened.
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { closeSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { test } from "node:test";
import { shownUrl } from "../src/cli/serve.ts";
import { hideTokens, logFile, openLog } from "../src/cli/server-log.ts";

const TOKEN = "AbCdEfGhIjKlMnOpQrStUvWxYz0123456789-_abcd";

test("the start address keeps its token on a terminal only", () => {
  const url = `http://127.0.0.1:3715/?token=${TOKEN}`;
  assert.equal(shownUrl(url, true), url);
  const shown = shownUrl(url, false);
  assert.ok(!shown.includes(TOKEN));
  assert.match(shown, /^http:\/\/127\.0\.0\.1:3715\/\?token=\[REDACTED\]/);
  assert.match(shown, /run "zenarch"/);
  assert.equal(hideTokens(hideTokens(url)), hideTokens(url));
});

test("opening the log hides the tokens an older version wrote, in the log and its older copy", () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-logtok-"));
  try {
    mkdirSync(path.join(home, "logs"));
    writeFileSync(logFile(home), `ZenArch is running. Open this once:\n  http://127.0.0.1:3700/?token=${TOKEN}\nother line\n`);
    writeFileSync(`${logFile(home)}.1`, `x http://127.0.0.1:3700/?token=${TOKEN}&a=1\n`);
    closeSync(openLog(home));
    const now = readFileSync(logFile(home), "utf8");
    assert.ok(!now.includes(TOKEN));
    assert.match(now, /\?token=\[REDACTED\]\nother line\n$/);
    assert.equal(readFileSync(`${logFile(home)}.1`, "utf8"), "x http://127.0.0.1:3700/?token=[REDACTED]&a=1\n");
  } finally {
    rmSync(home, { recursive: true, force: true });
  }
});

test("a server whose output goes to the log never writes its token there", { timeout: 60_000 }, async () => {
  const home = mkdtempSync(path.join(tmpdir(), "zen-logtok-"));
  const fd = openLog(home);
  const cli = path.join(import.meta.dirname, "..", "src", "cli", "zenarch.ts");
  // As the background start does: no terminal, stdout and stderr into the log. Port 0: a free port, never 3700.
  const child = spawn(process.execPath, [cli, "serve", "--port", "0", "--no-paperclip", "--no-plugins", "--no-guardian"], { env: { ...process.env, ZENARCH_HOME: home }, stdio: ["ignore", fd, fd], windowsHide: true });
  closeSync(fd);
  try {
    const serverFile = path.join(home, "server.json");
    let log = "";
    for (let i = 0; i < 200 && !(existsSync(serverFile) && log.includes("Press Ctrl+C")); i++) {
      await sleep(150);
      log = readFileSync(logFile(home), "utf8");
    }
    assert.match(log, /ZenArch is running/);
    const token = (JSON.parse(readFileSync(serverFile, "utf8")) as { token: string }).token;
    assert.ok(token.length >= 32);
    assert.ok(!log.includes(token), "the log holds the token");
    assert.match(log, /\?token=\[REDACTED\]/);
  } finally {
    child.kill();
    await new Promise((r) => (child.exitCode !== null ? r(undefined) : child.once("exit", r)));
    rmSync(home, { recursive: true, force: true });
  }
});

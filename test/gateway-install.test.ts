// Installed but off: the install signs of a gateway (gateway-install.ts) and the detect answer that carries them.
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { appFileOf, findInstalls, INSTALL_SIGNS } from "../src/core/gateway-install.ts";
import { startServer } from "../src/server/http.ts";
import { detectRoute } from "../src/server/detect-route.ts";

const dirs: string[] = [];
after(() => { for (const d of dirs) rmSync(d, { recursive: true, force: true }); });
const temp = (): string => {
  const d = mkdtempSync(path.join(tmpdir(), "zen-install-"));
  dirs.push(d);
  return d;
};
const file = (base: string, ...parts: string[]): void => {
  mkdirSync(path.dirname(path.join(base, ...parts)), { recursive: true });
  writeFileSync(path.join(base, ...parts), "x");
};

test("the app file, the data folder, both or neither decide what is installed", () => {
  const local = temp();
  const roaming = temp();
  const env = { LOCALAPPDATA: local, APPDATA: roaming };
  assert.deepEqual(findInstalls(env), []);
  file(local, "Programs", "OmniRoute", "OmniRoute.exe");
  mkdirSync(path.join(roaming, "FreeLLMAPI"));
  const found = findInstalls(env);
  assert.deepEqual(found, [{ kind: "omniroute", app: true }, { kind: "freellmapi", app: false, folder: "%APPDATA%\\FreeLLMAPI" }]);
  assert.ok(!JSON.stringify(found).includes(roaming), "the label never holds the person's path");
  assert.equal(appFileOf("omniroute", env), path.join(local, "Programs", "OmniRoute", "OmniRoute.exe"));
  assert.equal(appFileOf("freellmapi", env), undefined, "a folder alone is not a program to start");
  assert.equal(appFileOf("ollama", env), undefined);
});

test("a folder that is a file, a missing or relative base: nothing is found", () => {
  const roaming = temp();
  file(roaming, "omniroute");
  assert.deepEqual(findInstalls({ APPDATA: roaming }), []);
  assert.deepEqual(findInstalls({ APPDATA: "relative/dir", LOCALAPPDATA: "" }), []);
  assert.deepEqual(findInstalls({}), []);
});

test("every sign names its source and a place that was seen", () => {
  for (const s of INSTALL_SIGNS) assert.ok(s.app.source.includes("[TO VERIFY") && s.folder.source.includes("[TO VERIFY"), s.kind);
});

test("detect answers with installs and keyFile (existence only)", async () => {
  const home = temp();
  const roaming = temp();
  mkdirSync(path.join(roaming, "FreeLLMAPI"));
  writeFileSync(path.join(roaming, "FreeLLMAPI", "freeapi.db"), "not read here");
  const s = await startServer({ home, port: 0, token: "tok", routes: [detectRoute(home, { places: [] }, { APPDATA: roaming, LOCALAPPDATA: temp() })] });
  try {
    const r = await fetch(`http://127.0.0.1:${s.port}/api/assistant/detect`, { method: "POST", headers: { "x-zenarch-token": "tok", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" }, body: "{}" });
    const body = (await r.json()) as { installs: unknown };
    assert.deepEqual(body.installs, [{ kind: "freellmapi", app: false, folder: "%APPDATA%\\FreeLLMAPI", keyFile: true }]);
  } finally {
    await s.close();
  }
});

import assert from "node:assert/strict";
import { it } from "node:test";

import { fixedDeny } from "../src/sensors/deny-list.mjs";

const win = (command: string, tool = "Bash") => fixedDeny({ tool, input: { command }, cwd: "C:/p", home: "C:/Users/u" })?.id;

it("#787: rm -rf C:/* is denied with D5", () => {
  assert.equal(win("rm -rf C:/*"), "D5");
});

it("#787: a delete inside a drive is not a drive-root wipe", () => {
  for (const command of ["rm -rf C:/p/build", "rm -rf C:/p/*", "rm -rf dist", "Remove-Item -Recurse -Force C:\\p\\out\\*"]) {
    assert.equal(win(command, command.startsWith("Remove") ? "PowerShell" : "Bash"), undefined, command);
  }
});

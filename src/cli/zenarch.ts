#!/usr/bin/env node
// The zenarch executable: runs the command line in main.ts (part 1.10, #104), or the guardian that watches the
// server (P6-093). Each is loaded only when it is the one that runs, so the guardian stays small.
import { joinGuardian, tell } from "./guarded.ts";
import { runGuardian, wantsGuardian } from "./guardian.ts";

const argv = process.argv.slice(2);
joinGuardian();
if (wantsGuardian(argv)) process.exitCode = await runGuardian(argv.slice(1));
else {
  const { main } = await import("./main.ts");
  process.exitCode = await main(argv, {
    out: (s) => void process.stdout.write(s + "\n"),
    err: (s) => void process.stderr.write(s + "\n"),
  });
  await tell({ t: "bye", code: process.exitCode });
}

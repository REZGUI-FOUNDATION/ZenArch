#!/usr/bin/env node
// The zenarch executable: runs the command line in main.ts (part 1.10, #104).
import { main } from "./main.ts";

process.exitCode = await main(process.argv.slice(2), {
  out: (s) => void process.stdout.write(s + "\n"),
  err: (s) => void process.stderr.write(s + "\n"),
});

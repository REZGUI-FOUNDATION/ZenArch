// The `zenarch_health` tool of the MCP server (P6-137). It starts nothing and creates nothing. The parts the repair
// engine checks live partly in the memory of the running server, which this process cannot see; so it reads only what
// the data home holds: the register of open problems (codes, parts, counts), the stop switch, and whether a server
// was recorded. For the live state of every part, `zenarch repair` (it asks the running server) or the Health page.
import { readHalt } from "../core/halt.ts";
import { ProblemLog } from "../core/problem-log.ts";
import { readServerFile } from "../server/server-file.ts";

const safe = <T, F>(read: () => T, fallback: F): T | F => {
  try {
    return read();
  } catch { // silent: one unreadable file shows as "unknown" and does not stop the others
    return fallback;
  }
};

export function healthFromFiles(home: string): string {
  const open = safe(() => new ProblemLog(home).list(), undefined);
  const halt = safe(() => readHalt(home), undefined);
  const state = open === undefined ? "unknown" : open.some((p) => p.level === "broken") ? "broken" : open.some((p) => p.level === "weak") ? "weak" : "ok";
  return JSON.stringify({
    state,
    basis: "Read from the data home only: the open problems, the stop switch and the server record. The live checks of each part are in the running server and are not read here.",
    serverRecorded: safe(() => readServerFile(home) !== undefined, "unknown"),
    stopped: halt === undefined ? "unknown" : halt.halted,
    open: open?.map((p) => ({ code: p.code, ...(p.part === undefined ? {} : { part: p.part }), level: p.level, sentence: p.sentence.en, count: p.count, last: p.last })),
    next: "For the live state of every part, ask the person to open the Health page or run `zenarch repair` in a terminal. Do not run a repair yourself.",
  }, null, 2);
}

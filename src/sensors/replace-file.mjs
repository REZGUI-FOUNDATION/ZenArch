// Put a finished temp file in the place of the real one (P6-108). On Windows a rename over a file that another
// process has open for a moment (a reader, a virus scanner, the search indexer) fails with EPERM, EACCES or EBUSY,
// and works a few milliseconds later. So it tries again for a short time, then throws as before. On other systems
// the first try is the only one. Zero dependencies: the hooks use it too.
import { renameSync } from "node:fs";

/** The longest total wait, in ms. Reached only while another program keeps the file open all that time. */
export const REPLACE_WAIT_MS = 1000;
/** Tries between two waits: the shortest wait on Windows is about 15 ms, and a reader is often gone sooner. */
const BURST = 10;
const BUSY = new Set(["EPERM", "EACCES", "EBUSY"]);
const cell = new Int32Array(new SharedArrayBuffer(4));

/** Rename `temp` over `file`. `deps` is for tests. */
export function replaceFile(temp, file, deps = {}) {
  const rename = deps.rename ?? renameSync;
  const windows = (deps.platform ?? process.platform) === "win32";
  const end = Date.now() + REPLACE_WAIT_MS;
  for (let n = 1; ; n++) {
    try {
      return rename(temp, file);
    } catch (e) {
      if (!windows || !BUSY.has(e?.code) || Date.now() >= end) throw e;
      if (n % BURST === 0) Atomics.wait(cell, 0, 0, 1);
    }
  }
}

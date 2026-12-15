// Append one JSON line to a journal file (task P4-053). Zero dependencies: the hook sensor and the core both use it.
// If a crash left the file without a final newline (a torn line), a newline is written first, so the
// new line never glues onto the half line: the reader then skips only the torn line and keeps this one.
// The line is written in one write call, as before.
import { closeSync, fstatSync, openSync, readSync, writeSync } from "node:fs";

/** Append `line` (which ends with "\n") to `file`, owner-only when created. */
export function appendLine(file, line) {
  const fd = openSync(file, "a+", 0o600);
  try {
    const size = fstatSync(fd).size;
    let text = line;
    if (size > 0) {
      const last = Buffer.alloc(1);
      readSync(fd, last, 0, 1, size - 1);
      if (last[0] !== 0x0a) text = `\n${line}`;
    }
    writeSync(fd, text);
  } finally {
    closeSync(fd);
  }
}

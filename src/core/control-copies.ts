// The last good copy of each control document (P6-098): <home>/control/last-good/<name>.json, written each time
// ZenArch writes the document, so it is never older than the last change made here. A change made by hand is copied
// at the next start. A copy is only read by a repair (repair/documents.ts); nothing else trusts it.
import { mkdirSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { replaceFile } from "../sensors/replace-file.mjs";

import { CONTROL_DIR, parseDoc } from "./control.ts";
import { resolveInside } from "./paths.ts";

/** Documents that ZenArch writes by itself, from facts it can read again. They need no copy. */
export const OWN_DOCS: readonly string[] = Object.freeze(["budget-stops", "secrets-audited"]);
const DOC = /^([a-z][a-z0-9-]{0,31})\.json$/;

const copyPath = (home: string, name: string): string => resolveInside(home, `${CONTROL_DIR}/last-good/${name}.json`);

/** Keep this text as the last good copy. When it cannot be kept, an older copy must not stand for it. */
export function keepCopy(home: string, name: string, text: string): void {
  if (OWN_DOCS.includes(name)) return;
  const file = copyPath(home, name);
  try {
    mkdirSync(resolveInside(home, `${CONTROL_DIR}/last-good`), { recursive: true, mode: 0o700 });
    writeFileSync(`${file}.tmp`, text, { mode: 0o600 });
    replaceFile(`${file}.tmp`, file);
  } catch {
    // silent: when the new copy cannot be kept, the old copy must not stand for it: it is removed
    rmSync(file, { force: true });
  }
}

/** The last good copy and its age, or undefined when there is none or it is damaged too. */
export function readCopy(home: string, name: string): { text: string; value: object; at: Date } | undefined {
  try {
    const file = copyPath(home, name);
    const text = readFileSync(file, "utf8");
    const value = parseDoc(text);
    return value === undefined ? undefined : { text, value, at: statSync(file).mtime };
  } catch {
    // silent: no readable good copy: the caller treats it as none, and the repair says so
    return undefined;
  }
}

/** At start: copy each sound document that has no copy, or that was changed by hand since. Returns how many. */
export function keepCopies(home: string): number {
  let kept = 0;
  let names: string[] = [];
  try {
    names = readdirSync(resolveInside(home, CONTROL_DIR)).flatMap((n) => DOC.exec(n)?.[1] ?? []);
  } catch {
    return 0; // no control state yet
  }
  for (const name of names.filter((n) => !OWN_DOCS.includes(n))) {
    try {
      const text = readFileSync(resolveInside(home, `${CONTROL_DIR}/${name}.json`), "utf8");
      if (parseDoc(text) === undefined || readCopy(home, name)?.text === text) continue;
      keepCopy(home, name, text);
      kept += 1;
    } catch {
      // silent: one file that cannot be read does not stop the others
    }
  }
  return kept;
}

/**
 * True when the damaged text is the beginning of the copy, as a write that stopped leaves it: nothing in it was
 * typed by a person. An empty file proves nothing, so it is not a cut. Pure.
 */
export function isCut(damaged: string, copy: string): boolean {
  const text = damaged.replace(/\0+$/, "");
  return text.length > 0 && text.length < copy.length && copy.startsWith(text);
}

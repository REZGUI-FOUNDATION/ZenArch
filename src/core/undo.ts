// The effect and the undo line of a receipt (P3-008, P3-060). ZenArch shows the native undo of the tool as
// text to copy; it never runs it (running one is a new action through the policy engine). Paths are quoted
// for a POSIX shell, so a copied line cannot run anything hidden in a file name. Pure.
import type { Proof } from "./receipts.ts";

/** A path quoted for a POSIX shell: inside single quotes, each single quote written as '\''. */
export function shellQuote(text: string): string {
  return `'${text.replace(/'/g, `'\\''`)}'`;
}

/** What changed, in a few words, from the proof. */
export function effectLine(proof: Proof): string {
  const parts: string[] = [];
  if (proof.diff !== undefined) parts.push(`commits ${proof.diff.from.slice(0, 12)}..${proof.diff.to.slice(0, 12)}`);
  if (proof.files.length > 0) parts.push(proof.files.length === 1 ? "1 file edited" : `${proof.files.length} files edited`);
  return parts.length === 0 ? "no change recorded" : parts.join(", ");
}

/**
 * The undo line: a commit range is reverted with git; edited files that were not committed are restored
 * with git; anything else (a message sent, a command run) has no undo, and the line says "none".
 */
export function undoLine(proof: Proof): string {
  if (proof.diff !== undefined) return `git revert --no-edit ${proof.diff.from}..${proof.diff.to}`;
  const files = proof.files.filter((f) => f.exists).map((f) => shellQuote(f.path));
  return files.length === 0 ? "none" : `git restore -- ${files.join(" ")}`;
}

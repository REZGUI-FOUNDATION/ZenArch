// The folder a session belongs to (audit 18/12/2026, item 5): the folder it started in, not the last `cd` of each
// event, so a session never moves to another project in the middle. Each hook event carries `cwd` (where the agent is
// now) and `transcript_path` (https://code.claude.com/docs/en/hooks, common input fields, read 19/12/2026). Claude
// Code keeps the transcript in a folder named after the start folder, with every character that is not a letter or a
// digit written as "-" (seen on Windows on 19/12/2026: `D:\REZGUI_FOUNDATION` is `D--REZGUI-FOUNDATION`; that naming is
// not documented, so it is only used to confirm a folder, never to guess one). Pure.

/** The last part of a folder path, or undefined. */
export function folderName(cwd: unknown): string | undefined {
  if (typeof cwd !== "string") return undefined;
  const parts = cwd.split(/[\\/]/).filter((p) => p.length > 0);
  const name = parts.at(-1);
  return name === undefined || name.length > 200 ? undefined : name;
}

/** True when `cwd` is the folder the session started in, by the name of its transcript folder. */
export function isStartFolder(cwd: string, transcriptPath: unknown): boolean {
  if (typeof transcriptPath !== "string" || cwd === "") return false;
  const parts = transcriptPath.split(/[\\/]/).filter((p) => p.length > 0);
  const dir = parts.at(-2);
  return dir !== undefined && dir === cwd.replace(/[^A-Za-z0-9]/g, "-");
}

/** Where a session belongs, as its events come in, oldest first. */
export interface StartFolder { cwd: string; sure: boolean }

/**
 * The start folder after one more event: the first folder seen, replaced only once by a folder its transcript
 * confirms (a session whose first events in the window came after a `cd`). Pure.
 */
export function nextStartFolder(prev: StartFolder | undefined, cwd: unknown, transcriptPath: unknown): StartFolder | undefined {
  if (typeof cwd !== "string" || cwd === "" || prev?.sure === true) return prev;
  const sure = isStartFolder(cwd, transcriptPath);
  return prev === undefined || sure ? { cwd, sure } : prev;
}

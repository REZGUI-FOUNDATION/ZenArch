// The server's side of the guardian (P6-093): it says "I am alive" every five seconds over the pipe Node opens
// between a process and its child, and says why it ends. The guardian sets GUARDED_ENV; a server started by hand has
// none of this. When the guardian itself dies, the pipe closes and the server stops too: nobody is left behind.
import { LIMITS } from "../core/guardian.ts";

/** "1", or why the guardian started the server again. */
export const GUARDED_ENV = "ZENARCH_GUARDED";

/** What the server tells the guardian. `bye` is a normal end: no new start. `renew` asks for a whole new ZenArch (after an update). */
export type FromServer = { t: "beat" } | { t: "ready"; port: number } | { t: "bye"; code: number } | { t: "renew"; port: number };
/** `recorded`: the guardian just wrote to the journal how this start went. */
export interface ToServer {
  t: "stop" | "recorded";
}

let send: ((m: FromServer) => Promise<void>) | undefined;
let after: string | undefined;
let onStop = (_wanted: boolean): void => process.exit(0);
let onRecorded = (): void => undefined;

/** Called first by the executable. The variable is removed at once, so no tool started later inherits it. */
export function joinGuardian(beatMs: number = LIMITS.beatMs): void {
  const asked = process.env[GUARDED_ENV];
  delete process.env[GUARDED_ENV];
  if (asked === undefined || process.send === undefined) return;
  if (/^[a-z-]{2,20}$/.test(asked)) after = asked;
  send = (m) =>
    new Promise((resolve) => {
      if (!process.connected) return resolve();
      process.send!(m, undefined, undefined, () => resolve()); // a closed pipe is seen by "disconnect"
    });
  const beat = (): void => void send?.({ t: "beat" });
  beat();
  setInterval(beat, beatMs).unref();
  process.on("message", (m: ToServer) => {
    if (m?.t === "stop") onStop(true);
    else if (m?.t === "recorded") onRecorded();
  });
  process.once("disconnect", () => onStop(false));
  process.channel?.unref(); // the listeners above must not keep a finished process alive
}

export const isGuarded = (): boolean => send !== undefined;
export const restartedAfter = (): string | undefined => after;
export const tell = (m: FromServer): Promise<void> => send?.(m) ?? Promise.resolve();
/** What to do when the guardian asks for a stop (wanted), or is gone (not wanted). Until the server runs: just exit. */
export function whenAskedToStop(fn: (wanted: boolean) => void): void {
  onStop = fn;
}
/** The server keeps the last incidents in memory, so it must hear of one that another process wrote. */
export function whenRecorded(fn: () => void): void {
  onRecorded = fn;
}

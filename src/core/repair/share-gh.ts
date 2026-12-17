// The standing choice `always` (P6-107): a repair that passed every check goes out through `gh`, the GitHub tool the
// human signed in to, under their own name. It opens an issue with the fields of the contribution form. An issue, not a
// pull request from a fork: a pull request would create a copy of the repository and a branch in the human's account
// and needs the right to write code there; an issue needs the least and leaves one line in their account.
// ZenArch reads and stores no token. It starts `gh` with a list of arguments, without a shell, and without the token
// variables of its own environment, so only the human's own sign-in counts. With no `gh` the question stays: no other way out.
import { execFile } from "node:child_process";
import path from "node:path";

import { AuditLog } from "../audit.ts";
import { readHalt } from "../halt.ts";
import { requestAction } from "../request-action.ts";
import type { Remedy } from "./remedies.ts";
import { issueTitle, keepSent, loadShare, offered, readyToShare, shaOf } from "./share.ts";
import type { Ready, Sent } from "./share.ts";
import { SHARE_SOURCE } from "./share-policy.ts";
import { checkShared } from "./shared.ts";
import { REPOSITORY } from "./shared-load.ts";

export const MAX_A_WEEK = 3;
const WEEK_MS = 7 * 86_400_000;
const LINK = new RegExp(`^https://github\\.com/${REPOSITORY}/issues/\\d{1,9}$`, "m");

export interface GhResult { code: number | "lost" | "missing"; out: string }
export type Gh = (args: string[], input?: string) => Promise<GhResult>;

/** Starts the GitHub tool. `command` is another program only in tests. Its error text is never kept: it can name an account. */
export function ghProgram(command: readonly string[] = ["gh"], timeoutMs = 60_000): Gh {
  return (args, input) => new Promise((resolve) => {
    const env: NodeJS.ProcessEnv = { ...process.env, GH_PROMPT_DISABLED: "1", GH_NO_UPDATE_NOTIFIER: "1" };
    for (const name of ["GH_TOKEN", "GITHUB_TOKEN", "GH_ENTERPRISE_TOKEN", "GITHUB_ENTERPRISE_TOKEN", "GH_HOST", "GH_REPO", "GH_DEBUG"]) delete env[name];
    // Started from the folder of Node: no repository there, and no program with the same name beside the data.
    const child = execFile(command[0]!, [...command.slice(1), ...args], { shell: false, windowsHide: true, timeout: timeoutMs, maxBuffer: 256 * 1024, cwd: path.dirname(process.execPath), env }, (error, stdout) => {
      const e = error as (Error & { code?: unknown; killed?: boolean }) | null;
      resolve({ out: stdout, code: e === null ? 0 : e.code === "ENOENT" ? "missing" : typeof e.code === "number" && e.killed !== true ? e.code : "lost" });
    });
    child.stdin?.on("error", () => undefined); // it ended before it read
    child.stdin?.end(input ?? "");
  });
}

/** The text of the issue: the same headings as the form. Pure. */
export function issueBody(r: Pick<Ready, "path" | "text">): string {
  return `### The file\n\n\`\`\`json\n${r.text}\`\`\`\n\nIts place: \`${r.path}\`\n\n### How it was sent\n\nZenArch sent this for the person who is signed in here, who chose "Always share" in Settings. The text is the default one, and the file passed every automatic check.\n`;
}

export type Fallback = "no-gh" | "not-signed-in" | "limit" | "rule" | null;

export class AutoShare {
  readonly #home: string;
  readonly #remedies: () => readonly Remedy[];
  readonly #gh: Gh;
  readonly #now: () => Date;
  #running: Promise<void> | undefined;
  /** Refused or held by a rule of the human: not asked again every ten minutes, until they choose the mode again. */
  readonly #held = new Set<string>();
  /** Why `always` waits now, so that the page can say it. */
  fallback: Fallback = null;
  onChange: () => void = () => undefined;

  constructor(home: string, remedies: () => readonly Remedy[], gh: Gh = ghProgram(), now: () => Date = () => new Date()) {
    this.#home = home;
    this.#remedies = remedies;
    this.#gh = gh;
    this.#now = now;
  }

  /** The human chose the mode: what a rule held is looked at again. */
  chosen(): Promise<void> {
    this.#held.clear();
    return this.tick();
  }

  /** Send what may be sent now, one at a time. Called after each round of the checks. Never throws. */
  tick(): Promise<void> {
    // silent: every sending keeps its own state and record; a failed pass is tried again at the next round
    this.#running ??= this.#all().catch(() => undefined).finally(() => (this.#running = undefined));
    return this.#running;
  }

  /** What the human would be asked about and `gh` never tried. */
  #next(): Ready | undefined {
    const d = loadShare(this.#home);
    const tried = new Set(d.sent.filter((s) => s.how === "gh").map((s) => s.id));
    return d.mode !== "always" ? undefined : offered(d, readyToShare(this.#home, this.#remedies(), this.#now()), this.#now()).find((r) => !tried.has(r.id) && !this.#held.has(r.id));
  }

  async #all(): Promise<void> {
    const before = this.fallback;
    this.fallback = this.#held.size > 0 ? "rule" : null;
    try {
      for (let r = this.#next(); r !== undefined && !readHalt(this.#home).halted; r = this.#next()) {
        const since = this.#now().getTime() - WEEK_MS;
        if (loadShare(this.#home).sent.filter((s) => s.how === "gh" && Date.parse(s.at) > since).length >= MAX_A_WEEK) return void (this.fallback = "limit");
        const signed = await this.#gh(["auth", "status", "--hostname", "github.com", "--active"]);
        if (signed.code !== 0) return void (this.fallback = signed.code === "missing" ? "no-gh" : "not-signed-in");
        const at = this.#now();
        const ready = r;
        const done = await requestAction({ kind: "repair.share", target: REPOSITORY, params: { id: ready.id, sha256: shaOf(ready.text) }, source: SHARE_SOURCE }, { home: this.#home, now: at, handlers: { "repair.share": () => this.#send(ready, at) } });
        if (done.outcome === "done") continue;
        if (done.outcome === "failed" || done.rule === "halt" || done.rule === "settings") return; // it may pass: the next round looks again
        this.#held.add(ready.id);
        this.fallback = "rule";
      }
    } finally {
      if (this.fallback !== before) this.onChange();
    }
  }

  /** Runs only after the policy and the audit line. First the record that it starts: a crash never sends twice. */
  async #send(r: Ready, at: Date): Promise<void> {
    if (checkShared(r.text, r.path.slice("repairs/".length)).repair === undefined) throw new Error("the file does not pass its own check");
    const keep = (state: Sent["state"], link: string | null): void => {
      keepSent(this.#home, { id: r.id, at: at.toISOString(), how: "gh", state, link, text: r.text, seen: false });
      this.onChange();
    };
    keep("sending", null);
    const known = await this.#gh(["issue", "list", "--repo", `github.com/${REPOSITORY}`, "--state", "all", "--search", `${r.id} in:title`, "--limit", "1", "--json", "url", "--jq", ".[].url"]);
    const there = known.code === 0 ? LINK.exec(known.out.trim())?.[0] : undefined;
    // The same repair has the same id on every PC: a second issue would only be noise.
    const made = there !== undefined ? undefined : await this.#gh(["issue", "create", "--repo", `github.com/${REPOSITORY}`, "--title", issueTitle(r.id), "--body-file", "-"], issueBody(r));
    const link = there ?? (made === undefined ? undefined : LINK.exec(made.out.trim())?.[0]) ?? null;
    const state = there !== undefined ? "found" : link !== null ? "sent" : made?.code === "lost" || made?.code === 0 ? "unknown" : "failed";
    keep(state, link);
    new AuditLog(this.#home).append({ actor: "automation:share", action: "repair.share.result", target: r.id, detail: { state, link } }, { at: this.#now() });
  }
}

/** At start: a sending that a crash cut short. Nobody knows whether it arrived, so it is never sent again alone. */
export function closeCutSendings(home: string): void {
  try {
    for (const s of loadShare(home).sent.filter((x) => x.state === "sending")) keepSent(home, { ...s, state: "unknown" });
  } catch {
    // silent: a damaged document is the matter of its own check
  }
}

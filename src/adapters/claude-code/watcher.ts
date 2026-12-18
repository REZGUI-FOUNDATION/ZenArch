// Watches Claude Code session transcripts and reports each new line once, as a pointer (never the text).
// Facts relied on (docs read 13/12/2026):
//   https://code.claude.com/docs/en/sessions : transcripts are JSONL files at <config dir>/projects/<project>/<session-id>.jsonl;
//     "The entry format is internal to Claude Code and changes between versions", so only two top-level fields
//     are looked at, both optional: "type" and "timestamp" [TO VERIFY: these field names are not documented].
//   https://code.claude.com/docs/en/claude-directory : old transcripts are deleted after cleanupPeriodDays; set-aside
//     copies are named <session>.orphaned-<timestamp>-<suffix>.jsonl and <session>.jsonl.superseded-<timestamp> (both skipped here).
// Only <projectsDir>/<project>/<session>.jsonl is read. Subagent transcripts (<session>/subagents/) are not read yet [TO COMPLETE].
// History is never replayed: on the first start every existing transcript is baselined at its current size.
// After that, cursors (see cursor.ts) resume where we stopped, so lines written while ZenArch was off are emitted once.
// fs.watch with recursive:true is the fast path; it can miss events, so a slow safety scan runs too. If it fails, we poll.

import { type FSWatcher, readdirSync, statSync, watch } from "node:fs";
import path from "node:path";

import { claudeProjectsDir, defaultEnv } from "./discover.ts";
import { CursorStore, readNew } from "./cursor.ts";

const KIND_MAX = 64;
const SAFETY_SCAN_MS = 60_000;

/** A pointer to one transcript line. The content is not kept. */
export interface Entry {
  session: string;
  project: string;
  /** Absolute path of the transcript. */
  file: string;
  offset: number;
  bytes: number;
  /** The line's top-level "type" when it is a string of at most 64 characters [TO VERIFY: field name not documented]. */
  kind?: string;
  /** The line's top-level "timestamp" as an ISO string when Date.parse accepts it [TO VERIFY]. */
  at?: string;
  /** The line was not a JSON object. */
  unparsed?: true;
}

export type WatchMode = "watch" | "poll";

export interface WatcherOptions {
  /** ZenArch data home (the cursor store lives there). */
  home: string;
  /** Default: the Claude Code projects folder. */
  projectsDir?: string;
  onEntries: (entries: Entry[]) => void;
  onError?: (error: unknown) => void;
  /** Polling interval when fs.watch is not used. Default 10 000. */
  pollMs?: number;
  forcePoll?: boolean;
  /** Wait after a file event before scanning. Default 250. */
  debounceMs?: number;
  /** Clock in ms, for tests. */
  now?: () => number;
}

interface Transcript {
  file: string;
  project: string;
  session: string;
}

/** Lists transcripts, or undefined when the projects folder cannot be read. */
export function listTranscripts(projectsDir: string): { items: Transcript[]; mtimes: Map<string, number>; sizes: Map<string, number> } | undefined {
  const items: Transcript[] = [];
  const mtimes = new Map<string, number>();
  const sizes = new Map<string, number>();
  let projects;
  try {
    projects = readdirSync(projectsDir, { withFileTypes: true });
  } catch {
    // silent: a projects folder that cannot be listed has nothing to watch; the next scan looks again
    return undefined;
  }
  for (const dir of projects) {
    if (!dir.isDirectory()) continue;
    let names: string[];
    try {
      names = readdirSync(path.join(projectsDir, dir.name), { withFileTypes: true })
        .filter((f) => f.isFile())
        .map((f) => f.name);
    } catch {
      // silent: a project folder that vanished or cannot be listed is skipped; the next scan looks again
      continue;
    }
    for (const name of names) {
      if (!name.endsWith(".jsonl") || name.includes(".orphaned-")) continue;
      const file = path.join(projectsDir, dir.name, name);
      try {
        const st = statSync(file);
        mtimes.set(file, st.mtimeMs);
        sizes.set(file, st.size);
      } catch {
        // silent: a transcript that vanished between the listing and the stat is skipped
        continue;
      }
      items.push({ file, project: dir.name, session: name.slice(0, -".jsonl".length) });
    }
  }
  return { items, mtimes, sizes };
}

function toEntry(t: Transcript, line: { offset: number; bytes: number; text: string }): Entry {
  const entry: Entry = { session: t.session, project: t.project, file: t.file, offset: line.offset, bytes: line.bytes };
  let parsed: unknown;
  try {
    parsed = JSON.parse(line.text);
  } catch {
    // silent: a line that is not JSON is kept as an unparsed entry just below, not lost
    parsed = undefined;
  }
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) {
    entry.unparsed = true;
    return entry;
  }
  const obj = parsed as Record<string, unknown>;
  const kind = obj["type"];
  if (typeof kind === "string" && kind.length <= KIND_MAX) entry.kind = kind;
  const stamp = obj["timestamp"];
  if (typeof stamp === "string") {
    const ms = Date.parse(stamp);
    if (!Number.isNaN(ms)) entry.at = new Date(ms).toISOString();
  }
  return entry;
}

export class SessionWatcher {
  readonly #options: WatcherOptions;
  readonly #projectsDir: string;
  readonly #now: () => number;
  #store: CursorStore | undefined;
  #fs: FSWatcher | undefined;
  #timers: NodeJS.Timeout[] = [];
  #debounce: NodeJS.Timeout | undefined;
  #mode: WatchMode | undefined;
  #reason: string | undefined;
  #lastScan = 0;
  /** Transcripts fs.watch named since the last pass, relative to the projects folder; a full pass is due when it named something else. */
  readonly #dirty = new Set<string>();
  #full = false;

  constructor(options: WatcherOptions) {
    this.#options = options;
    this.#projectsDir = options.projectsDir ?? claudeProjectsDir(defaultEnv());
    this.#now = options.now ?? Date.now;
  }

  get mode(): WatchMode | undefined {
    return this.#mode;
  }

  /** Why we poll instead of using fs.watch. */
  get fallbackReason(): string | undefined {
    return this.#reason;
  }

  /** Baseline the existing transcripts, then start watching. Does nothing if already started. */
  start(): void {
    if (this.#store) return;
    const store = new CursorStore(this.#options.home);
    this.#store = store;
    const found = listTranscripts(this.#projectsDir);
    if (found) {
      for (const t of found.items) {
        if (store.get(t.file)) continue;
        const mtime = found.mtimes.get(t.file) ?? 0;
        // Created since the last run: its lines are new, so it is read from byte 0.
        if (store.savedAt !== undefined && mtime > store.savedAt) continue;
        try {
          const size = statSync(t.file).size;
          store.set(t.file, { offset: size, size });
        } catch {
          // silent: gone already: nothing to baseline
        }
      }
      this.#prune(store, found.items);
    }
    this.#saveStore(store);
    this.#beginWatching(found !== undefined);
    this.scan();
  }

  /** Stop watching and save the cursors. Does nothing if not started. */
  stop(): void {
    if (!this.#store) return;
    this.#closeWatch();
    clearTimeout(this.#debounce);
    this.#debounce = undefined;
    this.#saveStore(this.#store);
    this.#store = undefined;
  }

  /** One full pass now. Errors go to onError. */
  scan(): void {
    const store = this.#store;
    if (!store) return;
    this.#lastScan = this.#now();
    const found = listTranscripts(this.#projectsDir);
    if (!found) return;
    this.#dirty.clear();
    this.#full = false;
    let changed = this.#prune(store, found.items);
    const entries: Entry[] = [];
    for (const t of found.items) {
      // Same size as at the last read: nothing new, so the file is not opened (1700+ transcripts on a busy PC).
      const before = store.get(t.file);
      if (before !== undefined && found.sizes.get(t.file) === before.size) continue;
      if (this.#readOne(t, store, entries)) changed = true;
    }
    this.#emit(store, changed, entries);
  }

  /** Read only the transcripts fs.watch named, else one full pass. */
  #flush(): void {
    const store = this.#store;
    if (!store) return;
    if (this.#full || this.#dirty.size === 0) return this.scan();
    const names = [...this.#dirty];
    this.#dirty.clear();
    const entries: Entry[] = [];
    let changed = false;
    for (const rel of names) {
      const parts = rel.split(/[\\/]/);
      // Only <project>/<session>.jsonl, as listTranscripts takes them.
      if (parts.length !== 2 || !parts[1]!.endsWith(".jsonl") || parts[1]!.includes(".orphaned-")) continue;
      const t: Transcript = { file: path.join(this.#projectsDir, parts[0]!, parts[1]!), project: parts[0]!, session: parts[1]!.slice(0, -".jsonl".length) };
      if (this.#readOne(t, store, entries)) changed = true;
    }
    this.#emit(store, changed, entries);
  }

  /** Read the new lines of one transcript into `entries`; true when its cursor moved. */
  #readOne(t: Transcript, store: CursorStore, entries: Entry[]): boolean {
    try {
      const before = store.get(t.file);
      const result = readNew(t.file, before);
      for (const line of result.lines) entries.push(toEntry(t, line));
      if (!before || before.offset !== result.cursor.offset || before.size !== result.cursor.size) {
        store.set(t.file, result.cursor);
        return true;
      }
    } catch (error) {
      this.#fail(error);
    }
    return false;
  }

  #emit(store: CursorStore, changed: boolean, entries: Entry[]): void {
    // Cursors move before onEntries runs, so a line is never emitted twice even if onEntries throws.
    if (changed) this.#saveStore(store);
    if (entries.length > 0) {
      try {
        this.#options.onEntries(entries);
      } catch (error) {
        this.#fail(error);
      }
    }
  }

  #prune(store: CursorStore, items: Transcript[]): boolean {
    const alive = new Set(items.map((t) => t.file));
    let changed = false;
    for (const file of store.files()) {
      if (!alive.has(file)) {
        store.delete(file);
        changed = true;
      }
    }
    return changed;
  }

  #saveStore(store: CursorStore): void {
    try {
      store.save();
    } catch (error) {
      this.#fail(error);
    }
  }

  #fail(error: unknown): void {
    try {
      this.#options.onError?.(error);
    } catch {
      // silent: an error handler that throws must not stop the watcher
    }
  }

  #beginWatching(folderExists: boolean): void {
    if (this.#options.forcePoll) return this.#poll("forced");
    if (!folderExists) return this.#poll("projects folder missing");
    try {
      const w = watch(this.#projectsDir, { recursive: true }, (_event, name) => {
        if (typeof name === "string" && name.endsWith(".jsonl")) this.#dirty.add(name);
        else this.#full = true;
        this.#schedule();
      });
      w.on("error", (error) => {
        this.#closeWatch();
        this.#poll(`fs.watch error: ${errorMessage(error)}`);
      });
      this.#fs = w;
      this.#mode = "watch";
      this.#reason = undefined;
      // fs.watch can miss events, so a slow safety scan runs too; it is skipped when a scan just happened.
      this.#every(SAFETY_SCAN_MS, () => {
        if (this.#now() - this.#lastScan >= SAFETY_SCAN_MS / 2) this.scan();
      });
    } catch (error) {
      this.#poll(`fs.watch failed: ${errorMessage(error)}`);
    }
  }

  #poll(reason: string): void {
    this.#mode = "poll";
    this.#reason = reason;
    this.#every(this.#options.pollMs ?? 10_000, () => this.scan());
  }

  #every(ms: number, fn: () => void): void {
    const timer = setInterval(fn, ms);
    timer.unref();
    this.#timers.push(timer);
  }

  #schedule(): void {
    clearTimeout(this.#debounce);
    this.#debounce = setTimeout(() => this.#flush(), this.#options.debounceMs ?? 250);
    this.#debounce.unref();
  }

  #closeWatch(): void {
    for (const timer of this.#timers) clearInterval(timer);
    this.#timers = [];
    try {
      this.#fs?.close();
    } catch {
      // silent: already closed
    }
    this.#fs = undefined;
  }
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

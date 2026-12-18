// The shared agents repos for every panel that shows them (P5-056, P5-055, P5-057): one store, one read on mount and
// one a minute while the page is visible, whatever the number of panels. Local UI only: a phone gets 404 and shows nothing.
import { useCallback, useSyncExternalStore } from "react";
import { readRepos, refreshRepos } from "../lib/agents-repo.ts";
import type { RepoView } from "../lib/agents-repo.ts";

export const EVERY_MS = 60_000;
interface Snap { repos: RepoView[] | undefined; busy: boolean }
let snap: Snap = { repos: undefined, busy: false };
let last = 0;
let timer: ReturnType<typeof setInterval> | undefined;
const subs = new Set<() => void>();
const put = (next: Partial<Snap>) => { snap = { ...snap, ...next }; subs.forEach((f) => f()); };

async function load(): Promise<void> {
  last = Date.now();
  const repos = await readRepos();
  if (repos !== undefined) put({ repos });
}
const onVisible = () => { if (document.visibilityState === "visible" && Date.now() - last >= EVERY_MS) void load(); };

function subscribe(f: () => void): () => void {
  subs.add(f);
  if (subs.size === 1) {
    void load();
    timer = setInterval(onVisible, EVERY_MS);
    document.addEventListener("visibilitychange", onVisible);
  }
  return () => {
    subs.delete(f);
    if (subs.size === 0) { clearInterval(timer); document.removeEventListener("visibilitychange", onVisible); }
  };
}

/** The repos (undefined until the first answer, or when there is none), and `refresh` that reads them again now. */
export function useAgentsRepo(): { repos: RepoView[] | undefined; busy: boolean; refresh: () => Promise<void> } {
  const s = useSyncExternalStore(subscribe, () => snap);
  const refresh = useCallback(async () => {
    if (snap.busy) return;
    put({ busy: true });
    const repos = await refreshRepos();
    last = Date.now();
    put({ busy: false, ...(repos === undefined ? {} : { repos }) });
  }, []);
  return { repos: s.repos, busy: s.busy, refresh };
}

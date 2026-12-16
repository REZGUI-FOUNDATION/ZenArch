// Keeps a live stream open (P6-018). A browser retries a dropped stream by itself, but gives up for good after any
// answer that is not 200, for example 429 on a paired phone that asked too often. Then this opens a new one later.
export interface Source { readonly readyState: number; onerror: ((e: Event) => unknown) | null; close(): void }

const CLOSED = 2;
export const REOPEN_MS = 10_000;

/** Open a stream with `make` and open it again whenever the browser gave up on it. The result stops it for good. */
export function keepOpen(make: () => Source, onError: () => void, retryMs = REOPEN_MS): () => void {
  let source: Source;
  let timer: ReturnType<typeof setTimeout> | undefined;
  const open = (): void => {
    source = make();
    source.onerror = () => {
      onError();
      if (source.readyState === CLOSED) timer = setTimeout(open, retryMs);
    };
  };
  open();
  return () => {
    clearTimeout(timer);
    source.onerror = null;
    source.close();
  };
}

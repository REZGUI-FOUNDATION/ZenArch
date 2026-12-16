// Keeps a live stream open (P6-018). A browser retries a dropped stream by itself, but gives up for good after any
// answer that is not 200, for example 429 on a paired phone that asked too often. Then this opens a new one later.
export interface Source { readonly readyState: number; onerror: ((e: Event) => unknown) | null; close(): void }

const CLOSED = 2;
export const REOPEN_MS = 10_000;

export interface Kept {
  /** End it for good. */
  stop: () => void;
  /** The server ended it for a newer page of this phone (P6-109): stay closed until `wake`. */
  park: () => void;
  /** The page is looked at again: open a parked stream. */
  wake: () => void;
}

/** Open a stream with `make` and open it again whenever the browser gave up on it. */
export function keepOpen(make: () => Source, onError: () => void, retryMs = REOPEN_MS): Kept {
  let source: Source;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let parked = false;
  const open = (): void => {
    source = make();
    source.onerror = () => {
      onError();
      if (source.readyState === CLOSED) timer = setTimeout(open, retryMs);
    };
  };
  const stop = (): void => {
    parked = false;
    clearTimeout(timer);
    source.onerror = null;
    source.close();
  };
  open();
  return {
    stop,
    park: () => { stop(); parked = true; onError(); },
    wake: () => { if (parked) { parked = false; open(); } },
  };
}

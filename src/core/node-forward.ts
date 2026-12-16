// The forward queue of an edge node (task P10-066, design docs/design/P10-060-edge-nodes.md, rule 5). A node keeps
// its events in its own journal and forwards them to the cockpit in order. While the cockpit is out of reach, it
// keeps the last MAX_QUEUED unsent events; older ones are dropped from the queue (they stay in the node's journal)
// and counted, so the cockpit can show "n events not forwarded". Pure: no clock, file or network access.

export const MAX_QUEUED = 10_000;
/** At most this many events leave a node per second. */
export const PER_SECOND = 10;

export interface ForwardQueue<T> { events: T[]; dropped: number }

export function emptyQueue<T>(): ForwardQueue<T> {
  return { events: [], dropped: 0 };
}

/** Add events at the end, in order; beyond the cap the oldest leave the queue and are counted. */
export function enqueue<T>(queue: ForwardQueue<T>, events: readonly T[], cap = MAX_QUEUED): ForwardQueue<T> {
  const all = [...queue.events, ...events];
  const over = Math.max(0, all.length - cap);
  return { events: all.slice(over), dropped: queue.dropped + over };
}

/** The next events to send: the oldest first, at most `PER_SECOND` times the whole seconds since the last send. */
export function nextBatch<T>(queue: ForwardQueue<T>, secondsSinceLast: number): T[] {
  const room = Math.max(0, Math.floor(secondsSinceLast)) * PER_SECOND;
  return queue.events.slice(0, Math.min(room, PER_SECOND * 60));
}

/** The cockpit accepted the first `n` events of the queue: they leave it. A failed send acknowledges nothing. */
export function acknowledge<T>(queue: ForwardQueue<T>, n: number): ForwardQueue<T> {
  const k = Math.max(0, Math.min(Math.floor(n), queue.events.length));
  return { events: queue.events.slice(k), dropped: queue.dropped };
}

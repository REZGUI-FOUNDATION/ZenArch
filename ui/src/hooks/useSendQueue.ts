// The page's queue of messages typed while a reply runs (send-queue.ts has the rules). It lives as long as the page.
import { useCallback, useEffect, useRef, useState } from "react";
import { BUSY_RETRY_MS, enqueue, nextFor, roomFor, without } from "../lib/send-queue.ts";
import type { Queued } from "../lib/send-queue.ts";

export interface SendQueue {
  items: Queued[];
  /** False when the chat has MAX_QUEUED waiting already. */
  room: (key: string) => boolean;
  add: (item: Omit<Queued, "id">, first?: boolean) => void;
  remove: (id: string) => void;
  /** Take the next message of `key` out of the queue, to send it. */
  take: (key: string) => Queued | undefined;
  /** The server said busy: wait BUSY_RETRY_MS before the next try. */
  hold: () => void;
  held: boolean;
}

export function useSendQueue(): SendQueue {
  const [items, setItems] = useState<Queued[]>([]);
  const [held, setHeld] = useState(false);
  const seq = useRef(0);
  const list = useRef(items);
  list.current = items;
  useEffect(() => {
    if (!held) return;
    const id = window.setTimeout(() => setHeld(false), BUSY_RETRY_MS);
    return () => window.clearTimeout(id);
  }, [held]);
  const add = useCallback((item: Omit<Queued, "id">, first = false) => {
    seq.current += 1;
    const next = enqueue(list.current, { ...item, id: `q${seq.current}` }, first);
    list.current = next;
    setItems(next);
  }, []);
  const remove = useCallback((id: string) => { list.current = without(list.current, id); setItems(list.current); }, []);
  const take = useCallback((key: string) => {
    const n = nextFor(list.current, key);
    if (n !== undefined) { list.current = without(list.current, n.id); setItems(list.current); }
    return n;
  }, []);
  const room = useCallback((key: string) => roomFor(list.current, key), []);
  const hold = useCallback(() => setHeld(true), []);
  return { items, room, add, remove, take, hold, held };
}

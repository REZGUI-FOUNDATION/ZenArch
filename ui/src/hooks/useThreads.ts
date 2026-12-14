// The local model threads (#162): the list for the "Chats" picker and the thread this browser keeps open.
// The list is read when the picker opens (and after a send), never on a timer.
import { useCallback, useState } from "react";
import { getThreads, readThread, saveThread } from "../lib/newchat.ts";
import type { ThreadInfo } from "../lib/newchat.ts";

export interface Threads {
  thread: string;
  list: ThreadInfo[];
  select: (id: string) => void;
  refresh: () => void;
}

export function useThreads(): Threads {
  const [thread, setThread] = useState(() => readThread());
  const [list, setList] = useState<ThreadInfo[]>([]);
  const select = useCallback((id: string) => { saveThread(id); setThread(id); }, []);
  const refresh = useCallback(() => { void getThreads().then((r) => { if (r.ok) setList(r.value); }); }, []);
  return { thread, list, select, refresh };
}

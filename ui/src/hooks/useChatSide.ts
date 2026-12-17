// What the chat keeps, above every tab (P6-135): the selected session, the live chats, the local threads and the local
// conversation. They live in the cockpit, not in the Command page, so a change of tab or of size loses nothing, and the
// reply that is running goes on.
import { useEffect, useState } from "react";
import type { Sitrep } from "../lib/api.ts";
import { useChat } from "./useChat.ts";
import { useLocalChat } from "./useLocalChat.ts";
import { useThreads } from "./useThreads.ts";

export function useChatSide(s: Sitrep | undefined, canChat: boolean) {
  const [picked, setPicked] = useState<string>();
  // With no chat there is nothing to read again on each report: those reads would only use up a phone's limit.
  const chat = useChat(picked, canChat && s !== undefined ? s.to : "");
  const threads = useThreads();
  const local = useLocalChat(threads.thread);
  // Keep the Chats list current: on load, on a thread switch and after each message.
  useEffect(threads.refresh, [threads.refresh, threads.thread, local.messages.length]);
  return { picked, setPicked, chat, threads, local };
}

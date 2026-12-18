// Why a Claude reply is late, from the proven state of the session (chat-ready.ts), never from screen text. Pure.
export type WhyKey = "wait.why.checking" | "wait.why.noAnswer" | "wait.why.busy" | "wait.why.off" | "wait.why.working";

/** The words and whether the button is "open a new chat". `undefined` state: the session is not live any more. */
export function whyOf(state: string | undefined): { key: WhyKey; newChat: boolean } {
  switch (state) {
    case "starting":
    case "checking": return { key: "wait.why.checking", newChat: false };
    case "no-answer": return { key: "wait.why.noAnswer", newChat: true };
    case "busy": return { key: "wait.why.busy", newChat: false };
    case "ready": return { key: "wait.why.working", newChat: false };
    default: return { key: "wait.why.off", newChat: true };
  }
}

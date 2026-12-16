// "Help develop ZenArch" (P6-103): the object of GET /api/policy/share, also `share` in the health of the live stream.
export type ShareMode = "ask" | "always" | "never";
export type Waits = "no-gh" | "not-signed-in" | "limit" | "rule" | null;
export interface Offer { id: string; path: string; title: string; reason: string; text: string }
export interface Sent { id: string; at: string; how: "browser" | "gh"; state: "opened" | "sending" | "sent" | "found" | "unknown" | "failed"; link: string | null; text: string; seen: boolean }
export interface ShareView { mode: ShareMode; damaged: boolean; asking: boolean; waits: Waits; maxAWeek: number; ready: Offer[]; never: string[]; sent: Sent[] }

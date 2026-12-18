// Telegram alerts for the shared agents repos (P5-061, design docs/design/P5-062-one-cockpit.md point 7).
// A new `needs-board` Issue or `fetch-local` request becomes one message per paired Telegram chat: the title (one line,
// 80 characters) and the link, nothing else of the repo. "Seen" is memory only. The first time a repo is read, only the
// Issues created after the server start count, so a restart sends nothing old and nothing is written to disk.
import { ISSUES_UNREAD } from "../adapters/agents-repo/read.ts";
import type { BoardIssue, RepoView } from "../adapters/agents-repo/read.ts";
import type { EventBus } from "./events.ts";
import { sendToChannel } from "./channel.ts";
import { oneLine } from "./channel-notice.ts";
import { listChats } from "./chats.ts";
import { readAlertChats, rememberAlertChat } from "./repo-alert-chats.ts";
import { alertsOn } from "./repo-alerts-switch.ts";
import type { Source } from "./control.ts";

export const ALERT_SOURCE: Source = Object.freeze({ kind: "automation", id: "agents-repo" });
export interface RepoAlert { key: string; text: string }
export interface AlertState { seen: ReadonlySet<string>; repos: ReadonlySet<string> }
export const NO_ALERTS: AlertState = { seen: new Set(), repos: new Set() };

/** The items not seen before, in the order of the views, and the state to adopt once they are sent. Pure. */
export function newAlerts(state: AlertState, views: readonly RepoView[], startedAt: Date): { alerts: RepoAlert[]; state: AlertState } {
  const seen = new Set(state.seen), repos = new Set(state.repos), alerts: RepoAlert[] = [];
  for (const v of views) {
    // Only a read whose needs-board list came in counts as the first look; a failed read sends and marks nothing.
    if (v.state !== "ok" || v.notes.includes(ISSUES_UNREAD)) continue;
    const first = !repos.has(v.repo);
    repos.add(v.repo);
    const lists: [string, BoardIssue[]][] = [["needs-board", v.needsBoard], ["fetch-local request", v.fetchLocal]];
    for (const [what, list] of lists) {
      for (const i of list) {
        const key = `${v.repo}#${i.number}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (first && !(Date.parse(i.createdAt) > startedAt.getTime())) continue;
        alerts.push({ key, text: `ZenArch: ${what} in ${v.repo}: ${oneLine(i.title)} ${i.url}` });
      }
    }
  }
  return { alerts, state: { seen, repos } };
}

/** Sends the alerts after each read, only while the switch is on. chats.ts keeps a hash of a chat id, so the id needed to
 *  send is learned from the paired chat's next message and kept in an owner-only file while the switch is on
 *  (repo-alert-chats.ts); it survives a restart. Until a chat is known nothing is consumed and the items wait. */
export class RepoAlerts {
  readonly #home: string;
  readonly #bus: EventBus;
  readonly #startedAt: Date;
  #state: AlertState = NO_ALERTS;

  constructor(home: string, bus: EventBus, startedAt: Date = new Date()) {
    this.#home = home;
    this.#bus = bus;
    this.#startedAt = startedAt;
  }

  /** Keep the service chat id of a paired chat that just wrote, only while the switch is on. Never throws. */
  remember(chat: { id: string; channel: string }, chatId: string): void {
    try {
      if (chat.channel === "telegram" && alertsOn(this.#home)) rememberAlertChat(this.#home, chat.id, chatId);
    } catch {
      // silent: the id is learned again from the next message
    }
  }

  /** The callback of the plugin. Never throws. */
  onRead(views: readonly RepoView[]): void {
    void this.#send(views).catch(() => {
      // silent: an alert that fails is not retried and nothing of the repo is logged
    });
  }

  async #send(views: readonly RepoView[]): Promise<void> {
    if (!alertsOn(this.#home)) return;
    const ids = readAlertChats(this.#home);
    const targets = listChats(this.#home).filter((c) => c.channel === "telegram" && c.revoked === undefined && c.id in ids);
    if (targets.length === 0) return;
    const next = newAlerts(this.#state, views, this.#startedAt);
    this.#state = next.state;
    for (const a of next.alerts) {
      for (const c of targets) await sendToChannel(this.#home, this.#bus, { channel: "telegram", chat: ids[c.id]!, text: a.text }, ALERT_SOURCE);
    }
  }
}

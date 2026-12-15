// ACP link over stdio (task P5-026, design docs/design/P5-002-acp-adapter.md): JSON-RPC 2.0, one message per
// line (agentclientprotocol/agent-client-protocol, docs/protocol/v1/transports.mdx, read 15/12/2026).
// ZenArch is the client. It sends only the methods on CLIENT_METHODS. From the agent it accepts only
// session/update notifications and session/request_permission requests; every other request (fs/*,
// terminal/* and anything new) gets "method not found", so the agent uses its own tools. A line over
// 1 MiB is dropped. Nothing here grants a permission: the handler decides, and the plugin's handler never
// answers "allow" on its own.
import { createInterface } from "node:readline";
import type { Readable, Writable } from "node:stream";

export const MAX_LINE = 1024 * 1024;
export const CLIENT_METHODS = ["initialize", "session/new", "session/load", "session/prompt"] as const;
export const CLIENT_NOTIFICATIONS = ["session/cancel"] as const;
export const METHOD_NOT_FOUND = -32601;

type Id = number | string;
export interface AcpHandlers {
  /** session/update notification params. */
  update(params: unknown): void;
  /** session/request_permission params; resolve with the result object to send back. */
  permission(params: unknown): Promise<unknown>;
  /** A line that was dropped or not JSON-RPC (for the journal, never the text itself). */
  problem?(why: string): void;
}

export class AcpLink {
  #next = 1;
  readonly #pending = new Map<Id, { resolve(v: unknown): void; reject(e: Error): void }>();
  readonly #out: Writable;
  readonly #h: AcpHandlers;
  #closed = false;

  constructor(input: Readable, output: Writable, handlers: AcpHandlers) {
    this.#out = output;
    this.#h = handlers;
    const rl = createInterface({ input, crlfDelay: Infinity });
    rl.on("line", (line) => this.#line(line));
    rl.on("close", () => {
      this.#closed = true;
      for (const p of this.#pending.values()) p.reject(new Error("the agent closed the link"));
      this.#pending.clear();
    });
  }

  /** Send a request on the client list and wait for its result. */
  request(method: (typeof CLIENT_METHODS)[number], params: unknown): Promise<unknown> {
    if (!(CLIENT_METHODS as readonly string[]).includes(method)) return Promise.reject(new Error(`not a client method: ${method}`));
    if (this.#closed) return Promise.reject(new Error("the agent closed the link"));
    const id = this.#next++;
    return new Promise((resolve, reject) => {
      this.#pending.set(id, { resolve, reject });
      this.#send({ jsonrpc: "2.0", id, method, params });
    });
  }

  notify(method: (typeof CLIENT_NOTIFICATIONS)[number], params: unknown): void {
    if (!(CLIENT_NOTIFICATIONS as readonly string[]).includes(method)) throw new Error(`not a client notification: ${method}`);
    this.#send({ jsonrpc: "2.0", method, params });
  }

  #send(msg: object): void {
    if (!this.#closed) this.#out.write(`${JSON.stringify(msg)}\n`);
  }

  #line(line: string): void {
    if (line.length > MAX_LINE) return this.#h.problem?.("line over 1 MiB dropped");
    if (line.trim() === "") return;
    let m: Record<string, unknown>;
    try {
      const v: unknown = JSON.parse(line);
      if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Error();
      m = v as Record<string, unknown>;
    } catch {
      return this.#h.problem?.("a line that is not JSON");
    }
    const id = m["id"];
    const hasId = typeof id === "number" || typeof id === "string";
    if (typeof m["method"] === "string") {
      const method = m["method"];
      if (!hasId) {
        if (method === "session/update") this.#h.update(m["params"]);
        return;
      }
      if (method !== "session/request_permission") return this.#send({ jsonrpc: "2.0", id, error: { code: METHOD_NOT_FOUND, message: "ZenArch does not offer this method" } });
      this.#h.permission(m["params"]).then(
        (result) => this.#send({ jsonrpc: "2.0", id, result }),
        () => this.#send({ jsonrpc: "2.0", id, error: { code: -32603, message: "no answer" } }),
      );
      return;
    }
    if (!hasId) return this.#h.problem?.("a message with no method and no id");
    const p = this.#pending.get(id);
    if (p === undefined) return;
    this.#pending.delete(id);
    if (m["error"] !== undefined) {
      const e = m["error"] as { message?: unknown };
      p.reject(new Error(typeof e?.message === "string" ? e.message.slice(0, 200) : "agent error"));
    } else p.resolve(m["result"]);
  }
}

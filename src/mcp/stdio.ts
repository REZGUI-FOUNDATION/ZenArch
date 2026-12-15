// Newline-delimited JSON-RPC over stdio (part 2 of #104). Only JSON-RPC lines go to stdout.
import { createInterface } from "node:readline";
import type { Readable, Writable } from "node:stream";
import { errorReply, handleAction, handleMessage, PARSE_ERROR, type ToolSet } from "./protocol.ts";

/** Writes one JSON line to the output. The only writer: replies and notifications never interleave. */
export type Send = (message: object) => void;
/** Starts a background pump once the client is initialized; returns its stop function. */
export type StartChannel = (send: Send) => () => void;

/** Serve until `input` ends. Each reply is one line of JSON on `output`; nothing else is written there. */
export async function serveStdio(tools: ToolSet, input: Readable = process.stdin, output: Writable = process.stdout, channel?: StartChannel): Promise<void> {
  const send: Send = (message) => void output.write(JSON.stringify(message) + "\n");
  const lines = createInterface({ input, crlfDelay: Infinity });
  let stop: (() => void) | undefined;
  try {
    for await (const raw of lines) {
      const line = raw.trim();
      if (line === "") continue;
      let reply: object | undefined;
      try {
        const msg: unknown = JSON.parse(line);
        if (channel !== undefined && stop === undefined && (msg as { method?: unknown } | null)?.method === "notifications/initialized") stop = channel(send);
        reply = (await handleAction(msg, tools)) ?? handleMessage(msg, tools);
      } catch (e) {
        reply = e instanceof SyntaxError ? errorReply(null, PARSE_ERROR, "Parse error") : errorReply(null, -32603, "Internal error");
        if (!(e instanceof SyntaxError)) process.stderr.write(`zenarch mcp: ${e instanceof Error ? e.message : String(e)}\n`);
      }
      if (reply !== undefined) send(reply);
    }
  } finally {
    stop?.();
  }
}

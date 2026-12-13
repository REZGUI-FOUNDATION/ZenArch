// Newline-delimited JSON-RPC over stdio (part 2 of #104). Only replies go to stdout.
import { createInterface } from "node:readline";
import type { Readable, Writable } from "node:stream";
import { errorReply, handleMessage, PARSE_ERROR, type ToolSet } from "./protocol.ts";

/** Serve until `input` ends. Each reply is one line of JSON on `output`; nothing else is written there. */
export async function serveStdio(tools: ToolSet, input: Readable = process.stdin, output: Writable = process.stdout): Promise<void> {
  const lines = createInterface({ input, crlfDelay: Infinity });
  for await (const raw of lines) {
    const line = raw.trim();
    if (line === "") continue;
    let reply: object | undefined;
    try {
      reply = handleMessage(JSON.parse(line), tools);
    } catch (e) {
      reply = e instanceof SyntaxError ? errorReply(null, PARSE_ERROR, "Parse error") : errorReply(null, -32603, "Internal error");
      if (!(e instanceof SyntaxError)) process.stderr.write(`zenarch mcp: ${e instanceof Error ? e.message : String(e)}\n`);
    }
    if (reply !== undefined) output.write(JSON.stringify(reply) + "\n");
  }
}

// Test helpers for the assistant chat: a fake OpenAI-compatible gateway and a ZenArch server whose chat talks to it.
import { createServer, request } from "node:http";
import type { IncomingMessage, Server, ServerResponse } from "node:http";
import { mkdtempSync, rmSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import path from "node:path";
import { saveSettings } from "../src/core/local-model.ts";
import { assistantRoute } from "../src/server/assistant-route.ts";
import { startServer } from "../src/server/http.ts";

export const KEY = ["fake", "assistant", "SECRET", "value"].join("-");

export interface Posted { path: string; auth: string | undefined; json: Record<string, unknown> }
/** `n` counts the chat requests so far, from 1. */
export type Handler = (req: Posted, res: ServerResponse, n: number) => void;

export async function fakeGateway(handler: Handler): Promise<{ url: string; posts: Posted[]; close(): Promise<void> }> {
  const posts: Posted[] = [];
  const server: Server = createServer((q: IncomingMessage, res) => {
    let raw = "";
    q.on("data", (c) => (raw += c));
    q.on("end", () => {
      const posted: Posted = { path: q.url ?? "", auth: q.headers.authorization, json: raw === "" ? {} : (JSON.parse(raw) as Record<string, unknown>) };
      posts.push(posted);
      handler(posted, res, posts.length);
    });
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", () => r()));
  const port = (server.address() as AddressInfo).port;
  return { url: `http://127.0.0.1:${port}/v1`, posts, close: () => new Promise<void>((r) => { server.closeAllConnections(); server.close(() => r()); }) };
}

export const sse = (res: ServerResponse): void => void res.writeHead(200, { "content-type": "text/event-stream" });
export const chunk = (res: ServerResponse, delta: Record<string, unknown>): void => void res.write(`data: ${JSON.stringify({ choices: [{ delta }] })}\n\n`);
export const text = (res: ServerResponse, content: string): void => chunk(res, { content });
export const done = (res: ServerResponse): void => void res.end("data: [DONE]\n\n");
/** One streamed piece of a tool call. */
export const toolPiece = (res: ServerResponse, index: number, piece: { id?: string; name?: string; args?: string }): void =>
  chunk(res, { tool_calls: [{ index, ...(piece.id === undefined ? {} : { id: piece.id, type: "function" }), function: { ...(piece.name === undefined ? {} : { name: piece.name }), ...(piece.args === undefined ? {} : { arguments: piece.args }) } }] });

export interface Chat {
  home: string;
  /** POST a chat message; the ndjson lines. `stopWhen` closes the connection (the Stop) once a line matches. */
  ask(message: string, stopWhen?: (line: Record<string, unknown>) => boolean): Promise<Record<string, unknown>[]>;
  close(): Promise<void>;
}

export async function startChat(gatewayUrl: string, key: string | undefined = KEY, prefix = "zen-assist-"): Promise<Chat> {
  const home = mkdtempSync(path.join(tmpdir(), prefix));
  const s = await startServer({ home, port: 0, token: "tok", routes: [assistantRoute(home)] });
  saveSettings(home, { endpoint: gatewayUrl, enabled: true, model: "m", ...(key === undefined ? {} : { key }) });
  return {
    home,
    ask: (message, stopWhen) => new Promise((resolve) => {
      const lines: Record<string, unknown>[] = [];
      let buffer = "";
      const req = request({ host: "127.0.0.1", port: s.port, path: "/api/chat/local", method: "POST", headers: { host: `127.0.0.1:${s.port}`, "x-zenarch-token": "tok", origin: `http://127.0.0.1:${s.port}`, "sec-fetch-site": "same-origin", "content-type": "application/json" } }, (res) => {
        res.on("data", (c: Buffer) => {
          buffer += c.toString("utf8");
          const parts = buffer.split("\n");
          buffer = parts.pop() ?? "";
          for (const p of parts) {
            if (p === "") continue;
            const line = JSON.parse(p) as Record<string, unknown>;
            lines.push(line);
            if (stopWhen?.(line) === true) {
              req.destroy();
              resolve(lines);
            }
          }
        });
        res.on("end", () => resolve(lines));
        res.on("close", () => resolve(lines));
      });
      req.on("error", () => resolve(lines));
      req.end(JSON.stringify({ text: message }));
    }),
    close: async () => {
      await s.close();
      rmSync(home, { recursive: true, force: true });
    },
  };
}

// Read-only OpenClaw gateway client (task P5-022; design docs/design/P5-001-second-orchestrator.md).
// Loopback ws:// only. Frames and handshake as seen on OpenClaw 2026.12.12 (docs/gateway/protocol/*.md in
// that package, read 15/12/2026): the gateway sends event `connect.challenge` { nonce, ts }; the client
// answers req `connect` (protocol 4, client.mode "cli", role "operator", scope `operator.read`) with a
// signed device; then req/res frames. Only the methods on READ_METHODS are ever sent. The device token in
// `hello-ok` is dropped, never kept (board Q13). Node 22+ has a global WebSocket client.
import { type Device, signChallenge } from "./device.ts";

export const READ_METHODS = ["sessions.list", "agents.list"] as const;
export type ReadMethod = (typeof READ_METHODS)[number];
const CLIENT = { id: "cli", version: "0.1.0", mode: "cli" } as const;
const ROLE = "operator";
const SCOPES = ["operator.read"] as const;
export const TIMEOUT_MS = 10_000;

/** What the client needs from a socket; the global WebSocket fits. */
export interface Socket {
  send(text: string): void;
  close(): void;
  onmessage: ((e: { data: unknown }) => void) | null;
  onerror: ((e: unknown) => void) | null;
  onclose: ((e: unknown) => void) | null;
}

/** A gateway URL ZenArch may open: ws:// on loopback only. */
export function loopbackUrl(text: string): URL {
  const url = new URL(text);
  if (url.protocol !== "ws:") throw new Error("only ws:// on this PC");
  if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname)) throw new Error(`loopback only, not ${url.hostname}`);
  return url;
}

/** Connect, sign the challenge, ask the read methods, close. Resolves with each method's payload. */
export function readGateway(url: string, device: Device, methods: readonly ReadMethod[], o: { open?: (url: string) => Socket; timeoutMs?: number; platform?: string; token?: string } = {}): Promise<Partial<Record<ReadMethod, unknown>>> {
  for (const m of methods) if (!(READ_METHODS as readonly string[]).includes(m)) return Promise.reject(new Error(`not a read method: ${m}`));
  let target: URL;
  try {
    target = loopbackUrl(url);
  } catch (e) {
    return Promise.reject(e);
  }
  const ws = (o.open ?? ((u) => new WebSocket(u) as unknown as Socket))(target.href);
  const out: Partial<Record<ReadMethod, unknown>> = {};
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (error?: Error) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      ws.onmessage = ws.onerror = ws.onclose = null;
      ws.close();
      if (error) reject(error);
      else resolve(out);
    };
    const timer = setTimeout(() => finish(new Error("the gateway did not answer in time")), o.timeoutMs ?? TIMEOUT_MS);
    ws.onerror = () => finish(new Error("cannot reach the gateway"));
    ws.onclose = () => finish(new Error("the gateway closed the connection"));
    ws.onmessage = (e) => {
      let f: { type?: unknown; event?: unknown; id?: unknown; ok?: unknown; payload?: unknown; error?: { code?: unknown } };
      try {
        f = JSON.parse(String(e.data)) as typeof f;
      } catch {
        return finish(new Error("the gateway sent a frame that is not JSON"));
      }
      if (f.type === "event" && f.event === "connect.challenge") {
        const p = (f.payload ?? {}) as { nonce?: unknown; ts?: unknown };
        if (typeof p.nonce !== "string" || typeof p.ts !== "number") return finish(new Error("a challenge with no nonce"));
        const signed = signChallenge(device, { clientId: CLIENT.id, clientMode: CLIENT.mode, role: ROLE, scopes: SCOPES, nonce: p.nonce, ts: p.ts, platform: o.platform ?? process.platform, ...(o.token !== undefined ? { token: o.token } : {}) });
        const params = { minProtocol: 4, maxProtocol: 4, client: { ...CLIENT, platform: o.platform ?? process.platform }, role: ROLE, scopes: SCOPES, caps: [], commands: [], permissions: {}, device: signed, ...(o.token !== undefined ? { auth: { token: o.token } } : {}) };
        return ws.send(JSON.stringify({ type: "req", id: "connect", method: "connect", params }));
      }
      if (f.type !== "res") return;
      if (f.ok !== true) return finish(new Error(`the gateway refused ${String(f.id)}: ${String(f.error?.code ?? "error")}`));
      if (f.id === "connect") {
        for (const m of methods) ws.send(JSON.stringify({ type: "req", id: m, method: m, params: {} }));
        if (methods.length === 0) finish();
        return;
      }
      if (typeof f.id === "string" && (methods as readonly string[]).includes(f.id)) {
        out[f.id as ReadMethod] = f.payload;
        if (methods.every((m) => m in out)) finish();
      }
    };
  });
}

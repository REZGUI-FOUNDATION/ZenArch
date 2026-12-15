// TEMPLATE: the read client of your tool. Keep these three rules: GET only, loopback only, a timeout.
// Replace "example" with your tool's name and the paths with its real read API (cite its docs page).
const LOOPBACK = new Set(["127.0.0.1", "localhost", "[::1]"]);

export class ExampleClient {
  readonly base: URL;
  readonly timeoutMs: number;

  constructor(baseUrl = "http://127.0.0.1:3999", timeoutMs = 10_000) {
    this.base = new URL(baseUrl);
    this.timeoutMs = timeoutMs;
    if (this.base.protocol !== "http:" || !LOOPBACK.has(this.base.hostname)) throw new Error("the example adapter reads only a loopback http address");
  }

  /** One GET of the tool's API. No key, token or cookie is ever sent (AGENTS.md rule 4). */
  async get(path: string): Promise<unknown> {
    const res = await fetch(new URL(path, this.base), { method: "GET", redirect: "error", signal: AbortSignal.timeout(this.timeoutMs) });
    if (!res.ok) throw new Error(`GET ${path}: HTTP ${res.status}`);
    return res.json();
  }
}

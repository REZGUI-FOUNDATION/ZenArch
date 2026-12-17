// Phone access from the PC (task P6-014, design docs/design/P6-001-phone-access.md): the routes the Settings
// card uses on the 127.0.0.1 listener, and the control of the phone listener (P6-003), which starts, stops
// and restarts as the human changes the settings. GET /api/phone: the settings, the private addresses of this
// PC and the paired phones. POST /api/phone: change the settings (phone.ts). POST /api/phone/code: show a
// pairing code. POST /api/phone/revoke: revoke a phone. All writes are the human's, through the shared checks.
// None of these paths is on the phone allow-list: a phone never changes phone access or pairing.
import { clearProblem, reportProblem } from "../core/problem-log.ts";
import { addressProblem, isPrivateAddress, localAddresses, phoneReason, readPhoneSettings, setPhoneSettings } from "../core/phone.ts";
import { listPhones, type PairingCodes, revokePhone } from "../core/phones.ts";
import type { Route } from "./http.ts";
import { pairRoute } from "./pair-route.ts";
import { type PhoneListener, phoneSitrepRoute, startPhoneListener } from "./phone-listener.ts";
import { readJsonWrite, reply } from "./write.ts";

export const PHONE_PATHS = ["/api/phone", "/api/phone/code", "/api/phone/revoke"] as const;
const HUMAN = { kind: "human" } as const;
type Audit = (e: { action: string; detail: Record<string, unknown> }) => void;

/** The phone listener, started from phone.json: off by default; on only with a private address on this PC.
 *  A failed start is audited and leaves the 127.0.0.1 listener running alone. */
export class PhoneControl {
  #listener: PhoneListener | undefined;
  readonly #home: string;
  readonly #codes: PairingCodes;
  readonly #routes: () => Route[];
  readonly #audit: Audit;

  constructor(home: string, codes: PairingCodes, routes: () => Route[], audit: Audit) {
    this.#home = home;
    this.#codes = codes;
    this.#routes = routes;
    this.#audit = audit;
  }

  get listener(): PhoneListener | undefined {
    return this.#listener;
  }

  /** Stop the running listener, then start one from the saved settings, if they say on. */
  async restart(): Promise<void> {
    await this.stop();
    let settings: ReturnType<typeof readPhoneSettings>;
    try {
      settings = readPhoneSettings(this.#home);
    } catch (e) {
      reportProblem("ZEN-PHONE-01");
      return this.#audit({ action: "phone.listen-failed", detail: { reason: (e as Error).message } }); // damaged: the phone stays off
    }
    if (!settings.on || settings.address === undefined) return void clearProblem("ZEN-PHONE-01");
    const problem = addressProblem(settings.address, localAddresses());
    if (problem !== undefined) reportProblem("ZEN-PHONE-01");
    if (problem !== undefined) return this.#audit({ action: "phone.listen-failed", detail: { reason: problem } });
    try {
      this.#listener = await startPhoneListener({ home: this.#home, address: settings.address, port: settings.port, pair: pairRoute(this.#home, this.#codes), routes: [phoneSitrepRoute(this.#home), ...this.#routes()] });
      clearProblem("ZEN-PHONE-01");
      this.#audit({ action: "phone.listen", detail: { address: settings.address, port: this.#listener.port, secure: this.#listener.secure } });
    } catch (e) {
      reportProblem("ZEN-PHONE-01");
      this.#audit({ action: "phone.listen-failed", detail: { reason: (e as Error).message } });
    }
  }

  async stop(): Promise<void> {
    const l = this.#listener;
    this.#listener = undefined;
    await l?.close();
  }
}

/** What the Settings card shows: never a token or a token hash. */
export function phoneView(home: string, control: PhoneControl) {
  return { settings: readPhoneSettings(home), addresses: localAddresses().filter(isPrivateAddress), phones: listPhones(home), listening: control.listener !== undefined, secure: control.listener?.secure ?? false };
}

export function phoneRoute(home: string, codes: PairingCodes, control: PhoneControl): Route {
  return async (req, res, url) => {
    if (!(PHONE_PATHS as readonly string[]).includes(url.pathname)) return false;
    if (url.pathname === "/api/phone" && req.method === "GET") return reply(res, 200, phoneView(home, control));
    if (req.method !== "POST") return reply(res, 405, { error: "GET or POST only" });
    const body = await readJsonWrite(req, res);
    if (body === undefined) return true;
    const b = (typeof body === "object" && body !== null && !Array.isArray(body) ? body : {}) as Record<string, unknown>;
    try {
      if (url.pathname === "/api/phone/code") return reply(res, 200, codes.create(home, HUMAN));
      if (url.pathname === "/api/phone/revoke") return reply(res, 200, { phone: revokePhone(home, HUMAN, String(b["id"])) });
      const { on, address, port, cert, key } = b;
      setPhoneSettings(home, HUMAN, { on, address, port, cert, key });
      await control.restart();
      return reply(res, 200, phoneView(home, control));
    } catch (e) {
      const error = e instanceof Error ? e.message : "refused";
      const code = phoneReason(error);
      return reply(res, 400, { error, ...(code === undefined ? {} : { code }) });
    }
  };
}

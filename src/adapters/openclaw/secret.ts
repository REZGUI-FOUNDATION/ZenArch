// The shared secret of an OpenClaw gateway in token mode (task P5-024, board 15/12/2026, Q10: like the local
// model key, an owner-only file in the ZenArch home, loopback only, never logged, never sent to the browser).
// OpenClaw reads it from connect.params.auth.token, and the client signs it into the device payload; checked
// on a real loopback gateway started with `--auth token` (15/12/2026): no token and a wrong one are refused.
// Only the human sets or removes it; the audit line names the action, never the value.
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";

import { AuditLog } from "../../core/audit.ts";
import type { Source } from "../../core/control.ts";
import { resolveInside } from "../../core/paths.ts";

/** Ends in .key, so a backup leaves it out (core/backup.ts). */
export const SECRET_FILE = "openclaw-gateway.key";

/** The saved token, or undefined when none is set. */
export function readGatewaySecret(home: string): string | undefined {
  const file = resolveInside(home, SECRET_FILE);
  if (!existsSync(file)) return undefined;
  const value = readFileSync(file, "utf8").trim();
  return value === "" ? undefined : value;
}

/** Save (a non-empty value) or remove (undefined) the token. Human only; audited without the value. */
export function setGatewaySecret(home: string, source: Source, value: string | undefined, now: Date = new Date()): void {
  const audit = new AuditLog(home);
  const who = `${source.kind}${source.id ? `:${source.id}` : ""}`;
  if (source.kind !== "human") {
    audit.append({ actor: who, action: "openclaw.secret.refused", detail: { reason: "only the human sets the gateway secret" } }, { at: now });
    throw new Error(`only the human sets the OpenClaw gateway secret, not ${source.kind}`);
  }
  const file = resolveInside(home, SECRET_FILE);
  if (value === undefined) {
    rmSync(file, { force: true });
    audit.append({ actor: who, action: "openclaw.secret.remove" }, { at: now });
    return;
  }
  const token = value.trim();
  if (token === "" || token.length > 512 || /[\r\n]/.test(token)) throw new Error("the gateway secret must be one line of 1 to 512 characters");
  mkdirSync(home, { recursive: true, mode: 0o700 });
  writeFileSync(file, `${token}\n`, { mode: 0o600 });
  chmodSync(file, 0o600);
  audit.append({ actor: who, action: "openclaw.secret.set" }, { at: now });
}

// The answer proof of the decision hook (P2-119, design docs/design/P2-118-answer-proof.md, issue #331).
// The server makes a fresh 32-byte key at each start in <home>/decisions/answer.key (owner-only) and signs
// each answer with HMAC-SHA256 over its id, behavior and message. The hook obeys only a matching mac.
// An agent with the user's own rights can still read the key and sign: the note says so plainly.
// Zero dependencies, so the hook runs it with `node` alone and the server imports the same code.
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { replaceFile } from "./replace-file.mjs";

const KEY = /^[0-9a-f]{64}$/;

/** The key file under a data home. */
export const keyFile = (home) => path.join(home, "decisions", "answer.key");

/** The mac (hex) of one answer. `message` counts only when it is a non-empty string. */
export function answerMac(key, id, behavior, message) {
  return createHmac("sha256", Buffer.from(key, "hex")).update(`v1\n${id}\n${behavior}\n${typeof message === "string" ? message : ""}`).digest("hex");
}

/** True when `mac` is the mac of this answer under `key`. Constant time; anything malformed is false. */
export function macMatches(key, id, behavior, message, mac) {
  if (typeof key !== "string" || !KEY.test(key) || typeof mac !== "string" || !KEY.test(mac)) return false;
  return timingSafeEqual(Buffer.from(answerMac(key, id, behavior, message), "hex"), Buffer.from(mac, "hex"));
}

/** The key in the key file, or undefined when it is missing or malformed. */
export function readKey(home) {
  try {
    const text = readFileSync(keyFile(home), "utf8").trim();
    return KEY.test(text) ? text : undefined;
  } catch {
    // silent: no readable key: the answer is not signed, and the hook ignores an unsigned answer
    return undefined;
  }
}

/** Write a new key (temp file + rename, owner-only) and return it. Answers signed before no longer match. */
export function newKey(home) {
  const key = randomBytes(32).toString("hex");
  const file = keyFile(home);
  mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  const temp = `${file}.${process.pid}.${randomBytes(4).toString("hex")}.tmp`;
  writeFileSync(temp, `${key}\n`, { mode: 0o600 });
  replaceFile(temp, file);
  return key;
}

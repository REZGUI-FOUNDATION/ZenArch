// Secret scanner: replaces keys, tokens, passwords and private key blocks with [REDACTED:<type>].
// Zero dependencies and plain ES module: Claude Code runs sensors directly as `node <file>`,
// so this file must never import .ts files or packages. Typed for the core by secrets.d.mts.
// Every pattern is our own, written from the public shape of each credential (prefix + length).
// All quantifiers are bounded, so a long input cannot cause catastrophic backtracking.
// Over-redacting is accepted (privacy fails closed); the patterns avoid ordinary text:
// a git sha, a UUID or prose never matches because each needs a distinctive prefix.
// Hook and statusLine field names are not used here; docs are cited in the sensors that read them.

const B64 = "A-Za-z0-9+/=_-";

// Order matters: the first pattern that matches a piece of text wins.
// A string entry is the replacement; a function gets the match groups and returns it.
const RULES = [
  ["private-key", /-----BEGIN [A-Z ]{0,30}PRIVATE KEY-----[\s\S]{0,12000}?-----END [A-Z ]{0,30}PRIVATE KEY-----/g],
  // A block with no END line within the limit (cut off, or too long): redact the header and
  // every base64 or space character after it, with no length limit, so no key material is
  // ever returned. One character class, so the work stays linear.
  ["private-key", new RegExp(`-----BEGIN [A-Z ]{0,30}PRIVATE KEY-----[\\s${B64}]*`, "g")],
  ["url-credentials", /\b([a-z][a-z0-9+.-]{1,20}:\/\/)[^\s:@/?#"'<>]{1,200}:[^\s@/?#"'<>]{1,200}@/gi, "$1[REDACTED:url-credentials]@"],
  ["anthropic-key", /(?<![A-Za-z0-9_-])sk-ant-[A-Za-z0-9_-]{20,250}/g],
  ["openai-key", /(?<![A-Za-z0-9_-])sk-(?:proj-|svcacct-|admin-)[A-Za-z0-9_-]{20,250}/g],
  ["openai-key", /(?<![A-Za-z0-9_-])sk-[A-Za-z0-9]{32,100}(?![A-Za-z0-9])/g],
  ["github-token", /(?<![A-Za-z0-9_])github_pat_[A-Za-z0-9_]{22,255}/g],
  ["github-token", /(?<![A-Za-z0-9_])gh[pousr]_[A-Za-z0-9]{36,255}/g],
  ["aws-access-key-id", /(?<![A-Z0-9])(?:AKIA|ASIA)[A-Z0-9]{16}(?![A-Z0-9])/g],
  ["slack-token", /(?<![A-Za-z0-9-])xox[abprs]-[A-Za-z0-9-]{10,200}/g],
  ["slack-token", /(?<![A-Za-z0-9-])xapp-[A-Za-z0-9-]{10,200}/g],
  ["google-api-key", /(?<![A-Za-z0-9_-])AIza[A-Za-z0-9_-]{35}(?![A-Za-z0-9_-])/g],
  ["stripe-key", /(?<![A-Za-z0-9_])[sr]k_(?:live|test)_[A-Za-z0-9]{16,99}/g],
  ["npm-token", /(?<![A-Za-z0-9_])npm_[A-Za-z0-9]{36}(?![A-Za-z0-9])/g],
  ["jwt", /(?<![A-Za-z0-9_-])eyJ[A-Za-z0-9_-]{8,2000}\.eyJ[A-Za-z0-9_-]{8,2000}\.[A-Za-z0-9_-]{5,1000}/g],
  // In an Authorization header the bearer value is always a credential, letters only or not.
  ["bearer-token", /\b(Authorization["']?\s*[:=]\s*["']?Bearer +)[A-Za-z0-9._~+/=-]{1,500}/gi, "$1[REDACTED:bearer-token]"],
  // Elsewhere, "Bearer <token>": the token must hold a digit or a symbol, so "Bearer bonds" stays.
  ["bearer-token", /\b(Bearer +)(?=[A-Za-z0-9._~+/=-]{0,500}[0-9._~+/=-])[A-Za-z0-9._~+/=-]{8,500}/g, "$1[REDACTED:bearer-token]"],
  ["basic-auth", /\b(Authorization["']?\s*[:=]\s*["']?Basic +)[A-Za-z0-9+/]{8,500}={0,2}/gi, "$1[REDACTED:basic-auth]"],
  // password=..., "password": "...", secret: '...'. The key name stays, the value goes.
  ["password", /\b((?:password|passwd|pwd|secret|client[_-]?secret|api[_-]?key|apikey|(?:access|auth|refresh)[_-]?token)["']?\s*[:=]\s*)(?:"(?:[^"\\\n]|\\.){1,500}"?|'(?:[^'\\\n]|\\.){1,500}'?|(?!\[REDACTED)[^\s"',;&]{6,500})/gi, "$1[REDACTED:password]"],
];

// Key names whose whole value is secret, compared with "_" and "-" removed, lower case.
const SECRET_KEY_ENDINGS = ["password", "passwd", "secret", "token", "apikey", "authorization", "cookie", "setcookie"];
// Short names that are secret only as the whole key.
const SECRET_KEY_NAMES = ["pwd"];
const MAX_DEPTH = 50;

// A plain assignment to "__proto__" would change the prototype; define an own property instead.
function setOwn(target, key, value) {
  Object.defineProperty(target, key, { value, enumerable: true, writable: true, configurable: true });
}

function add(found, type, n = 1) {
  found[type] = (found[type] ?? 0) + n;
}

/** Replace every secret in a string. Returns the new text and a count per type found. */
export function redact(text) {
  const found = {};
  let out = String(text);
  for (const [type, pattern, replacement] of RULES) {
    out = out.replace(pattern, (...args) => {
      add(found, type);
      if (replacement === undefined) return `[REDACTED:${type}]`;
      // Expand $1 style groups of the replacement by hand (args: match, g1.., offset, string).
      return replacement.replace(/\$(\d)/g, (_m, i) => args[Number(i)] ?? "");
    });
  }
  return { text: out, found };
}

/** True when the key name says its value is a secret (password, token, api_key, cookie...). */
export function isSecretKey(key) {
  const name = String(key).replace(/[_-]/g, "").toLowerCase();
  return SECRET_KEY_NAMES.includes(name) || SECRET_KEY_ENDINGS.some((ending) => name.endsWith(ending));
}

/**
 * Copy a JSON-like value with every string redacted; objects and arrays are walked.
 * A string or object under a secret-looking key is replaced whole. The input is never changed.
 */
export function redactDeep(value) {
  const found = {};
  const seen = new WeakSet();
  const walk = (v, depth) => {
    if (typeof v === "string") {
      const r = redact(v);
      for (const [type, n] of Object.entries(r.found)) add(found, type, n);
      return r.text;
    }
    if (v === null || typeof v !== "object") return v;
    if (depth >= MAX_DEPTH || seen.has(v)) return "[TRUNCATED]";
    seen.add(v);
    let result;
    if (Array.isArray(v)) {
      result = v.map((item) => walk(item, depth + 1));
    } else {
      result = {};
      for (const [key, item] of Object.entries(v)) {
        const secretValue = (typeof item === "string" && item !== "") || (item !== null && typeof item === "object");
        if (isSecretKey(key) && secretValue) {
          add(found, "secret-field");
          setOwn(result, key, "[REDACTED:secret-field]");
        } else {
          setOwn(result, key, walk(item, depth + 1));
        }
      }
    }
    seen.delete(v);
    return result;
  };
  return { value: walk(value, 0), found };
}

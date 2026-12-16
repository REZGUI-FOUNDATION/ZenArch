// Does this MCP tool spend money? By its name alone (P2-117): the policy promises that spending asks in both modes, and
// nobody marks tools by hand. A wrong yes costs one question; a tool with an innocent name is not seen. Pure.
const READS = new Set(["get", "list", "search", "read", "retrieve", "fetch", "find", "describe", "show", "view", "check", "count", "lookup", "query", "export", "download", "calculate", "estimate", "preview", "validate"]);
const MONEY = new Set(["pay", "payment", "payments", "payout", "payouts", "purchase", "purchases", "buy", "charge", "charges", "refund", "refunds", "withdraw", "withdrawal", "donate", "donation", "topup"]);
/** One word of each list together. */
const PAIRS = [
  [["order", "orders", "trade", "trades"], ["place", "create", "submit", "execute"]],
  [["money", "funds", "crypto"], ["send", "transfer", "move"]],
  [["checkout"], ["cart", "order", "session", "complete"]],
];
/** Servers whose every change is about money. */
const SERVERS = new Set(["stripe", "paypal", "square", "braintree", "adyen", "mollie", "paddle", "lemonsqueezy", "revolut", "coinbase", "binance", "kraken", "alpaca"]);

const wordsOf = (text) => text.replace(/([a-z0-9])([A-Z])/g, "$1 $2").toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);

/** True when the MCP tool `mcp__<server>__<tool>` looks like one that spends or moves money. */
export function spendsMoney(tool) {
  const [prefix, server, ...rest] = tool.split("__");
  if (prefix !== "mcp" || server === undefined || rest.length === 0) return false;
  const host = [...wordsOf(server), ...wordsOf(server.toLowerCase())]; // PayPal is one word too
  const words = wordsOf(rest.join("_"));
  while (words.length > 1 && host.includes(words[0])) words.shift(); // stripe_list_charges on the server stripe
  if (words.length === 0 || READS.has(words[0])) return false;
  const has = (list) => list.some((w) => words.includes(w));
  return host.some((w) => SERVERS.has(w)) || words.some((w) => MONEY.has(w)) || PAIRS.some(([a, b]) => has(a) && has(b));
}

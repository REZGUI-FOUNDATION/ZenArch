// The signs of each tool ZenArch looks for on this computer (P6-144, design docs/design/P6-139-nothing-silent.md part 2).
// Three signs, in this order: a loopback address answers, a command is on the PATH, the tool's data folder exists.
// Product names are data here only (AGENTS.md rule 8). Every entry carries the page it was read from, and "[TO VERIFY]"
// where it is a guess or the page was not read in full. What could not be confirmed is left out. Read 17/12/2026.
// A command is never run. A folder is only tested for existing. The same table is written in docs/tools-search.md.

export interface AddressSign {
  /** Only a loopback origin: no other host is ever asked. */
  origin: string;
  path: string;
  /** True when the answer is really this tool's. A second sign: a status of 200 alone proves nothing. */
  sign: (body: string) => boolean;
  source: string;
}

export interface CommandSign { name: string; source: string }
export interface FolderSign { parts: readonly string[]; source: string }

export interface ToolSpec {
  /** The id of the catalog entry (src/adapters/catalog.json) or of an extra entry below. */
  id: string;
  /** True when an adapter exists. */
  supported: boolean;
  addresses: readonly AddressSign[];
  commands: readonly CommandSign[];
  folders: readonly FolderSign[];
}

/** A tool with an adapter that the catalog does not list (it is a gateway, not a catalog tool). */
export const EXTRA_ENTRIES = [
  { id: "openclaw", name: "OpenClaw", role: "agent gateway", url: "https://github.com/openclaw/openclaw" },
] as const;

const hasKey = (key: string) => (body: string): boolean => {
  try {
    const v: unknown = JSON.parse(body);
    return typeof v === "object" && v !== null && !Array.isArray(v) && key in v;
  } catch {
    // silent: an answer that is not JSON is not this tool's sign
    return false;
  }
};

export const TOOL_SPECS: readonly ToolSpec[] = [
  {
    id: "claude-code",
    supported: true,
    addresses: [],
    commands: [{ name: "claude", source: "https://code.claude.com/docs/en/setup" }],
    // The folder is CLAUDE_CONFIG_DIR when set, else ~/.claude (https://code.claude.com/docs/en/env-vars); see tool-discovery.ts.
    folders: [{ parts: [".claude"], source: "https://code.claude.com/docs/en/settings" }],
  },
  {
    id: "paperclip",
    supported: true,
    // "deploymentMode" is the key named in src/adapters/paperclip/client.ts for GET /api/health [TO VERIFY on the next Paperclip release].
    addresses: [{ origin: "http://127.0.0.1:3100", path: "/api/health", sign: hasKey("deploymentMode"), source: "https://github.com/paperclipai/paperclip (\"starts the UI and API at http://localhost:3100\"; the health key [TO VERIFY])" }],
    commands: [{ name: "paperclipai", source: "https://github.com/paperclipai/paperclip (npx paperclipai)" }],
    // The page names no data folder; ~/.paperclip is what an install leaves on a PC [TO VERIFY].
    folders: [{ parts: [".paperclip"], source: "[TO VERIFY] seen on an install, not in the docs" }],
  },
  {
    id: "openclaw",
    supported: true,
    // The Control UI is shown at http://127.0.0.1:18789 (docs/design/P5-001-second-orchestrator.md). The sign is the product name in its page [TO VERIFY].
    addresses: [{ origin: "http://127.0.0.1:18789", path: "/", sign: (b) => /openclaw/i.test(b.slice(0, 16_384)), source: "https://github.com/openclaw/openclaw/blob/main/docs/gateway/configuration.md [TO VERIFY] default port" }],
    commands: [{ name: "openclaw", source: "https://github.com/openclaw/openclaw (openclaw gateway --auth token, docs/openclaw.md)" }],
    folders: [{ parts: [".openclaw"], source: "[TO VERIFY] seen on an install, not in the docs read" }],
  },
  {
    id: "gemini-cli",
    supported: false,
    addresses: [],
    commands: [{ name: "gemini", source: "https://geminicli.com [TO VERIFY] the page read did not name the command" }],
    folders: [{ parts: [".gemini"], source: "https://geminicli.com/docs/reference/configuration/ (~/.gemini/settings.json)" }],
  },
  {
    id: "opencode",
    supported: false,
    addresses: [],
    commands: [{ name: "opencode", source: "https://opencode.ai [TO VERIFY] the page read did not name the command" }],
    folders: [{ parts: [".config", "opencode"], source: "https://opencode.ai/docs/config/ (~/.config/opencode/opencode.json)" }],
  },
  {
    id: "codex-cli",
    supported: false,
    addresses: [],
    commands: [{ name: "codex", source: "https://developers.openai.com/codex/config-basic (the command `codex`)" }],
    folders: [{ parts: [".codex"], source: "https://developers.openai.com/codex/config-basic (~/.codex/config.toml)" }],
  },
];

@AGENTS.md

# Claude Code notes
All rules live in AGENTS.md (imported above). Only Claude-specific notes go here.

- Claude works on this repository only as the unmodified, interactive Claude Code on a subscription. Never suggest the Agent SDK, API keys or `ANTHROPIC_BASE_URL` for ZenArch itself or for its adapters. The one use of `claude -p` is the board amendment of 18/12/2026 in AGENTS.md rule 4: the cockpit chat and plans run the user's own unmodified binary headless on the user's own login (`src/core/claude-headless.ts`); do not widen it.
- When you read Claude Code hooks or session files for an adapter, cite the official documentation page you used.

## Naming
See AGENTS.md, "Naming" (old names ACC and ZenarCh mean ZenArch).

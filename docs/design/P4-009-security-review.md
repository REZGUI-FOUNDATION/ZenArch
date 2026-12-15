# P4-009: security review

Task [P4-009](../../tasks/phase-4.md), milestone M4-I. Status: design, written 15/12/2026 by the phase 4 cloud run.

## Problem
Phase 4 ends with a security review of the whole core with no critical or high finding. A review by the same agents that wrote the code is not "outside eyes"; it can prepare the ground and fix what it finds.

## Recommendation
1. **Threat model** (`docs/threat-model.md`): what ZenArch protects (the user's files, keys in the ZenArch home, the agents' permission answers), who may attack (a web page in the same browser, another local user, a plugin, a prompt-injected agent), and where the doors are (loopback HTTP routes, the hook sensors, the MCP stdio server, plugins, the local model gateway).
2. **Internal pass by checklist**, one area per task, each finding filed as an issue with a severity (CVSS-like words: critical, high, medium, low):
   - server: Host, Origin and token checks, every write route, static file serving, SSE;
   - files: `resolveInside`, modes, temp-then-rename writes, symlinks;
   - sensors: hook input parsing, fail-open paths, decision files;
   - plugins: loader, isolation (P4-001), check (P4-002);
   - dependencies: `npm audit` and the SBOM job already in CI.
3. **Outside review**: who does it, and when, is a board choice (Q6; answer 15/12/2026: before 1.0, the internal pass is enough for 0.4.0). The milestone stays open until that review reports no critical or high finding.

## Split
Rows P4-057 to P4-059 in [tasks/phase-4.md](../../tasks/phase-4.md).

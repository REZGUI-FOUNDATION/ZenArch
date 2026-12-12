# Third-party notices

ZenArch writes its own code from ideas and does not copy code by default. This file is the **one place** that lists any board-approved exception, as the licenses require. Modifying copied code does not remove the obligation to list it here.

Rules (from [CONTRIBUTING.md](CONTRIBUTING.md#code-reuse)):
- No code copying by default: ZenArch writes everything itself from ideas. A rare exception needs explicit board approval, and only MIT or Apache-2.0 code can be considered.
- Never copy code under FSL, BSL, SSPL or another source-available license, or code with no license.
- Keep the original license header in the copied file, and add an entry below in the same pull request.
- For Apache-2.0 code: also keep any `NOTICE` text of the original project here, and mark the files you changed.

Runtime dependencies installed through npm are not copied code; their licenses are tracked by the package manager. Each one is license-checked before it is added and pinned to an exact version:
- `zod` 4.6.7: MIT, no dependencies of its own, no install scripts (checked with `npm view`, 12/12/2026). Source: https://github.com/colinhacks/zod

## Entries
*None yet. ZenArch contains no copied third-party code.*

Not copied code: `vendor/agent-orchestrator` (Agent Orchestrator, Apache-2.0, upstream commit 3445ab79) is a separate tool we run locally with our own patches in `patches/ao`. It is git-ignored and is not part of ZenArch's source.

<!--
Template for one entry:

### Project name
- Source: https://...
- License: MIT | Apache-2.0
- Copyright: Copyright (c) YEAR Holder
- Copied into: path/to/file.ts (lines or functions)
- Changes: what we modified
- Added in: #PR, YYYY-MM-DD
- License text:

```
(full license text of the project)
```
-->

# Third-party notices

ZenArch writes its own code from ideas and does not copy code by default. This file is the **one place** that lists any board-approved exception, as the licenses require. Modifying copied code does not remove the obligation to list it here.

Rules (from [CONTRIBUTING.md](CONTRIBUTING.md#code-reuse)):
- No code copying by default: ZenArch writes everything itself from ideas. A rare exception needs explicit board approval, and only MIT or Apache-2.0 code can be considered.
- Never copy code under FSL, BSL, SSPL or another source-available license, or code with no license.
- Keep the original license header in the copied file, and add an entry below in the same pull request.
- For Apache-2.0 code: also keep any `NOTICE` text of the original project here, and mark the files you changed.

Runtime dependencies installed through npm are not copied code; their licenses are tracked by the package manager. Each one is license-checked before it is added and pinned to an exact version:
- `zod` 4.6.7: MIT, no dependencies of its own, no install scripts (checked with `npm view`, 12/12/2026). Source: https://github.com/colinhacks/zod

## Fonts bundled with the UI

The UI build (`ui/dist`, part 1.9, #68) ships three font families, served from `127.0.0.1` and never from a CDN. They are not code. Each is under the SIL Open Font License 1.1; the build writes the full license texts to `ui/dist/licenses/fonts.txt` (from each package's `LICENSE` file). Only the subset files below are bundled; sizes are the files in each npm package, read with `ls` on 13/12/2026.

| Font | npm package (exact version) | Copyright | Files bundled |
| --- | --- | --- | --- |
| Inter | `@fontsource-variable/inter` 5.3.2 | Copyright 2016 The Inter Project Authors (https://github.com/rsms/inter) | Latin and Latin Extended, variable weight: 48,368 and 85,164 bytes |
| IBM Plex Sans Arabic | `@fontsource/ibm-plex-sans-arabic` 5.3.1 | Copyright 2019 IBM Corp. | Arabic subset, weights 400 and 600: 42,848 and 45,688 bytes |
| JetBrains Mono | `@fontsource-variable/jetbrains-mono` 5.3.1 | Copyright 2020 The JetBrains Mono Project Authors (https://github.com/JetBrains/JetBrainsMono) | Latin, variable weight: 40,404 bytes |

## Product icons on the connect screen

The tiles of the connect screen show each product's icon so that a person can tell the products apart (board approval of 18/12/2026; identification only, no endorsement). The files are in `ui/public/tools/`, are served from `127.0.0.1`, and the letter of the tile is the fallback. Each logo is a trademark of its owner. The files are not code; the license column is the license of the project that publishes the file. Sizes are the files in the repository, read with `ls` on 18/12/2026.

| File | Product | Source | License and notice |
| --- | --- | --- | --- |
| `omniroute.png` (7,230 bytes) | OmniRoute | `resources/assets/icon.png` of the installed OmniRoute 3.8.55 on the board's PC; project https://github.com/cheaper-inference/OmniRoute | MIT, Copyright (c) 2026 Cheaper Inference - Created by Diego Souza. OmniRoute and its logo belong to their owners. |
| `freellmapi.svg` (549 bytes) | FreeLLMAPI | `resources/client-dist/favicon.svg` of the installed FreeLLMAPI desktop app; project https://github.com/tashfeenahmed/freellmapi | MIT, Copyright (c) 2026 Tashfeen Ahmed. FreeLLMAPI and its logo belong to their owners. |
| `ollama.svg` (6,672 bytes) | Ollama | `docs/favicon.svg` of https://github.com/ollama/ollama (Ollama is not installed on the board's PC) | MIT, Copyright (c) Ollama. The Ollama name and logo belong to Ollama. |
| `claude.svg` (1,933 bytes) | Claude | https://github.com/simple-icons/simple-icons, `icons/claude.svg`; we only add `fill="#fff"` | The data of simple-icons is CC0 1.0. The Claude name and logo are trademarks of Anthropic, used here to identify the product. |
| `chatgpt.svg` (1,582 bytes) | ChatGPT (the OpenAI mark) | https://github.com/simple-icons/simple-icons, `icons/openai.svg` as published in the npm package `simple-icons` 13.21.0 (newer versions no longer list it [TO VERIFY]); we only add `fill="#fff"` | The data of simple-icons is CC0 1.0. The OpenAI and ChatGPT names and logos are trademarks of OpenAI, used here to identify the product. |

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

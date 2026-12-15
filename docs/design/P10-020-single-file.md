# P10-020: ZenArch as one file

Task [P10-020](../../tasks/phase-10.md), milestone M10-B. Status: design, written 15/12/2026 by the cloud run `phase-9-10`. Board question Q22 (signing) waits for the board: it needs accounts and certificates, which may cost money.

## Problem
A non-technical user should be able to download one file and run it, with no Node.js installed. Node can build a single executable application (SEA): a copy of the `node` binary with one script and its assets injected.

## Facts to check first [TO VERIFY each in the build row, on Node 24 and 26]
- How a SEA is built on each version: the `--experimental-sea-config` blob plus an injection step, or a built-in build flag in newer versions.
- Whether the entry script may be an ES module, or must be CommonJS.
- That `node:sqlite` loads inside a SEA (it is built into `node`, so it should).
- That assets added in the SEA config are read with `node:sea` `getAsset()`.
- Type stripping does not apply inside a SEA blob, so the entry must be plain JavaScript.

## Recommendation
1. **One bundle, with the tool we already have.** The server sources are TypeScript run by type stripping, and the SEA needs one JavaScript file. Vite is already a dependency of the UI build; its server-side build mode bundles `src/cli/main.ts` and `zod` into one file. No new dependency. If the injection step needs a package on Node 24, it is a dev dependency of the build script only, behind an issue (rule 3).
2. **The UI inside.** The files of `ui/dist/` become SEA assets; `static.ts` reads them through `getAsset()` when it runs as a SEA, and from disk otherwise. Same security headers, same path checks.
3. **Sensors stay files.** Claude Code runs the hooks as `node <file>`; a hook cannot run inside the SEA. `zenarch setup` writes the `.mjs` sensors into the data home and points the hooks there, and runs them with the binary itself acting as Node [TO VERIFY that a SEA can run a plain script file; if not, the hooks need a Node install and the docs say so].
4. **One OS per build, in CI.** P10-021 builds the Linux binary only and runs `zenarch --version` and `zenarch status --json` against a temporary home. P10-022 extends it to every OS and `zenarch doctor` on a clean container.
5. **No release.** The build uploads nothing to a release; publishing stays with the board. Checksums (SHA-256) are written next to each file.
6. **Signing (Q22, waits).** Unsigned binaries trigger OS warnings; the docs explain them until the board decides.

## Files and contracts
| File | Change |
|---|---|
| `scripts/build-binary.mjs` (new) | bundle, SEA config, inject, checksum; one OS per run |
| `src/server/static.ts` | read the UI from SEA assets when present |
| `.github/workflows/binary.yml` (new) | Linux build and smoke run, no publish, no secrets |

## Limits
- Size: about the size of the `node` binary plus a few MiB [TO VERIFY and report from the build, never typed by hand].
- No auto-update (ROADMAP rule 7).

## Tests
- The smoke run: the built file prints its version and a valid status JSON in a clean temporary home.
- `static.ts` serves the same bytes from assets as from disk.

## Split
P10-021 (Linux build and smoke run), P10-025 (UI from SEA assets), P10-022 (every OS, `doctor`), P10-024 (docs); P10-023 waits for Q22.

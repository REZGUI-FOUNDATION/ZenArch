# Adapter template

Copy this folder to `src/adapters/<your-tool>/` to make ZenArch read a new tool. It is a working adapter for a fake tool called "example", with its tests. CI type-checks and tests this folder, so it always works. Design: [P5-006](../../docs/design/P5-006-adapter-template.md).

## Steps
1. Copy the folder and rename `example` everywhere (files, `MANIFEST.name`, the `source` of records, class names).
2. Read your tool's official docs for a **read** API on this PC. Put the page URL and the date you read it in a comment in `client.ts`.
3. In `client.ts`, set the default address and the paths. Keep GET only, loopback only and the timeout.
4. Record one real reply of your tool, remove anything private, and save it as `fixture.json`.
5. In `normalize.ts`, map your tool's status words to `working`, `idle` or `stuck`. Copy only the fields you name.
6. In `plugin.ts`, declare in `MANIFEST.permissions` exactly what the plugin touches.
7. Run `npm run typecheck` and `node --test src/adapters/<your-tool>/*.test.ts`.
8. Add a changelog fragment and open a pull request (see [CONTRIBUTING.md](../../CONTRIBUTING.md)).

## Rules an adapter never breaks
- No API key, token, cookie or password, and no model proxy (AGENTS.md rule 4).
- Status only from signals the tool sends: its API, hooks or events. Never from text on a screen (rule 13).
- Read only. An adapter never starts, stops or changes anything in the tool.
- Loopback only. Nothing leaves the PC (rules 5 and 6).
- No call to another plugin: records go to the journal and the event bus (rule 14).
- Your own code only (rule 9).

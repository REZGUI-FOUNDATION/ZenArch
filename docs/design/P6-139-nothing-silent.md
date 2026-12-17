# P6-139: nothing silent, nothing hidden (0.2.3)

Board decision, 17/12/2026. It adds four things to [connect first](P6-125-connect-first.md): a fault always speaks, ZenArch finds the tools that are already there, waiting has one face, and the assistant has the whole handbook.

## 1. A fault always speaks (P6-140 to P6-143)
A second outside user saw a part stop while ZenArch said nothing. Read in the code on 17/12/2026: the page has no error boundary, so one broken part can empty the whole screen; there is no common notice for errors; many calls drop their error; the install wizard disappears when its list cannot be read; the server has no handler for a promise that fails with nobody listening.

**The rule:** a thing the person started, or a part they can see, never fails without words. Every fault has four parts: a **code**, one plain sentence, what ZenArch is doing about it, and one button.

- **Codes** look like `ZEN-CHAT-03`: area and number, in one table (`src/core/problems.ts`) with the sentence in English and Arabic, the level and the button. A code is never reused. The same code is shown on the page, in the terminal, in the log and in `docs/problems.md`, which a script makes from the table.
- **One register.** The server records each problem (code, part, time, count; never a message text, a path or a key), merges repeats, and sends it on the live stream. An error nobody caught becomes `ZEN-CORE-01` and is recorded, not lost.
- **On the page:** a small notice with the sentence and the button, the code beside it, "copy details". It stays until it is read when the person must act, and leaves by itself when the fault is over. Repeats add to a number, they do not pile up. Each panel has its own boundary: a broken panel shows its fault and Retry, the others go on.
- **A part that goes quiet** is a fault too: the checks of the Health page already see sensors, plugins, adapters, index and disk. A change from sound to not sound now raises a notice, once, and the button opens the repair.
- **The assistant** can read the open problems, so "what is wrong?" has an answer.
- **A test guards it:** a new `catch` that drops an error must say why in a comment `// silent: <reason>`, or the check fails. The old ones are gone through once: shown, or given their reason.

Quiet hours and the attention levels still decide what may interrupt; they never hide a fault from the page.

## 2. Find what is already installed (P6-144, P6-145)
ZenArch looks for the tools and sessions that are on the computer, as it looks for gateways.

- **Signs, in this order:** a known loopback address answers; a known command is on the PATH; the tool's own data folder exists. Only existence, names and counts are read. Never a key, a conversation or a file body.
- **First list:** the tools of `src/adapters/catalog.json`. Where an adapter exists ZenArch connects: agent companies (each company by name), interactive sessions, agent gateways. Where none exists it says "found, not supported yet" and never pretends.
- **States** are those of the gateways: ready, needs something, error, not found.
- **Nothing is connected by itself.** Finding is automatic when the person opens the list; each tool has one Connect button, and "Connect all that are ready".
- **The + button on the network map** opens a small menu: "Search this computer", "Add by hand", "Install a tool". By hand asks one thing only: the address or the folder. It checks at once and says what it found.
- Results that the person hides stay hidden.

## 3. Waiting has one face (P6-146)
The mark itself: the arc sweeps over the three dots, as on the connect screen.

- **Where:** the first load, a page or a panel that reads its data, a message sent to the chat until the first word, an order given until it is taken, updates, searches. Small at 16 px, large at 96.
- **When:** only after 300 ms, so a quick answer never flashes. Past 10 seconds it adds a line that says what it waits for; past the limit of the call it becomes a fault of part 1. **It never turns for ever.**
- **How:** CSS on `transform` and `opacity`, no library. With reduced motion the dots change in turn, with no sweep. `role="status"` with words.
- **In the terminal:** the same idea in one line, redrawn in place, only in a real terminal with colour; plain lines in a log, in CI or with `NO_COLOR`. The terminal is put back as it was on Ctrl+C.

## 4. The assistant has the handbook (P6-147)
The core says who it is (P6-130). It must also know the product exactly, with no search on the internet.

- **The handbook** is in the package: each page of the cockpit, each setting, each command, each tool, each problem code, how to connect and how to repair. The lists of commands, settings, tools and codes are **made from the code by a script**, so they cannot become old; CI fails when they differ.
- `zenarch_help` takes a topic or a question and returns the best passages by a plain word search, in English, Arabic and French, with their page names. No model and no index service.
- **Tools for its place:** read the health, read the open problems, read the settings (never a key), and suggest the repair as a button.
- **An exam:** 40 questions a beginner asks, in Arabic and English, each with the passage that answers it. The test checks that the right passage is found. A live exam with a real model is a script for a person to run.
- The same handbook goes to interactive sessions through the plugin (P6-137).

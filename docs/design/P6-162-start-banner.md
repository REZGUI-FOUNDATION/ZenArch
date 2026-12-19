# P6-162: a big start banner with motion

Task [P6-162](../../tasks/phase-6.md), milestone M6-G. Status: design, written 19/12/2026 by the night run. The board asked for it at its trial of 18/12/2026, for a later update, not 0.2.2.

## Today
- `src/cli/banner.ts` (P1-063) prints a small still mark when `zenarch` starts in a terminal: an arc over three dots, three lines high, with the name, version and tagline beside it.
- `src/cli/waiting.ts` (P6-146) draws one moving line below it while the server starts. It stays quiet on a pipe, in CI, with `NO_COLOR`, with `TERM=dumb`, at colour depth 1 and with `--no-wait`.
- The icon and autostart run with `--no-wait` and get no banner at all.

## Options
| Option | Verdict |
|---|---|
| A. The name in big block letters, drawn once with a short reveal, then still | **Recommended** |
| B. A banner that keeps moving until the server answers | No: it doubles the moving line of P6-146 and costs CPU for the whole wait |
| C. A font from a banner tool (figlet and the like) | No: a copied font is copied work (rule 9) and a dependency (rule 3) |

## The recommended banner
Our own letters, five rows of `█`, one blank column between letters. The arc and dots of today's mark stay on the left; the version and tagline go under the name.

```
      ▄▄▄▄▄       █████ █████ █   █  ███  ████   ████ █   █
    ▄▀     ▀▄        █  █     ██  █ █   █ █   █ █     █   █
    ●   ●   ●       █   ████  █ █ █ █████ ████  █     █████
                   █    █     █  ██ █   █ █  █  █     █   █
                  █████ █████ █   █ █   █ █   █  ████ █   █
                  ZenArch 0.x.y · the human gateway to everything
```

- The block letters are capitals; the line under them writes the name as **ZenArch**.
- Colours: the arc and letters in the torii colour, the dots in ink, the line under them dim, with the same three depths as `paint()` today.

## The motion
- One reveal, never a loop: the torii light sweeps once across the letters, left to right, then the banner stays still.
- At most 12 frames, 60 ms apart (under 0.8 s). The frames are a pure function of the step, so a test can read each one.
- It never delays the start: the server is spawned first, and the reveal runs while ZenArch waits for it. The moving line of P6-146 starts only after the last frame.
- Ctrl+C during the reveal shows the cursor again, as `waiting.ts` does.

## When it is small, plain or off
| Case | What shows |
|---|---|
| A real terminal with colour, 70 columns or more | The big banner with its reveal |
| Fewer than 70 columns | Today's small mark, still |
| `NO_COLOR`, `CI`, `TERM=dumb`, colour depth 1 | Today's small mark, plain, no motion (the same test as `canRedraw()`) |
| A pipe, the icon, autostart (`--no-wait`) | Nothing, as today |

## Light
No new dependency. One small table of seven letters, written by hand in our own file. The reveal adds at most 12 writes to the terminal at start; nothing runs after it.

## Checks for the build
- Unit tests: each frame for depth 1, 4, 8 and 24; the width fallback; every quiet case gives no escape codes.
- A test that the reveal ends after its last frame and leaves no timer running.
- The old Windows console draws `█`, `▀` and `▄` in its default font [TO VERIFY] on a real PC (lane day).

## Open for the board
- The drawing above is the proposal. The build row waits until the board has seen it.

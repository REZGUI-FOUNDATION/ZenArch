# P8-061: onboarding wizard for a non-developer

Task [P8-061](../../tasks/phase-8.md), milestone M8-D. Status: design, written 15/12/2026 by the phase 8 cloud run.

## Problem
The exit condition of phase 8 is a user who shapes ZenArch alone, without a developer. Today the first start shows the cockpit and expects the user to know what to connect. The wizard asks a few plain questions, proposes a profile (P8-060), and hands the first tools to the install wizard (P5-005).

## When it shows
- At the first start, when no profile was ever applied (`profile.json` missing). It can be skipped in one click and reopened from Settings.
- It never shows again after "skip" or "done" until the user asks.

## Steps
| Step | Question | Answers |
|---|---|---|
| 1 | Language and theme | the languages of the UI; light, dark, system |
| 2 | What do you want to watch? (several) | coding agents on this PC; an agent company; chat bots; nothing yet |
| 3 | How much do you want to approve? | everything asks (Careful); file edits in trusted projects run alone (Balanced) |
| 4 | The profile | the profile that matches 2 and 3, with its diff (P8-063); another one can be picked |
| 5 | First tools | for each answer of step 2, the matching install wizard recipe, if one exists; each runs only after its own confirmation |
| 6 | Ready | shown only when the recipes' test steps passed; otherwise the failing step, with "try again" and "skip" |

- The mapping from answers to a profile is a small table in the core (pure), tested for each combination. No model, no guess.
- A registry plugin appears only if the chosen profile lists it, and only as an install the human starts (P8-043). The wizard fetches nothing on its own.

## What it never does
- Ask for an API key, a token or a password (rule 4).
- Send anything off the PC. Step 5 may run install recipes that download, each shown and confirmed first.
- Turn on godmode, a wider network binding or any feature that is off by default, except what the human picks in a step.

## Accessibility
Keyboard only works end to end; focus moves to each step's title; English and Arabic (RTL); light and dark; phone width; reduced motion keeps the step changes without animation.

## Files
| File | Role | Row |
|---|---|---|
| `src/core/onboarding.ts` | answers to profile (pure), "seen" state in the control document `onboarding.json` | P8-065 |
| `ui/src/components/Onboarding.tsx` | the steps, built on the install wizard UI (P5-037) | P8-065 |

## Tests
- Each answer combination maps to a profile that passes the profile check.
- Skip writes "seen" and nothing else; the wizard applies nothing without the profile's confirmation.
- Milestone M8-D (P8-066): a fixture user goes from first start to a working cockpit with a profile and a fixture registry plugin, in the headless browser.

## Split
P8-065 would pass 200 lines with both files. The pure mapping and the "seen" state land first as a new row, P8-068, needing P8-061 and P8-062. P8-065 then needs P8-068, and P8-069 (applying a profile through `requestAction`) in place of P8-063.

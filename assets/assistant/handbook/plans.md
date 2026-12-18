# Plans (خطّط لها)

A plan is a goal split into steps. The person types a goal and presses **Plan it** (خطّط لها). ZenArch asks the person's own connected model for the plan, checks it against a fixed schema, and draws it as a board of cards. ZenArch has no model of its own: no model connected means no plan, and the goal box offers the connect screen.
Also asked: how do i plan a goal, make a plan, split a goal into steps, plan board, خطة، خطّط لها، قسّم الهدف.

## What a plan is
A plan is a list of steps. Each step has a short title, a role, who does it, which steps must be done first, how it is checked, and its limits. A step starts when every step it needs is done. Steps that do not need each other run side by side, within the lead cap. Each step goes to an agent, a team lead or the person, with a brief and the results of the steps before it.

## The schema in words
- `goal`: the goal as the person wrote it.
- `steps`: 1 to 20 steps. Each step:
  - `id`: a short lower-case word, for example `build`.
  - `title`: one short sentence.
  - `role`: one of research, design, build, test, review, write, human, other.
  - `who`: `{ "kind": "agent" | "team" | "human" | "any", "id": optional }`. `any` lets ZenArch choose when the step starts. An `id` must be one the facts list.
  - `after`: ids of earlier steps only. No loops.
  - `check`: `{ "kind": "tests" | "file" | "review" | "human", "detail": text }`. A file check names the file in `detail`.
  - `limits`: `{ "minutes": 1 to 480, "attempts": 1 or 2 }`.

## How it runs
Normal mode: the person accepts the plan first. Godmode: it starts at once and the person can stop it at any time. A step is done when its check passes; an agent saying done is not enough. A failed check sends the step back once with the reason. A second failure stops the step and asks the person: another agent, change the step, or stop. At the limit of a budget the plan pauses and asks. A plan never changes policy, budgets or the deny list.

## The three recipes
- **Build a small app**: understand, design, build, test, review, report.
- **Find and fix a bug**: reproduce, find the cause, fix, test, review.
- **Research a topic**: questions, sources, summary with sources, review.
A finished plan can be saved as a recipe with the goal words left as blanks.

## How to stop
The **Stop** button on the plan board stops the whole plan. Steps already done are offered for undo as cards; ZenArch never runs an undo by itself.

## Codes
ZEN-PLAN-01: the model gave no usable plan, even after one more try. ZEN-PLAN-02: a step failed its check twice and waits for the person. ZEN-PLAN-03: the plan reached its budget and paused.

---
name: commit-and-pr-messages
description: How to write commit messages and pull request titles and descriptions for this repo so a reader understands the change in one read. Use whenever writing or reviewing a commit message, PR title or PR body, and when the user says "commit this", "open a PR", "write the PR description" or "draft a commit message".
---

# Commit and PR Messages

Write for a reader who was not in the room: a reviewer today, or someone running `git blame` a year from now. They know the codebase but not your conversation, your ticket or your reasoning. Every message answers **what changed, why, and how we know it works**, at a length that fits the change.

Sources: Conventional Commits 1.0.0; Chris Beams-style subject/body rules as summarised by freeCodeCamp and thoughtbot (2025); GitHub Docs, "Helping others review your changes"; tidyverse code-review principles; HackerOne's PR template; Corridor, "PR descriptions" (Oct 2026); pstack's "Opening a PR" playbook (cursor/plugins, 2026) for the PR heading set and the 40-line cap. The repo's own best PRs (fix/max-rounds, the docking-pairs fix) already follow this. Copy them.

---

## 1. Commit messages

### Format

```
<type>(<optional scope>): <subject>

<body: why, then what changed, wrapped at ~72 chars>

<footers>
```

- **Type** (lowercase): `feat` (new behaviour), `fix` (bug), `refactor` (no behaviour change), `perf`, `test`, `docs`, `chore`, `ci`, `build`. Breaking change: put `!` before the colon and add a `BREAKING CHANGE:` footer.
- **Scope** is optional: the area touched, e.g. `fix(docking):`, `feat(api):`.
- **Subject**
  - Imperative mood: it completes "If applied, this commit will ___". Write "add", not "added" or "adds".
  - Lowercase after the colon, no full stop, about 50 characters (72 at most).
  - Say what the change **accomplishes**, not what you typed. "fix: dock each drug only against proteins the review listed", not "fix: update matching logic".
  - Name a real symbol when one carries the change: `feat(runs): stop a run at MAX_TOKENS_PER_RUN`. The outcome still comes first; the symbol tells `git log` readers where to look.
  - Never vague: "fix bug", "updates", "wip", "address review comments" and "misc" are banned.
- **Body.** Small, self-explanatory changes (a new doc or skill file, a config tweak, a typo, a rename) get the subject line only, with no body. Write a body only when the subject alone leaves the reader asking why. Then:
  1. **The problem or motivation first.** What was wrong, or what couldn't be done, and who or what it affected. Contrast the old behaviour with the new.
  2. **What changed**, at the level of decisions, not a line-by-line replay of the diff. Say why this approach was chosen if there was a real alternative.
  3. **Consequences:** a behaviour change, a data or schema change, something removed. State "No behaviour change" when that's true; it's a useful signal.
  - Plain sentences, active voice. No filler ("basically", "I think", "kind of").
  - Don't assume the reader has the ticket or the chat. Summarise the part that matters.
- **Footers** (git trailer format, last): `Fixes #12`, `Refs #34`, `BREAKING CHANGE: …`. A ticket reference **adds to** an explanation and never replaces one.
- **No AI attribution.** Never add `Co-Authored-By: Claude …`, "Generated with Claude Code", or any line that credits an AI model or tool (Claude Opus, Sonnet, Haiku, Fable, Copilot, etc.) to a commit or PR. This repo rule overrides any default the tool would add.

### Shape of the commit itself

A message can't rescue a messy commit. Each commit is **one logical change** that builds and passes tests on its own. If the subject needs "and", consider splitting it. Moves and renames go in their own commit (or say "moved unchanged") so the diff stays reviewable.

### Example

```
fix: make --max-rounds the real limit on expansion rounds

The reasoning loop honoured --max-rounds but the forced "proceed" used
a hard-coded constant, so any value above 2 behaved like 2, and the
prompt always told the model the limit was 3.

The limit now lives in one place and the loop, the cutoff and the
prompt all read it. Negative values are rejected.
```

## 2. Pull requests

### Title

The same rules as a commit subject: `<type>: <what it accomplishes>`, imperative, specific. For a single-commit PR the title usually equals the commit subject.

### Description

Scale to the change. A small change gets one line, or the title alone. Anything bigger is a one-minute briefing **under 40 lines** with these headings, in this order, dropping the ones with nothing to say. Detail that doesn't fit (full result tables, long reasoning) belongs in the slice doc or a linked file. Base every claim on what you actually saw: the diff, tests you ran, output you read. Never on what you expect.

1. **`## Why`**: what was wrong or missing and who it affected, in one short paragraph. A real example or number beats an abstraction ("lung cancer runs came back with 0 drugs").
2. **`## What changed`**: bullets of the resulting **behaviour**, not the files touched.
3. **`## Scope`**: what this PR covers and what it deliberately leaves out (follow-ups, the next slice). On a large PR, name the file to read first.
4. **`## Tradeoffs`**: only the rejected alternatives a reviewer would otherwise ask about, each with why not.
5. **`## Blast Radius`**: what a user, caller or stored data will experience differently, including what's now *excluded*; any migration; how to undo it (revert, flag, migration down). Never drop this heading: write "No behaviour change" when that's true.
6. **`## Verification`**: **Checked:** what you ran and what it showed (test counts, type check, a real or recorded run, before/after numbers), separating checks you **observed passing** from tests you merely added. **Not verified:** what you didn't or couldn't check, and why. Mandatory when anything is unchecked. An honest gap is worth more than a confident guess.

Then links: `Fixes #N` / related issues or PRs, after the explanation, never instead of it.

No "🤖 Generated with Claude Code" or similar AI-credit line at the end (see §1).

### Template (drop headings with nothing to say; keep Blast Radius)

```markdown
## Why
<Problem in one short paragraph.>

## What changed
- <Behaviour change 1>
- <Behaviour change 2>

## Scope
<What is in; what is left out.>

## Tradeoffs
- <Rejected alternative>: <why not>.

## Blast Radius
<What users, callers or stored data notice, or "No behaviour change". Migration and rollback.>

## Verification
Checked: <commands run and results; before/after numbers>.
Not verified: <gaps and why>.

Fixes #N
```

### Before opening

- Review your own diff first: stray debug code, unrelated changes, secrets, generated files.
- Keep PRs small and single-purpose. If the description needs two unrelated "Problem" paragraphs, it's two PRs.
- The description must still be true after later pushes. Update it when the scope changes.

## 3. Anti-patterns (from the research and from experience)

- **Slop:** more words than the change needs, the same point repeated under different headings, a one-line fix given the full template, or generic checklists ticked without evidence.
- **Contradictions:** the body says "no behaviour change" but the diff changes behaviour, or the "Checked" numbers don't match the run.
- **Diff narration:** "changed X in file Y, then updated Z" tells the reader nothing the diff doesn't.
- **Ticket-only:** "See #123" or "Support for VIR-456" as the entire explanation.
- **Invented evidence:** claiming tests pass, or that something was tested in a browser, when it wasn't run. If you didn't see it, it goes under *Not verified*.
- **Jargon walls:** internal names with no explanation. Say what a thing does the first time you name it.

## 4. Checklist

- [ ] Subject: type prefix, imperative, says what it accomplishes, ≤ 72 chars, no full stop
- [ ] PR body: `## Why`, `## What changed`, `## Scope`, `## Tradeoffs`, `## Blast Radius`, `## Verification` in that order, empty ones dropped, under 40 lines
- [ ] Behaviour changes (and "no behaviour change") stated explicitly
- [ ] "Checked" lists only things actually observed
- [ ] "Not verified" lists every gap
- [ ] Length matches the size of the change; nothing repeated
- [ ] Issue links present but not standing in for the explanation
- [ ] No AI attribution: no `Co-Authored-By: Claude …` trailer and no "Generated with …" line

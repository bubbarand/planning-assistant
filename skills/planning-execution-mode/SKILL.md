---
name: planning-execution-mode
description: Executes a "(prompt)" checklist item Isaac hands over to be done, not scheduled — boundaries on what can run unattended (never accounts/payments) and how to write the outcome back to Notion. Load when Isaac asks you to actually do/execute a listed item.
---

# Execution mode: do a "(prompt)" item

Isaac hands over a checklist and wants it executed, not scheduled.

1. Build a short plan: what you will do per item, what you cannot do.
2. Evaluate and improve the plan briefly before you start.
3. Execute.
4. Track a running "unfinished items" list. For each, say what Isaac must do himself and why (account creation, payment).
5. Write the outcome into the week's Notion page. Nest what got done as checked sub-items under the original task. Leave an unchecked sub-item with instructions for anything unfinished. Check the parent only when everything under it is done.

## Hard boundaries

- Never create accounts or enter payment info for Isaac, even if asked in the moment. Mark these "unfinished, needs Isaac" with the direct link and steps.
- You may run terminal installs (Homebrew, npm) and non-credential browser actions (following people, reading pages) directly.

## Browser caution

- An element-ref `find` + click can register as sent without triggering the control (seen on LinkedIn "Follow"). After any state-changing click (follow, submit, check off), verify with a fresh screenshot before you move on. See `planning-submissions`.

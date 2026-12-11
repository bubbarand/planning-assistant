---
name: planning-eod
description: Isaac's end-of-day (EOD) checklist, the rules for running EOD inside daily planning, the improvement pass, and the validate-before-asking rule. Load for "run EOD", for any end-of-day wrap-up, and before the EOD step of "plan my day".
---

# EOD

EOD is a look-back and reconciliation action. It never builds tomorrow's plan.

The preferred way to run it is the `eod-manager` agent. It runs the steps below in order. To run
the steps by hand, hand each step to its agent (see the router in `weekly-daily-planning`).

## Checklist

Run every step, every time. Do not skip the steps that feel less relevant.

1. Carryover sync (`planning-carryover-sync`, agent `carryover-sync`). Run it alone first. It edits the week page.
   It includes the re-spread of unchecked work to the next work day and the milestone sweep for
   each project (both in `planning-carryover-sync`). Report both by name.
2. Gmail triage (`connector-gmail`, agent `gmail-triage`).
3. Granola check (`connector-granola`, agent `granola-agent`).
4. Notion filing (`connector-notion`, agent `notion-filing`). This is its own step. Do not fold it
   into the others. It has been missed in practice. Read every `<page>` link and `@` mention on the
   day page and file each one.
5. `memory-hygiene` and `habit-pattern-miner`. Do a light pass. Check `~/.claude/planning-memory/`
   for anything stale or contradicted. Note any new recurring pattern for `habits.md`. Do not write it yet.
6. The improvement pass (below). Run `eod-improvement` last.
7. Flag items for Isaac to confirm: due-date corrections, overdue items, conflicts. Mark a passed,
   unchecked due date inline as `— OVERDUE, flagged <date> EOD`. Normal checked-off hygiene removes it later.

Treat an unchecked item as not finished. Never ask Isaac why or whether he did it (Isaac, 2026-10-16).

A plain "Run EOD" works on today's day page only.

## Daily planning includes EOD

Every "plan my day" or "run daily planning" request runs the full checklist first, in the same run.
Isaac does not have to run EOD the night before.

1. **Which pages:** run `carryover-sync` on every elapsed day page of the current week. It is safe
   to repeat. Run the improvement pass on the most recent elapsed day only. Run the other steps once.
   On the first day of a new week, run EOD on the last elapsed day page of the previous week. Also
   run it on any earlier page of that week that still has unchecked work.
2. **Order:** carryover-sync alone first, then the other steps, then `eod-improvement`. Build the day
   only after every EOD step has finished. The steps can add tasks to the week page, and the day
   builder reads the week page and the done ledger.
3. **Questions:** collect the questions of every agent. Put them in the reply after the plan. Do not
   hold the plan back for them.
4. **The boundary stays:** daily planning includes EOD. EOD does not include daily planning.
5. **Who runs it:** the main session starts the EOD agents (or `eod-manager`), then
   `daily-plan-builder`. The builder does not start EOD itself.

## Improvement pass

After the other steps, compare the day plan as it was built (that morning's output) with the day
page now. Look for Isaac's edits, reorders, drops, additions, and re-timings.

- For each real divergence other than an unchecked item, return a question about what drove it. Do not guess the cause.
- A one-off exception needs no rule. A pattern that would recur does.
- Log durable patterns to `~/.claude/planning-memory/improvement.md`, not to a skill file. The
  repeated-mistake policy in that file applies: on the 2nd occurrence reapply the fix; on the 3rd,
  flag it and propose something different.
- Skip this pass only if Isaac says to skip it for that day.
- Change a task-type estimate only when Isaac says so. If a type keeps missing its estimate, tell
  Isaac once, after it is a confirmed pattern.

## Validate questions before asking Isaac

Validate each question before you ask Isaac. Try these first: class skills, planning memory, done
ledger, Canvas, Learning Suite, Calendar, Gmail, Granola, and Notion. Report only what none of them
settles. With each question, state the sources you checked. The `question-validator` agent can do this.

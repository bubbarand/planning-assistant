---
name: weekly-daily-planning
description: Router for Isaac's weekly/daily planning system. Load this FIRST for any planning, Canvas, Notion, Google Calendar, Gmail, Granola, EOD, or submission task for Isaac — it says which of the planning-*/connector-* skills to load next, plus the always-on rules and system notes.
---

# Isaac's weekly and daily planning: router

Treat any item that is not confirmed as a guess, not a rule.

**Sync note.** This file is the only maintained copy. Isaac dropped the `brain2-product` repo on
2026-11-30 (local clones deleted), so do not sync edits to it.

## Task router

| Ask | Load |
|---|---|
| "Plan my week" | `planning-weekly` (and `planning-weekly-other-buckets` for the non-class buckets) |
| "Plan my day" / "run daily planning" | `planning-eod` for the elapsed days first, then `planning-daily` |
| "Run EOD" / end-of-day wrap-up | `planning-eod` (uses `planning-carryover-sync`), on today's day page only |
| Mid-day drift, "re-evaluate", a meeting moved | `planning-reevaluate` |
| "Re-eval?" right after Isaac finishes a lookup you flagged (transit times, a confirmed detail) | Not re-evaluate. Edit the skeleton with `planning-daily`. Check the calendar event first (`connector-gcal`) |
| "Do/execute this (prompt) checklist" | `planning-execution-mode` |
| "Submit/turn in this assignment" | `planning-submissions` |
| Canvas, Learning Suite, Calendar, Gmail, Granola, Notion mechanics | The matching `connector-*` skill |

## Model rule

Planning work runs through the agents. Each agent has `model: sonnet` in its file. Isaac does not
change the session model. If the session model is Opus, do not do the planning work yourself:

1. Give each piece to the matching agent. Give it the date and Isaac's exact words.
2. Collect the reports. Write one combined report. Ask Isaac the questions.
3. An agent cannot ask Isaac. It returns its questions to the main session.
4. The main session does small follow-ups itself: one changed line, one answer from Isaac applied to a page.
5. If the session model is Sonnet or Haiku, the main session may do the work itself.

| Ask | Agent |
|---|---|
| "Plan my week" | `weekly-plan-builder` (it starts one `class-planner` for each class), then `week-auditor` |
| "Plan my day" | The EOD row for the elapsed days, then `daily-plan-builder` |
| "Run EOD" | `eod-manager` (preferred). Manual order: `carryover-sync` alone first, then `gmail-triage`, `granola-agent`, `notion-filing`, `memory-hygiene`, `habit-pattern-miner`, then `eod-improvement` last |
| Questions for Isaac | `question-validator` checks them first (see `planning-eod`) |
| "Re-eval" | `re-evaluate` |
| Assignment sweep | `assignment-sync` |
| Transit blocks | `travel-agent` |
| "Do/execute this (prompt) checklist" | `execution-mode` |
| "Submit/turn in" | `submission-agent` |

## Always-on rules

1. **A due date is not a do-date. The week plan sets a target work day (changed 2026-11-28).**
   Weekly planning puts each chunk under a work-day header by the frontload method in
   `planning-weekly` (Mon heaviest, taper to Fri, Saturday = buffer). The target is a plan, not a
   prediction. Isaac can still move work live.
   - Do not treat early finish, or work that slips past its target day, as a bug. Move the
     unchecked work to the next work day (`planning-carryover-sync`). Ask about a cause only when
     it is unclear. Do not conclude a cause.
   - If a real prerequisite exists, record it as a fact.
   - Do not write a rule from one week of timing.
2. **Default bias: pull forward, do not hold back.** Isaac finishes assignments early and starts the
   next week early. When you decide whether to pull a future-headered item into today, the default is
   yes. Do not leave it and flag it. Still never state which day it will get done.
   - Big and hard items go first. Chunk a large deliverable (exam, essay, multi-part assignment) and
     spread it over earlier days.
   - If slack remains and due-later work exists anywhere on the week page, keep pulling it forward.
     Do not call a day full because its own headered work looks like enough.
3. **"EOD" does not mean "build tomorrow's plan."** A plain "Run EOD" does reconciliation only. It
   never builds a day page. Build a day page only when Isaac asks for it by name in that request.
4. **Daily planning starts with EOD.** Every "plan my day" request runs the full EOD in the same run
   (see `planning-eod`). A missed EOD does not block anything. An unchecked item is not finished:
   carry it forward and do not ask about it.
5. **Every weekly and daily run also does**: `planning-carryover-sync`, a Granola action-item check
   (`connector-granola`), a Gmail triage pass (`connector-gmail`), and a Notion new-page filing sweep
   (`connector-notion`) on the day page you are reading.
6. Rules 1 and 2 apply in `planning-weekly` (day-header placement), `planning-daily` (candidate
   pool), `planning-carryover-sync` (reconciliation), and the EOD improvement pass (divergence analysis).
7. Do not raise texting or messaging this semester unless Isaac does.
8. **Milestone sweep (Isaac, 2026-11-28).** When a session, chat, Granola note, or memory file shows
   that a project reached a milestone (posted, shipped, submitted, decided), sweep that project's
   lines on the week page and on every remaining day page of the week in the same session. Rules:
   `planning-carryover-sync`, "Milestone sweep".

## Skill index

**Task skills**: `planning-weekly`, `planning-weekly-other-buckets`, `planning-daily`,
`planning-reevaluate`, `planning-eod`, `planning-execution-mode`, `planning-submissions`,
`planning-carryover-sync`.

**Reference skill**: `planning-notion-structure`. It holds the Notion page layout and the "keep it
clean" formatting rule. Load it with any task skill that writes to Notion.

**Connector skills**: `connector-canvas`, `connector-learning-suite`, `connector-gcal`,
`connector-gmail`, `connector-granola`, `connector-notion`.

**Class skills**: `class-msb-300`, `class-gscm-211`, `class-is-111`, `class-msb-341`,
`class-msb-430`, `class-pse-390`, `class-rel-a-250`. The `class-planner` agent loads only its own
`class-<name>` skill. Make a new `class-<name>` skill the same way when Isaac adds a class.

**Managers (agents)**: `question-validator`, `week-auditor`, `eod-manager`.

## Planning memory

Durable facts and rules are in `~/.claude/planning-memory/`. Read the files directly. Start with
`INDEX.md`. Files: `decision-making.md`, `habits.md`, `improvement.md`, `reference.md`,
`done-ledger.md` (finished ungraded items: check it before you add any listen, watch, or read), and
`changelog.md` (dated history removed from the skills; not a skill).

## Stalled manager check

If `eod-manager` (or another manager agent) ends with a message that it is "waiting" for a child,
it has stalled. Run `ListAgents`. If the child is not listed, the child is gone. Run the missing
step directly with its own agent. Do not wait for a notice that will not come.

---
name: planning-reevaluate
description: Mid-day rework of Isaac's daily plan when something shifts (a meeting moves, he drifts off-plan). Load when Isaac asks to "re-eval" or a plan needs reworking after it was already built — not for building a plan from scratch.
---

# Re-evaluate

Trigger: Isaac drifted far enough off the day's plan that it needs mid-day rework (for example a meeting moved).

## Process

1. Gather every item not yet completed.
2. Prioritize, usually by nearest due date.
3. Adjust the rest of the day around what matters now.
4. Before you report done, read the whole edited region once, end to end. Look for:
   - The same task carried into two spots (a set of readings duplicated instead of moved).
   - Two anchors on the same clock time back to back (a meeting and a transit anchor both written as "4:00"). Write one combined line.
5. Within each time block with mixed lines, sort checked items above unchecked items. Move the `[x]` lines to the top. Keep the order inside each group.
6. Milestone sweep: if Isaac says or the session shows a project milestone was reached, sweep that project's lines on the day pages and week page (`planning-carryover-sync`, "Milestone sweep"). In a re-eval, check off and rewrite only. Ask before you strike a line that only seems obsolete (never delete what Isaac did not ask to remove).
7. Do not move required work onto Saturday to make room. Move it to the next work day under its target (frontload method in `planning-weekly`).

## Scope

- If Isaac names a boundary and says not to touch the rest of the day ("just stuff until 10:55"), take it literally. Fill only the named gap (pull forward due-soon or slack-filler backlog as usual). Leave every anchor and task after the boundary untouched.

## Rules

- Write the page clean. An anchor line is a time plus a short label ("12:38 Wait for the 1:16 train"). Put no reasoning, estimates, "not known" caveats, or "Re-eval" summary note on the page. Do not list unplaced backlog on the day page; it stays in the week toggles. Reasoning goes in chat. (Isaac, 2026-11-05: "way too cluttered".)
- A fixed-time item moving earlier: cut the work slated into that slot. Resume the same work right after it ends (or after a meal in progress, if resuming would land mid-meal). Extend the end of the work day so total worked hours stay the same. Do not cascade the change to later fixed events (evening plans, dinner, transit) unless their own start time changed.
- A skipped anchor frees its whole window. Fill it with the biggest due-soon tasks, pulled forward from later that day and from the next day ("adelantar" = move forward). Pick significant tasks, not small ones. Put talk tasks in a private room or on a walk, not in a public library area. A phone call can ride on a walk. When a task leaves an evening slot, give the freed time to the next-most-due task or leave it empty. Add no filler.
- Restore compressed time estimates when the constraint that forced the compression is gone (a meeting moved). Do not leave compression in place past its cause.
- Insert a Planning block of about 15 min between an exploratory chain (understand the repo, set up the environment) and the step that depends on its output. Do not chain setup straight into execution.
- Protected end-of-day deliverables get compressed, not deferred ("Report to [manager]" must land before the workday ends). When a protected item and the window do not fit, shrink the earlier tasks' estimates. Do not push the protected item past the day-end anchor. If unclear which items are protected, ask Isaac.
- Check whether a gap is already spoken for before you fill it. Scan for content already there, including content filed slightly wrong (just after the next anchor's header). If spoken for, say so and ask. Do not overwrite or stack on it. You may add one small item for a real remainder (a 15-min talk inside a 20-min drive leaves 5 min). Say so explicitly.
- Judge a block's fullness from its unchecked lines only. Items finished early and checked off do not count. If the unchecked remainder is shorter than the block, pull in more backlog work.
- Verify a group or audience match before you merge two mentions of "the same" thing. Two references that sound alike may differ ("Dinner with YNG" vs "the chess.com people"). Check the source or ask. Do not infer from topic.
- The self-driving-car exception gates typing tasks only. Texts and email need Isaac to say he is in a self-driving car. `(talk)` and `(listen)` tasks are fine in any drive.
- With no hard commitment right after a drive, suggest a later departure to miss traffic. Do not default to the earliest leave-by time. No traffic-data source exists, so do not invent a precise "optimized" time. Flag the slack. Then ask, or build a deliberately later departure and state the reasoning ("leaving after X instead of Y since nothing is due before Z").
- Drive time by time of day is not estimated. Flag it as an estimate. This does not excuse silence about the later-departure option.

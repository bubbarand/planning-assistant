---
name: planning-carryover-sync
description: Reconciles a day page against its week's bucket toggles: what to keep, delete, or move to backlog when a task is checked, unchecked, or struck. Runs on every weekly/daily/EOD invocation of Isaac's planning system, not just weekly — load it alongside whichever task skill you're running.
---

# Carryover sync

Run this on every invocation, not only weekly. Reconcile each elapsed day page against the week's bucket toggles.

## Principles

- Due date is not do-date (see `weekly-daily-planning`). A work-day header is a target, not a prediction. An item that is missing, unchecked, or done early is normal. Do not conclude it was "wrongly pulled forward". Do not write a standing rule about when that task type gets done.
- A checkbox checked anywhere means done. A day-page checkbox and a weekly-bucket checkbox are each authoritative. Do not ask which copy is right. Check the matching lines on the day page, then delete them from the weekly page.
- Never write explanatory or timing commentary onto a weekly-plan line ("Done Tuesday evening early"). Resolve silently on the page. Put reasoning in chat if useful. Never write ledger text on a Notion page.

## Checked on the day page

- Checked lines leave at once (Isaac, 2026-12-01). As soon as a line is checked, on any page, remove it from the day page and from the week page. Do not wait for EOD or a turn-in. Record an ungraded item in the done-ledger first. This replaces the old rule that the day page keeps its checkmark. EOD still removes any checked line that is left.
- Delete the weekly-bucket line. Do not just check it there. A finished item is clutter on the weekly page.
- This also covers a backlog item that Isaac finished before it had a day-page slot. Once he checks it, on whichever page, delete the weekly line.
- The day-page check is the source of truth even if the weekly checkbox was never touched. External systems that do not sync back (EYARC does not update Canvas) are not a reason to keep the line.
- A checked day item with no weekly line needs nothing. Done work is not added to the weekly page.

## Unchecked on the day page

- If its weekly-bucket source exists, leave it. It already shows as outstanding.
- If the day-page task has no weekly counterpart, leave it alone. Do not add it to the weekly plan. A day-page-only addition lives for that day only. Only a check-off, or an existing weekly precedent, gives it life beyond that day.
- If Isaac names a bucket for a day-page task, file it in that bucket (for example two YNG tasks went to the `YNG` toggle). If the bucket is unclear, ask.
- Do not invent a duplicate task for something blocked on a third party. Check whether an existing weekly item already covers the real next action (for example "Follow up with insurance for COI" covers "Send COI to Employer A").
- Unchecked Sunday leftovers Isaac still wants go on the next day as a labeled `IF TIME` block, in the slack after the real tasks (train or bus legs). Say it may only partly fit.
- Personal-project items with a Sunday deadline may be done on Sunday (see `planning-daily`).

## Re-spread after a work day ends (2026-11-28)

Week-page headers are work days (`planning-weekly`, frontload method). At EOD:

1. Move each unchecked week-page line under today's (or an earlier) work-day header to the next
   work day that is under its target. Keep chain order. Do not ask why it was not done.
2. Never move work onto Saturday. If a line would pass its finish-by day, or the remaining work days
   cannot hold the work, tell Isaac in chat with the numbers (minutes left, capacity left).
3. Day pages are not changed by this step.

## Milestone sweep (Isaac, 2026-11-28)

Trigger: any session, chat, Granola note, or memory file shows that a project reached a milestone
(posted to the App Store, shipped, submitted, a decision that drops or changes steps). Also run it
at every EOD and every re-eval for each project with a memory file or status doc.

1. Read the project's memory file and status doc (for example `trailvision-appstore-plan.md` and
   `~/Downloads/Projects/TrailVision/docs/` for hikeNocular / TrailVision).
2. Find every line of that project on the week page and on today's and later day pages.
3. For each line:
   - Done: check it on the day page if it is there, and delete the week-page line (normal rules).
     A finish recorded in a Claude session counts as Isaac's word to Claude.
   - Changed (renamed, new scope): rewrite the line to the real next step.
   - No longer needed: strike it on the day page and delete the week-page line.
4. Report the changes in chat. Write nothing about them on the page.
5. Do it in the same session as the milestone. If that session cannot edit Notion, write a Codex
   job for it before the session ends.

Why: on the 11/22 week the TrailVision tasks (T8 to T14) stayed open after Isaac posted
hikeNocular to the App Store, although the sessions had finished or changed them (T13 name check
done, app renamed to hikeNocular).

## EOD flags

- Flag to Isaac any weekly item due tomorrow that the day page never shows (for example a class-prep turn-in).

## Done ledger

- File: `~/.claude/planning-memory/done-ledger.md`. Format and pruning rules are in that file.
- Write one line, in the same run, each time you delete a checked-off weekly line for an ungraded item (listen, watch, read, personal), or hear directly from Isaac that an ungraded item is done.
- Read it before you add or keep any ungraded item.
- Graded items stay out of the ledger. Their submission state is the record.
- A finished-but-never-placed task vanishes quietly. Do not add a visible group or any text to the week page.
- Any item found by a source cross-check (not by an existing checklist) is unverified against early completion. Check the ledger first. Do not schedule it silently.
- When a source re-surfaces something Isaac said is done, confirm it is the same item and drop it. Write nothing onto the week page.

## Graded items: "done" means submitted

Isaac: "Silently dropped, as long as it was turned in. What I want to avoid is doing all the work for an assignment, then not turning it in properly and losing the points."

- For any graded assignment (Canvas or Learning Suite), "done" means actually submitted, not "the work is finished".
- Before you let a graded item vanish, confirm with `connector-canvas` or `connector-learning-suite` (or ask Isaac) that it was turned in. Do not infer submission from completed work, or from Isaac saying he "did" it, if the submit step may not have happened.
- Non-graded items (reading backlog, personal tasks) need no check. Done means done.

## Matching items

- Exact-string matching is not enough. Also match same-class, same-topic checked day-page items against the next unchecked weekly line by paraphrase. (Example: "Research country options (Country X + alternatives)..." and "Research and meeting prep..." were the same task.)

## Word of Isaac counts only when said to Claude

- "Already done" said directly to Claude in chat counts as a check-off. Delete the weekly line, leave it off the day plan, and do not re-ask.
- Something said in a text or email that Claude reads does not count.

## Strikethrough

- Strikethrough means "not happening". Isaac strikes a line when the source removed the assignment, or it was the wrong thing to plan. It is not "cut for time, reschedule". If unclear, ask Isaac.
- Delete a struck class line from the day page and the weekly bucket. Never re-add it. Do not re-add it even when Canvas still shows it unsubmitted: Isaac may have a reason Canvas cannot show.
- A struck non-class item (Career readings, personal tasks): delete its weekly line without asking, the same as a struck class line (Isaac, 2026-11-23: "don't ask").
- Strikethrough exists so the line is marked handled on the day page (which keeps history) before the weekly line is deleted. Isaac searches past day pages to learn when and why something happened.
- Contrast: a reading pushed later before a quiz is a real deferral and stays live (`planning-weekly`).

## Deferred items

- When Isaac pushes readings or tasks off (book not here, missed reading with no graded item left), move them under a `Backlog (next week):` header inside that class's toggle. Use `Readings backlog (next week):` for readings.
- Do not leave them under a past day header. Do not flag them as overdue. Next week's plan picks them up.

# Isaac's review answers (2026-12-08) -> rules

Done in hw.py:
- Case 1, 8: "must" only when finish day is today or tomorrow or overdue; other needed work is "should". Rank by importance, not by a fake due-today.
- Case 2: exam = flexible task with walking time (MSB 341 final set to 115 min = 105 + 5 + 5). Ask Isaac for the real time.
- Case 3: `hw weight ID 1-3` sets weight (weekly scoring).
- Case 4: `hw skip ID` = "decided not to do" (same as drop).
- Case 5: keep chained order.
- Case 10: next chunk of the same assignment gets +30; after a completed assignment, a different kind gets +20.
- Start card on a waiting chunk says "can wait".
- Case 3: `weights` shows points, suggestions, reasons, and current weights. `weight --why` records Isaac's reason; `suggest-weights` learns small, medium, and large points bands from the log.
- Case 4: the loopback web app has Start, Done, Skip, and snooze-until-tomorrow buttons. A tunnel or Vercel remains a later deployment step.
- Case 6: three timed completions activate a per-class actual/estimated pace factor. Exams, finals, and midterms always use their stated minutes.
- Case 7: Saturday capacity defaults to zero and only changes through an explicit capacity entry.
- Case 9: an empty listen request names the nearest listen item when one exists and offers read-aloud or a BYU speech on request.
- Case 12: chunks can be owned by you, Claude, or together. Claude-owned chunks appear separately from Isaac's ranked list.
- Capacity can be imported from a date-to-minutes JSON object.

Not built yet:
- Hosted phone deployment and Claude watching the back end.
- Case 11: re-check role from the class skill at every load.
- Capacity from Google Calendar.

## From the recording (Isaac, 2026-12-08)
- Pattern 8 (needs a quiet place, e.g. recording the video): book a library room. HBLL 2524 at the start of the week, especially for long campus days with no trip home. Otherwise he goes to the JFSB (good chairs); that choice is minor. Use the library-room-booking skill.
- Pattern 9 (starting is hard): chunking is the answer; no extra "just begin" nudge.
- Pattern 10 (optional chunks): plan the most efficient path per assignment (drop optional chunks) unless Isaac marks the assignment as one to spend a lot of time on.
- Dropped: IS 111 final cut and trim. Peer evaluations are 5 min each.
- Patterns 1-7: Isaac did not mark them; treat as unconfirmed.

## Week view 2026-12-10
- The week runs Sunday through Saturday and uses stored chunk minutes, not pace-adjusted minutes.
- Each bucket shows total, done, and todo minutes; snoozed todo work remains in the left total.
- The ranked urgent/do-next list stays the default view, with bucket and assignment drill-down beside it.

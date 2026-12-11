---
name: planning-daily
description: Places Isaac's already-chunked weekly backlog into a specific day's time boxes: fixed-time skeleton from the calendar, gap-filling, energy ordering, and editing an already-built day plan. Load for "plan my day"/"run daily planning" requests.
---

# Daily planning

Place the week's backlog (already chunked and day-assigned) into the time boxes of one day. Use the day's real calendar and Isaac's real location. Add the specifics that weekly planning left generic ("which topics, where to find them").

## The core rule: LEFT = choices, RIGHT = open outline (Isaac, 2026-11-30)

This rule overrides Steps 2 and 3 and any other "fill the gaps" text below.
- **Left column** = the tasks Isaac CAN choose to do today (the candidate pool, grouped Listen/Talk/Terminal). This is where backlog work goes.
- **Right column** = only what Isaac WILL do: calendar events, classes, transit/walk/drive legs, meals he names, and any item Isaac himself put at a time or place in his request (11/30: "jacket at the Tanner 3rd floor", "ask people to sealings while I walk"). Nothing else.
- **Do not schedule backlog tasks into the gaps.** A gap stays one line: `Open: choose from left`. Do not put homework, Employer B work, errands without a time, or listens at clock times on the right.
- Isaac, 11/30: "this daily plan sucked because you basically scheduled things anyway ... otherwise, it should stay really open." The 11/30 page put library reads, Employer B deliverables and groceries at clock times.

## Before you place anything

1. EOD runs first. Complete the full EOD checklist in `weekly-daily-planning` ("Daily planning starts with EOD") for each elapsed day page.
2. If you are the builder agent and your briefing has no `carryover-sync` report, say so and stop. Do not run EOD inline.
3. Isaac's morning outline is binding. Build it exactly as written (times, leave time, order). If you think it is wrong, ask in the reply. Do not change it. (Changes "can confuse you".)
4. Isaac can give a numbered list of one-off asks before the request (for example "5 min before this call", "remind me to text X"). Treat each item as a separate instruction. Do not skip an item because it sounds like background.
5. Priority order: Urgent > Important > Convenient > Leftovers. Full wording: `~/.claude/planning-memory/decision-making.md`.
6. Place names: "Home B" = a home address. "Provo" = home. "Employer B", "Employer A", "SLC", "Salt Lake" = the the office office.
7. Transit times come only from rideuta.com. Never use Google Maps.

## Questions

- Validate each question before you ask Isaac. Try, in order: the rules, planning memory, the done ledger, Canvas, Learning Suite, Calendar, Gmail, Granola, Notion. Report only what none of them settles.
- Do not ask for a fact Isaac already taught you.
- If a rule says "ask Isaac" and the sources cannot settle it, ask once, briefly.

## What may go on the day page

- Add a Task only if it is already on the weekly plan, or Isaac says to add it. A Task is a checkable item that Isaac must start and work through (the things he plans on Sunday).
- A new Task from mid-day (an ad hoc request, a just-found item) needs Isaac's explicit go-ahead. Do not infer permission from context.
- Lunch, walking, and travel are not Tasks. Isaac does not check them off. You can always add them.
- Do not copy a prior day's personal routine (breakfast steps, "check weekly plan") to a new day. Add a routine item only if Isaac named it for that day, or it is a recurring, confirmed habit. One earlier occurrence is not confirmation.
- Never delete or overwrite a line that Isaac already checked (`[x]`), even if it came from a wrong assumption. The fix applies to future days only.
- Anchor and transit lines are a time plus a short label. No explanations, caveats, or a "Carried, no slot today" list of unplaced items on the page. Reasoning goes in chat. Check this before you publish.
- Never label a placed task with its origin ("carried from Tuesday"). Place the task itself.
- Personal projects are exempt from the no-Sunday-work rule. The rule covers homework and work only.
- Employer A tasks go only inside a scheduled Employer A work anchor. If today has no Employer A block, leave Employer A items in the weekly backlog. Keep distinct Employer A tasks as distinct lines.
- Bike pedals go on the bike only in Home B. Schedule that task only if the anchors put Isaac in Home B.
- Do not add a "confirm address" task for a place Isaac knows (a named, recurring venue). If unsure, add nothing.
- Every task gets a duration, even a tiny one ("Start oven (5 min)"). A short task leaves a real gap for other work.
- Put any link (talk, video, article) in the task line. Add every assignment-derived reading or video for a class to that class's weekly bucket too, so it is not re-added next week. Use the talk page's `duration` field for TED runtimes.
- **Context label for every listen, watch, or read item.** Isaac must know what he is listening for. Write each item as `<Title/Speaker> for <CLASS> <Topic> (X min <type>)`. Example: `John Doe TED Talk for MSB 430 Innovation Clusters (15 min listen)`. Do not write a bare title. If the topic is not known, get it from the lesson page or the week page before you place the item. (Isaac, 2026-11-08.)
- **Frame-of-mind read first.** Principle: Isaac must not go into a talk blind. When a talk or video has a matching page read (the same class and topic), place the read BEFORE the talk, even if the read is only 5 minutes before a drive or walk. If the full read does not fit, place the intro or first section as a short read ahead of the talk. Then the listen leg has a known frame. Dependency order here wins over leg-fit, the same way it does in the travel-mode rule. (Isaac, 2026-11-08.)
- MSB 430 textbook (VitalSource) links do not work. Link the Canvas lesson page (module item URL). It lists the required chapter sections. Write the chapter and section as plain text.
- Isaac prefers to eat while walking or driving. If a walk or drive leg follows, schedule only the prep ("Cook lunch", about 10 min), not a sit-down meal. This applies to any meal.
- Skip a default meal block if a calendar item already covers it ("Lunch w Jason"). Otherwise use about 30 min.
- "Answer texts" is a recurring default item near the top of the day.
- Add actionable items from Gmail (`connector-gmail`) and Granola (`connector-granola`).
- Never write 24-hour time. Use 12-hour numbers (`3:00`, not `15:00`). AM/PM is implicit from context. Before you publish, check every anchor at or after 13:00 and convert it.

## Candidate pool

- Start the pool with the lines under today's work-day header in every bucket (week-page headers are work-day targets since 2026-11-28, `planning-weekly`). Then pull forward from later headers when slack remains. Never pull work onto Saturday from earlier days.
- Check upcoming due-date days' calendar load. Pull hard or urgent items forward ahead of a packed due-date day.
- An item can sit undone well past today, or be done days before its due date. Isaac decides per item, live. Do not say which day a task will happen from its due date alone.
- Do not drop items that ARE headed today. Copy every line under that day's header from the fetched weekly page. Compare the fetched text with the day page before you call the build done.
- Assignments with due dates (tonight, or tomorrow morning when Sunday is off-limits) go in first, longest and most urgent first. They take most of the day. Other tasks are "sand": place them in the remaining gaps (drives, minutes before an anchor). Only scaffolding (answer texts, confirm details) goes ahead of them. Never push due-date work past the last evening anchor into late night.

## Transit planning (part of every daily plan)

Do this in the same run, as a fixed step. Never wait for a later request.

1. List every trip the day needs from the calendar anchors (home to the office, the office to BYU, and so on).
2. Look up real times on rideuta.com with `frontrunner-trip-planning`. Hand it to the `travel-agent` agent if the session is not Sonnet.
3. Use Isaac's stated leave time. If he gave none, compute it from the walk to the stop.
4. Put the legs and each leg's tasks on the day page.
5. Fill each transit leg's Google Calendar event: the leg-by-leg times AND the tasks planned for that leg, in the description.
6. Report each leave time and the fallback trip in the reply.

Transit legs live on the calendar only (see `connector-gcal`).

No transit event, calendar-only or chat-only, counts as done until the day page also has a timed line for it (for example `3:50 Leave Alta, longboard to BYU Stadium`). 11/7: a leave time written to the calendar and given in chat never reached the day page, and Isaac had to ask for it. Isaac reads the day page. Add that one line to the day page in the same run that writes the event.

### Read rideuta.com schedule tables

- The Schedules-and-Maps pages (for example `/Rider-Tools/Schedules-and-Maps/750-FrontRunner`, `/45-4500-South`, `/830X-Utah-Valley-Express`) render as clean text with `get_page_text`.
- Do not count columns. "No stop" placeholders land in different columns per row, so column math can pick the wrong trip.
- Tap one time cell. Read the "Showing only the trip that you selected" list at the bottom. It lists that trip's time at every station. Use it for every trip, even between adjacent stations.
- Geography: North Temple Station = Employer A office side. Murray Central Station = transfer to Route 45 for Home B. Provo Central Station = UVX (830X) toward home and BYU. FrontRunner North Temple to Provo Central takes about 69 min. Murray Central to North Temple takes about 15 min.
- FrontRunner reaches Murray Central at :24/:54. Route 45 leaves Murray Central at :23/:53. A southbound train always just misses the bus. The real wait is about 29 min. Check the minute alignment before you assume any transfer is fast.

## Step 1: build the fixed-time skeleton

Start the day plan at Isaac's real first walk-out time (for example 7:40, walking to class). Put only what belongs at that moment before it (answer texts, a listen or talk item, time-sensitive items). Do not put terminal (computer) tasks in the morning unless Isaac says so. Do this even if the planning session starts earlier.

1. Pull the day's fixed events from Google Calendar: classes, meetings, scheduled meals, transit legs.
2. Back-calculate a "leave by" or "walk to" time from real travel time from home (home, Provo). For public transit, use the posted schedule (UVX 830X, FrontRunner). Do not assume a round-trip time.
3. Lay the anchors down in order. Write long single-block anchors too ("Employer A 8am-4pm"), even if nothing fills them, so the page shows why the schedule jumps. Exception: if Isaac has not decided his agenda for a work block, leave it an unfilled "Plan" bucket. Do not invent content.
4. Standing constraint: home (home) by 11:00pm. Check the evening arrival time against it and flag a schedule that lands later.
   - It applies only if Isaac sleeps at Alta that night. A one-way "Drive" event does not prove a same-day return. Ask if overnight status is unclear.
   - The 11pm line is an internal feasibility check. The page's closing line states the real finish time of the built plan ("9:00 Done!"). Never write "Home by 11:00pm" as the sign-off.
5. A calendar anchor with no location still needs a travel estimate, even if it has a rich description. Estimate the leg and flag it as an assumption if the location is unknown.
6. Blueberry events (Google Calendar `colorId: "9"`) and mentorship meetings get one prep block of about 10 min right before them. Do not fold it into the meeting slot.
   - Tag the prep "(talk)" when Isaac wants to gather his thoughts. He means talk it through out loud.
   - Plan a blueberry event ONCE: either morning drafting work already done for it, or one 10-min prep. Never both.
7. A gray event (`colorId: "8"`) titled with a four-digit number is a room reservation = terminal time. Do not ask what it is. Fill the window with keyboard tasks (Brain2 design, submissions).
   - Any bare four-digit room number, on any event color, is in the Library. Do not ask the building. Add a walk leg from the previous anchor.
   - Shrink a terminal task, not an anchor, to pay for the walk. Do hands-free tasks (a prayer) during it.
8. Physical books: if the day has a real Clark/Madrian (MBE/PSE 390) reading due or scheduled, put a "books to carry today" note at the top of the page and add the book to the packing list. A PSE 390 class on the calendar alone does not require the book.
9. A remote-work day removes the commute and travel legs around that work block.
10. A remote meeting that overlaps only part of a transit leg leaves the rest of the leg fillable. Find the exact portion the call uses (from the leg's sub-times). Fill the remainder by the transit rules below.
11. A "Maybe" event (your own RSVP `self: true`, `responseStatus: "tentative"`) gets a split. Do not pick one side.
    - Going: the event as an anchor, plus travel legs and prep (same rules as any anchor).
    - Not going: fill the same window with backlog work by the normal energy rules.
    - The split covers only the event window and its travel legs. Plan everything else once.
    - Notion day page: write a heading "Maybe: <event title>", then a two-column block, left "Going", right "Not going", each with its own timed checklist. If columns fail, use two toggles named "Going" and "Not going" under the heading. Never delete either side. Isaac picks during the day.
    - Brain2 app day text:

          split: <event title> | Going | Not going
          a: <Going anchor and task lines, one per line, normal syntax>
          b: <Not going task lines, normal syntax>
          endsplit

    - If the RSVP is unanswered (`needsAction`), ask Isaac. Do not split.

## Step 2: fill each gap with backlog items

- Drop chunked backlog items into a gap in sequence until their durations roughly cover the window. Items from different buckets can interleave.
- Never pad a gap with a filler item ("walk around", "take a break"). If real tasks leave a short gap, leave it empty or pull in one more real task.
- Do not schedule a second look at finished work. One prep task per item. No review passes.
- A mid-gap checkpoint timestamp (a bare `10:00` between tasks) is eyeballed and rounded. Do not back-solve it.
- Place a location-tied errand next to the anchor that puts Isaac near that place, not by urgency alone. Scan the anchors for a match first.
- "(talk)" means hands-free and eyes-free, not "in the car". It can stack with a concurrent physical task ("15 min talk, while packing up").
- Every walking or travel leg is a listen or talk chance by default. Do not wait to be asked.
  - If a walking gap has no task yet, place a `(listen)` or short `(talk)` backlog item before you leave it as a bare buffer.
  - This applies to every leg, including short local walks between personal anchors (leaving dinner for pickleball). Scan for legs after the last class too.
  - Scan the WHOLE day for the best-fitting listen item. Do not check only the leg's destination class. Before you finalize any walk leg, check every class and task on the page for an unplaced `(listen)` link.
- Build the first leg of the day (the walk to the first class) even with no calendar event. Estimate the walk time. Fill it with answer texts, a quick status text, or any floating "ask X" item.
- Pre-publish check: every `(listen)` and `(watch)` line has a `for <CLASS> <Topic>` label, and its matching read (if any) sits earlier on the day or is already checked.
- Pre-publish check: scan the first calendar anchor of the day. Confirm a walk or listen leg exists ahead of it. Also confirm no anchor uses 24-hour time.
- Pre-publish check: split every free block of 90 min or more into hourly timestamp headers (for example `6:30`, `7:00`, `8:00`). Put each task under the hour in which it starts, and size each hour to its tasks. A long block under one header is a defect. (Isaac, 2026-11-03: "you forgot to split it up by hour".)

## Step 3: apply the energy order

Isaac tires through the day and cannot focus late.

- Put the biggest, most important tasks in the earliest free windows (morning gaps, early afternoon). Pull due-soon big tasks forward from later days.
- Evening windows and the end-of-day commute get only small, easy tasks (short reads, a 5-min plan, a quick question list). Never put drafting, design, or a long read on the evening train or bus.
- A plan of many small tasks and no big ones is wrong. Check that the day's biggest due-soon items appear, and appear early.
- Inside a window, order biggest first, smallest last. A small task a meeting needs first (send the questions) may stay ahead of it.
- A mid-day reserved terminal block (a room reservation) is a good place for big terminal work.

## Fill transit and drive legs

- A transit leg is usable. Keep a call already on the calendar as an anchor, with its question prep before it. An `IF TIME` block is the only larger item allowed on a late leg, because Isaac asked for it. An early-day transit leg may take a bigger task.
- Fill a long leg close to its full length. Leave only a few minutes of buffer. An 85-90 min leg filled to 55-65 min is under-filled: add one or two more small items.
- A driving leg (a vehicle anchor, driven or driving) is fillable dead time. Size it like a transit leg. It is not exempt because it is one anchor.
- Split work by travel mode. On a train or bus Isaac can type: load those legs with `(terminal)` work first (subject to the small-task rule for late legs). When Isaac drives himself he cannot type: put `(listen)`/`(talk)` work there. Do not put reading or listening on a train leg by default. **Exception: dependency order wins over travel mode.** If a terminal item has a read/watch/listen prerequisite, the prerequisite goes first, even if it must sit on a train leg. (2026-11-05: the Global Manufacturing quiz went on a 12:38 terminal leg and its reading on a later leg.)
- If slack in one sitting can finish a whole multi-part assignment, finish it there. Do not split it across two later blocks. Check the remaining legs for same-item slack first.
- When backlog is pulled forward to fill idle time in one window, sweep the day's other comparable windows (the return commute is the usual one) and fill sparse ones too. Do this without being asked for each.
- After any edit that moves a leg's start or end time, re-run the fill check on that leg (mode, close to full length). A time change does not carry its tasks forward.

## Step 4: prerequisite-order audit (mandatory, every build and every edit)

A task that gates another must sit ABOVE it. Check these chains in the page's final line order:
reading/watching/listening before its quiz or exam; answers before the PDF or submit; brainstorm,
outline, draft, edit before submit; study guide before study before exam; call prep before the call.
The week page lists them in the right order. Copy that order. Never reorder to fit travel mode or energy order.

1. Save the fetched day page text and the fetched week page text to your scratch folder.
2. Run `python3 -I ~/.claude/skills/planning-daily/check_order.py <day.md> <week.md>`.
3. Every `ORDER` line is a defect. Fix it. Re-run until none remain.
4. Every `MISSING` line: the prerequisite is on the week page but not on this day page. Place it above the gate item, or confirm it is checked on an earlier day page. Never leave a quiz on the page with its reading unplaced and unchecked.
5. Put the script output in the final report. The script only knows quiz/exam/submit gates with a Canvas course link, so also check the other chains in the list above by eye.

## Step 5: sitting audit (mandatory, every build and every edit)

Step 4 checks order. This step checks adjacency. Order alone is not enough. (Isaac, 2026-11-09: Class Prep #20 had its reading at 10:35 and its answers at 3:00, "not the most effective way to work". YNG items were spread over the day, and the thinking was not on the page before the text to the group chat.)

1. **One sitting for a chain.** A read/watch → answer → submit chain (Class Prep, reflection, any "read then write") goes in ONE window, back to back. Answers sit right after the last read. Do not put an anchor, a class, or a gap of more than about 15 min between the last read and the answers. If the whole chain does not fit one window, put the whole chain in the next window that fits it. Do not split it to fill small windows.
   - Section-by-section reads are fine only inside the same sitting.
   - A listen/watch on a travel leg may stay on the leg only if the answers follow in the next window with nothing else between.
2. **YNG: think, then send, as one cluster.** Group all YNG items of the day by chat or person. For each message that needs a decision or content (due date, election strategy, team picks, meeting topics), place a visible thinking task (`(talk)`, 2-5 min) directly above the send task. Never put a send first. Never leave a thinking task without its send, or the reverse.
   - Place one YNG cluster per window. Do not scatter YNG items across legs. Split a cluster only when a send is tied to a time or place (a meeting, a walk to an event). Isaac states that tie. Do not infer it.
   - If a task depends on an answer from the chat (for example "who is staying"), the send goes first and the dependent task goes after the reply. Put it in a later window, with the reply as its trigger.
3. Pre-publish check: for each chain and each YNG cluster on the page, read the final line order and the clock. Report any chain with an anchor between its read and its answers, and any YNG send with no thinking task above it.

## Edit an already-built day plan

- Insert a new fixed-duration task by shrinking the loose buffer or prep time in that window. Do not move anchors or other named tasks. If no buffer exists, shorten one terminal task by a few minutes and move the rest to a later day. Never add filler to create a buffer. (`planning-reevaluate` uses the same shock-absorber idea.)
- If Isaac asks for "more homework, less driving/breaks/dinner", pack the day denser and trust his pacing. Shrink travel estimates to the minimum he states. Drop sit-down meal blocks and note when he will eat. Pull more due-soon backlog into the freed time. Use this only when Isaac asks for a denser day.
- Delete a day-plan line's weekly twin only when the line is checked (`planning-carryover-sync`).

## Open questions (do not assume; try the sources, then ask)

- How a leg's time divides among its tasks, when task durations sum to more than the leg.
- How Gmail items are placed and formatted on the day.
- Where exactly the "answer texts" item lands (time of day).
- The full flow for a day with no travel or transit leg.
- Traffic-aware drive time: no source exists. Flag drive time as an estimate. Do not invent a number.

## Notes pages for read-and-reflect items (Isaac, 2026-11-23)
Isaac takes notes WHILE he reads. Creating the page is YOUR job, never his. For any item where he reads or watches something and then answers, reflects, or takes an open-book quiz, make a notes page (child of the day page or the class toggle). Put the questions or prompt as headings, with a notes slot under each. Mention it directly under the read line, and write "taking notes in the page below". If he reads and answers at different times, mention the same page on both lines. Put the same page on the quiz line for open-book quizzes: it stays open during the one-hour quiz.
Pre-publish check (2026-11-30, Class Prep #26 miss): open every mentioned Prompt/notes page. If it is a bare question list with no slots under each heading (pages built before 11/23 or from an old template), rebuild it as headings + fill-in slots before you publish the day page, and confirm the answer lines carry the mention too.
Turned on (all but Career): MSB 300 gospel study and personal cases; REL A 250 Class Prep and Even As I Am; GSCM 211 and MSB 430 open-book quizzes; MSB 430 papers (thesis question on top); IS 111 GenAI reads; PSE 390 MBE and Ethical Leadership reads; MSB 341 practice final and competitor pages. Not turned on: Career (cover letter tips).

## Homework (changed 2026-11-26)
Isaac picks his own homework bullets on each daily plan. Do not choose or place homework on day pages. If he asks "what homework do I need to do right now", return in this order: (1) overdue, (2) due today, (3) important, (4) convenient for where he is now (use Calendar and context clues). Use live Canvas/Learning Suite data and the done ledger.

### Making a day's homework list (only on request: "make my bullet points for that day")
- Start with the lines under that day's work-day header in every bucket (class and non-class). Fill to that day's share of the week (frontload method in `planning-weekly`). With no week plan, fill about 50% of the day's open time, more if the next days are busy. If few things are due soon, say he is working early.
- On a Saturday, list only Saturday-only items and leftovers Isaac asks for. Saturday is a buffer.
- Suggest listens for car and walking time. They stay in the left column; the outline shows only the walk or drive leg.
- **Layout (changed 2026-11-28): tasks LEFT, timed outline RIGHT.** column_list: the first (left) column is the task list, the second (right) column is the timed outline. Notion mobile shows the left column first. An outline line that points to the tasks says "see left". (Before 11/28 it was the reverse; old pages are not changed.)
- Write the tasks as Notion checkboxes (to-do), not bullets.
- **Group the task column by work type under BIG headings (Isaac, 2026-11-27, headings made mandatory 2026-11-28).** Three groups in this order: `## Listen`, `## Talk`, `## Terminal`. Each is a real Notion Heading 2 (`##` in Notion markdown), never bold text. Drop an empty group. Order lines inside a group by the priority order above. The 11/27 page used small bold text, not headings, and put two watch items under Terminal.
- **Group by what the task needs, not by note-taking (2026-11-28):**
  - **Terminal** = needs a screen or keyboard: typing, writing, answering, submitting, a quiz, reading text.
  - **Talk** = hands-free speaking or thinking (calls, voice drafts, think-throughs).
  - **Listen** = audio or video, including `watch` items (videos are listen-only, `decision-making.md`). A listen stays Listen even when it has a notes page: Isaac can keep the notes in his head. Writing the notes down, if a deliverable needs it, is its own short Terminal line.
- Pre-publish check: the left column starts with a `##` group heading; every to-do sits under one of the three headings; no `listen`/`watch` line sits under Terminal.
- **Check Isaac's role before you list any class item (Isaac, 2026-11-27).** Before the list, load the matching `class-<name>` skill and drop items that are not his. Canvas shows every Writer/Leader item as unsubmitted. MSB 300 Personal Case roles: Case 3 Writer (done), Case 4 Leader (done), Case 5 Consultant: no submission and no reflection. The 11/26 Thursday list wrongly had Case 5 Submission and Case 4 Case Writer Reflection. Isaac: "Are you sure I'm the personal case writer for Case #4?" A job file for homework must say "read class-msb-300 first".

- In-car / voice READ items (Isaac, 2026-12-05): a "Read" item is read aloud word for word, the full text. Never give a summary in place of a read item: a summary is not doing the reading and is not good academic practice. Offer a summary only as an addition after the full read.

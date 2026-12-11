---
name: planning-weekly
description: Builds the Classes part of Isaac's weekly Notion plan: rolling the week page forward, chunking and formatting rules, header placement, and the class-planner build rules. Non-class buckets are in planning-weekly-other-buckets. Load for "plan my week" requests.
---

# Weekly planning (Classes, rollover, chunking)

Non-class buckets (YNG, Work, MISC, Calling, Employer A AI) are in `planning-weekly-other-buckets`.

## A line Isaac asks about goes on the week page

When Isaac asks "shouldn't there be X?" or leaves an `@CLAUDE` note on a plan, and X exists in
Canvas or Learning Suite, add the line to the week page in that same run. Do this even if it is due
next week. Do not only answer in chat. In the future, always add it.

## Weekly rollover

1. Create the new page under `🚦Weekly Plannings`. Title = mention-date of the new Sunday. Copy every
   bucket toggle and task from last week's page. Drop tasks already done.
2. Do not copy last week's Monday–Saturday day pages. Link last week's Sunday page (Isaac made it for
   the new Sunday) from the new week page.
3. Every rolled item (including last week's "Next <Day>" items) is placed again by the frontload
   method below. Its header becomes a work day, not its due day.
4. Before you add any ungraded item (listen, watch, read) from Canvas, the syllabus, or last week's
   page, check `~/.claude/planning-memory/done-ledger.md`. Skip every match. If the match is unsure, ask Isaac.
5. Pull Canvas and Learning Suite through the day after the week ends, including Monday-morning
   items. Put the real due date in the task line.
6. TED links: find the same talk on YouTube and link that. Lesson-page talks are embeds, not module
   items. Scan each lesson page body for them. Add each as a `(X min watch)` task (see
   `connector-canvas`). Never leave one out because the module list does not show it.
7. Every task gets a time and a tag.
8. Flag any class or assignment type you have no rule for. Do not guess. Write the flag as an inline
   `⚠️` bullet on the Notion page, where the content would go. Not only in chat. Isaac answers each
   flag in his next message.

## Day headers (changed 2026-11-28)

- **A day header is the target WORK day, not the due day.** Place each chunk by the frontload
  method below. This applies to every bucket (classes and non-class), not only classes.
- **The final graded line carries its due day in the task text** (`Take the X quiz, due Sat (15 min
  terminal)`). Only that line. Never in the tag, never on the chunk lines.
- **Due-time rule:** an item due at 8:00 AM is due the previous day for planning. A Monday-morning
  item counts as due Saturday. Sunday is never a work day.
- Work with a finish-by day after this week stays under a plain `Next <Day>:` header (its due day).
  Pull it into this week only into days that are under target, after this week's work fits.
- An item with no due date gets a work-day header too. Only a bare reminder (for example "Set up
  meetings with mentoring students") may float.
- **Isaac does not do homework on Sundays.** Isaac does not plan required work on Saturdays either
  (see the method). An item that opens on Saturday and is due Monday is the one exception: place it
  on Saturday and say so in chat.
- Verify the due date in every source (Canvas and Learning Suite) before you place. Do not trust memory.

## Frontload method (Isaac, 2026-11-28)

Why: Isaac works best early in the week. He is less effective near a deadline, and less effective
the longer he waits. Saturday has unplanned events. On the 11/22 week all 17 GSCM 211 readings
(about 230 min) and most non-class tasks sat under Saturday, and Saturday was very stressful.

Run these steps in order, after you chunk and size every item in every bucket.

1. **Work days.** Mon to Fri are work days. Saturday is a buffer: 0 required work. Sunday is off.
   If you plan mid-week, the work days are today (if before noon) to Friday.
2. **Capacity per day.** From Google Calendar: open minutes = 8:00 AM to 9:00 PM minus events and
   travel. Capacity = 60% of open minutes (meals, texts, breaks take the rest). Transit and drive
   legs add capacity for `listen` and `talk` items only.
3. **Week total.** W = the sum of the minutes of every chunk with a finish-by day in this week.
4. **Target per day.** Default shares: Mon 30%, Tue 25%, Wed 20%, Thu 15%, Fri 10%, Sat 0%.
   Mid-week: keep the shares of the remaining days and scale them to 100%.
   Target = W x share. If a target is more than that day's capacity, move the excess to the
   nearest EARLIER day with spare capacity, then to the next later day. Never to Saturday.
   If the total capacity of the work days is less than W, tell Isaac in chat. Do not fill Saturday.
5. **Finish-by day per item.** Finish-by = due day minus a buffer:
   - Small or medium item (up to 2 hours of work in total): 1 work day before the due day.
   - Big item (more than 2 hours, a group project, an exam, a paper): 2 work days before the due day.
   - Never later than Friday for an item due Saturday, Sunday, or Monday.
   - A light turn-in line (5 min or less) may sit on the finish-by day of its last chunk.
6. **Available-from day.** The day the item opens, or the day after its prerequisite phase.
7. **Place.** Sort chunks by finish-by day, then biggest first. Put each chunk on the EARLIEST
   work day from its available-from day where the day is under target and every cap holds. Never
   after its finish-by day. Keep the order of each chain (read before quiz).
8. **Caps (every day):**
   - Reading (`read` tag): at most 60 min per class per day, and at most 120 min for all classes.
     Spread a long reading across the days before the quiz or discussion that needs it. The quiz
     goes on the same day as its last reading chunk, after it.
   - Big item: each phase on its own day (see "Big items" below).
   - Mix: each work day has class work AND non-class work when both exist. No non-class bucket with
     3 or more items puts more than half of its minutes on one day. Calendar-fixed items stay on
     their day.
9. **Check.** List the minutes per day (all buckets) and the share of W. The curve must taper:
   Mon + Tue at least 50% of W, Thu + Fri + Sat at most 30%, Sat 0 required. Put this table in the
   chat report, not on the page.

### Big items: phases on different days

- **Paper, report, or group project:** three phases, each by section: (1) research each section,
  (2) first draft each section, (3) final draft each section. Research early in the week, first
  drafts mid-week, final drafts late in the week. Each phase on a different day, in order. The
  final draft is done by the finish-by day, and never on Friday or later for a Saturday-to-Monday
  due date (then it is done by Thursday). If fewer than 3 work days remain, use 2 days: research
  and first draft on day 1, final on day 2. Line format: `<Section>: research (X min)`,
  `<Section>: first draft (X min terminal)`, `<Section>: final draft (X min terminal)`.
- **Exam:** study guide on day 1, study on day 2, review on day 3 (Isaac still sets the total time).

### Finals (Isaac, 2026-11-29)

1. **Find every final first.** Sources: testing.byu.edu "My Exams" (Claude in Chrome; URL
   `/my-exams?yearTerm=<YYYYT>&course=<DEPT><NUM><SEC>`, e.g. `yearTerm=20265&course=MSB341002`),
   each Canvas syllabus, assignments, and announcements, Learning Suite gradebook, the BYU catalog
   "Dates & Deadlines" page, and Isaac's calendar. A class can test before finals week (MSB 341 Testing
   Center Dec 8-9) or on reading day (MSB 430 Dec 11). Separate exams from final projects or papers.
2. **Ask Isaac per exam:** difficulty, total time, and study method. Do not invent a method. He gives a
   sequence (for example: practice exam, study guide, 4 x 20 min study, retake, learn from mistakes, exam).
   Copy his sequence as lines, with his minutes.
3. **Start study the week before reading day**, slowly, and **study every exam topic every work day**
   (one short session per exam per day), so nothing is lost between sessions. Study blocks are a chain
   that starts on the first free day. **On the week page, put a class's study pool under real work-day
   headers (Mon to Fri) BEFORE that class's exam, in chain order** (Isaac, 2026-12-05; this replaces the
   2026-12-02 rule that put all study under one `Saturday:` header, which read as 12/12, after the
   exams). Exam study goes before other work on that day. Each day: at most 60 min of reading per class.
   Spread a long pool over the days before the exam, last review session on the last day before it. If
   the exam date is unknown (for example MSB 300 TBA), put its study on the lightest day of the days
   that remain and keep the inline TBA flag. If an exam falls on a later week (GSCM 211 Tue 12/15), the
   study still goes on real days this week, light days first. Do not leave a day header that has no task
   under it. Never put required study on Saturday.
4. In that week the frontload taper (step 9) does not apply: a flat curve is correct when the late days
   hold study for next week's exams. Do not report it as a failed check.
5. Study materials Claude builds (study guide page, practice test) go on the plan as a `(prompt)` line
   the day before Isaac's first study session that needs them.
- Align phases to fixed group syncs when they exist (research before the first sync, first draft
  before the second). See the `class-<name>` skill.

## Chunking and formatting

- **Only new, relevant pages go in a bucket.** Keep a Prompt page for a new essay or assignment. Do
  not keep or copy reference pages (Guiding Questions, study questions, old prompts, Names, Career
  Pages, Groceries-type pages). Pages Isaac made himself under the week page (for example a Groceries
  list) stay. Never delete them.
- **One task = one line = one smallest unit**: one reading, one scripture, one video, or one writing
  skill (brainstorm, outline, draft, edit). Never combine several readings or pages in one line.
  Each line gets its own time.
- **Less on the page, not more.** Use ONE plain day header per day for a class. No header per
  assignment. If more than two assignments are due the same day, summarize them plainly. A simple
  assignment with one short task is listed in due-date order under that day header. Before you
  build, read how Isaac edited the most recent class toggle and copy that layout.
- Pull every class through Monday morning after the week ends. For PSE 390 and IS 111, do not
  report "nothing due" until every source is checked.
- **Re-link every line.** Never write "see the X page above". A daily plan can split or delete lines.
- **Find sources now. Do not make a "find sources" task.** For Class Prep and Even As I Am, pick the
  extra scriptures (usually 5) and the extra talk yourself from the manual. Link each. Give each its
  own time. Manual: `churchofjesuschrist.org/study/manual/jesus-christ-and-his-everlasting-gospel-class-prep-material-2023`.
  Ask Isaac only for facts only he knows (his Even As I Am attribute).
- **Scripture references are linked in EVERY class, not only REL A 250** (Isaac, 2026-11-17). MSB 300
  Gospel Study lists have scriptures too. One scripture = one line = `[Read <Book> <ch>:<v> (1 min read)](url)`.
  Spell out the book name. URL: `https://www.churchofjesuschrist.org/study/scriptures/<volume>/<book>/<chapter>?lang=eng`.
  Volumes: `ot`, `nt`, `bofm`, `dc-testament/dc`, `pgp`. Link to the chapter, not the verse. Conference talks
  and devotionals in the same lists get their own linked line (see "LDS talks" below).
- **Chunk by the source's own structure first**: sub-sections, page numbers, listed videos. If a
  reading has none (for example a GSCM chapter in MyEducator), split by the lesson's learning objectives.
- **Never mark a chunk "(estimate)"** or flag its duration as provisional. Write the plain
  `(X min)` / `(X min talk)` tag, even for a chunk you sized yourself.
- Work Isaac says he will handle himself (for example MSB 341 Sprint 1): add a 5 min reminder at the
  end of his Sunday page. Add no placeholder tasks on the week page.
- An assignment announced on a class page but not yet in Canvas: add "Plan <assignment> (5 min)"
  under the Monday header. Do not plan its content.
- Mandatory in-person attendance (for example GSCM TA breakouts) is not a task.
- Physical textbook in hand: write "(X min read) — physical book". No link.
- No template for an assignment (Even As I Am): build the steps from the prompt page, mark the
  header "best guess", and let Isaac correct it.
- Use Isaac's stated time over an old estimate.
- Canvas quiz already graded: put the lesson's optional media (TED talks, articles) in the readings backlog.
- Do not plan things already on the calendar (for example the Alex case-interview practice). A
  Granola item for a calendar event is a routing problem: skip it.
- A required textbook Isaac does not own needs its own acquire-task, not only the reading. This
  differs from the "no working link" case in `connector-canvas` (source not findable vs. not owned).
- Do real-time lookups (transit schedules) directly with this session's tools (browser, WebFetch).
  Never defer them to a separate chat that cannot browse.
- Before you write one observed pattern down as the formula for a task type, ask "rule or one-off?"
  (a 7-step breakdown for one MSB 430 discussion post was specific to that topic).
- A proctored or online exam gets its own ~10-min "<Tool> Setup" task right before the exam item
  (for example Honorlock). Do not fold it into the exam estimate.
- Big or unclear deliverables (exam, essay) get a time budget first, not content. Isaac sets the
  total. Keep blocks generic ("Study 1 (30 min)"). Add topics and sources in daily planning.
  Isaac writes the steps when nothing walks you through the deliverable.

## Sizing and tags

- No chunk longer than 20–30 min.
- Reading time: ~5 min/page default, ~3 min/page for easier or larger text.
- Estimate quick familiar tasks yourself. Do not ask Isaac.
- **Notes during the read, short write-up after.** Isaac takes notes WHILE he reads a case or article that later needs a discussion, write-up, or quiz. The write-up then takes about 5 min (clean the notes, tell Claude to synthesize them into prose, submit). So the real time is in the read. Do not size such a write-up from its page count. For each read with a later deliverable: (1) put the read on the week page, and (2) have a note-taking guide for it (what to take notes on, from the prompt or rubric). (Isaac, 2026-11-08, MSB 300 Personal Case 4.)
- Work projects: chunk by section, not by activity type.
- You may drop reading-before-quiz under real time pressure. Do the graded item first and push the reading later.
- Change an estimate only when Isaac says so. Do not auto-adjust from logged pace.
- Standing estimates for EYARC items, journals, and other class items are in the `class-*` skills.
- **Tags** say who/how, not only how long: `(X min)` solo silent work; `(X min talk)` via the
  writing-agent project, for example while driving or walking; `(X min terminal)` at a computer;
  `(X min prompt)` hand it to Claude Code to execute, not scheduled for Isaac; `(X min listen)`
  audio or video kept in the plan to fill a hands-free commute window. A `listen` item does not
  compete for desk time. Tag audio and video `listen` or `watch` where they exist. Isaac prefers to listen.
- **A tag holds ONLY duration and type** (`terminal`/`listen`/`watch`/`read`/`talk`/`prompt`). Never a
  due date. Only the final graded line has "due <Day>", in its text, not its tag.

## Classes build rules

Classes come from Canvas and Learning Suite (`connector-canvas`, `connector-learning-suite`). Copy
small, well-defined items (the source names the task with a real estimate) close to verbatim, link included.

- **One `class-planner` agent per class**, not one pass across all classes. One pass holding every
  class at once drops per-class detail. `weekly-plan-builder` starts one `class-planner` for each
  class with real new work this week. A class with nothing new rolls forward unchanged, with no agent.
- **Three passes per class.** Build, then a breadth re-check against the source, then a formatting
  check against these rules.
- **Two-step placement (2026-11-28).** `weekly-plan-builder` computes the capacity and target per
  day first and gives them to each `class-planner`. Each `class-planner` places its class under
  work-day headers (finish-by, caps, phases). Then `weekly-plan-builder` runs a balance pass over
  ALL buckets (step 9 of the frontload method) and moves chunks between days inside each chunk's
  window until the curve and caps hold. Then `week-auditor` runs.
- **LDS talks:** the churchofjesuschrist.org (lds.org) link first. YouTube only if none exists. TED talks use YouTube.
- Split every assignment into its smallest possible parts.
- **Every reading or textbook chapter with a quiz or exam attached needs its own real reading chunk
  placed before that quiz.** Check this for every class, every week, before you report a class done.
- **Prompt and rubric check, every class (Isaac, 2026-11-17).** Before you build a Prompt page, and again before
  any submit, re-read the live assignment prompt/questions and its rubric. Report it by name ("question check:
  same / changed"). Come back to Isaac only for (a) a changed prompt, (b) a serious concern that the plan misses
  the rubric, or (c) a new assignment type with a rubric you have not seen (not a recurring one). Otherwise proceed.
  Without a rubric, check the prompt only.
- **"Read one of N" choices (Isaac, 2026-11-17).** Read the AND/OR wording and every link. For an OR choice,
  check each option's real length and place the shortest. Applies to every class.
- **Minimize flags.** Resolve what you can. Write a real unresolvable blocker as ONE short inline
  line. Never write a paragraph about your research. Information that is not a blocker (for example
  "pick who to interview", which is Isaac's own call) goes in the task line, not in a `⚠️` block.

## Validate questions before asking Isaac

Try these first: class skills, planning memory, done ledger, Canvas, Learning Suite, Calendar,
Gmail, Granola, and Notion. Ask Isaac only what none of them settles. State the sources you checked
(rule in `planning-eod`).

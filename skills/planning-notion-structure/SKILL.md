---
name: planning-notion-structure
description: The Notion page structure that is the source of truth for Isaac's weekly/daily plans (bucket toggles, day child-pages, Employer A AI rules). Load alongside any weekly-daily-planning task skill to know where things live in Notion.
---

# Notion structure (source of truth for output)

## Pages

- Root: `🔬 Personal / 🚦 Weekly Plannings`.
- Each week is its own page. The title is the Sunday date that starts it. Weeks run Sunday to Saturday.
- Sunday's content is directly on the week page. Monday to Saturday are child pages. Each is a time-stamped checklist for one day.
- Put a new day page right after the previous day's page in the block list, not at the end (Wednesday immediately follows Tuesday).
- **Day page layout (changed 2026-11-28):** two columns. LEFT = task list (to-dos under `## Listen`, `## Talk`, `## Terminal` Heading 2 blocks). RIGHT = timed outline. Notion mobile shows the left column first. Full rules: `planning-daily`, "Making a day's homework list".
- **Week page day headers are work-day targets**, not due days (since 2026-11-28, `planning-weekly`). Only the final graded line of an assignment carries "due <Day>" in its text.
- The `*TEMPLATE*` page under Weekly Plannings is stale (wrong semester's classes). Do not copy it. Confirm current classes from Canvas.

## Top-level toggles on the week page

Five toggles, each with an icon in the summary text so Isaac can see them: `👬 YNG`, `🏋️ Work`, `🎓 Classes`, `🧩 MISC`, `⛪ Calling`. Match toggles by name and ignore the icon.

- `🏋️ Work` holds two sub-toggles: `Employer B` and `Rental`. It is the single bucket for all work tasks (product-specific or general admin). `Employer B` replaced `Employer A AI`. If you find a separate `🏋️ Work` or `Employer A AI` toggle outside this layout, delete it and merge its tasks into `Employer B`.
- `🎓 Classes` has one sub-toggle per course.
- `🧩 MISC` holds `Mentoring` and `Career (where, what, why)` as sub-toggles. Any MISC group with 2 or more tasks gets its own sub-toggle. Single tasks stay loose in MISC. `Mentoring` is not top-level.
- Sub-toggles (`Employer B`, `Rental`, `Mentoring`, `Career`) carry no icon.
- Goal and project buckets are an open list. Treat names as variable.

## Work reference files

- The `Employer B` toggle is a task list, not a file archive. Do not link project reference files (docs, notes, drafts) into it. Allow only real tasks, day headers, and rarely a Prompt-page link that is part of an active task's own checklist.
- Mention reference pages (Product X product work: pattern notes, draft-issue logs, [manager] reports, usually side-effect sub-pages) on the real top-level `🏋️ Work / 🤖 Employer A` page. It is a sibling of `Personal`, `Projects`, `School`. It is not under Weekly Plannings. Use the file-by-reference mechanism in `connector-notion`. Never relocate the sub-page from under its day page.
- Exception: a page that is a genuine child of the week page itself (not under a day, for example a stray "Links / Info" dump) can be moved to `🏋️ Work / 🤖 Employer A`.

## Keep the page clean

Isaac wants plans clean and neat enough to glance over and see what is next. This applies to every agent that writes a task line or note onto a plan page.

- Do not clutter a task line with due dates, flags, or annotations. Allow only the task text, a time, and a tag. One exception: the final graded line of an assignment carries "due <Day>" in its text (`planning-weekly`).
- Do not append explanatory or timing commentary when you resolve a line (`planning-carryover-sync`). Put reasoning in chat or in the planning memory store.
- Fold same-day EOD findings into memory at once (`improvement.md` in the planning memory store). Do not append a visible note at the bottom of the page.
- Keep links inside a bucket relevant to a specific task this week (Isaac: "Stop linking things inside the buckets").
  - Keep in a bucket or class toggle only: the Prompt/Questions page of a task on that toggle; a page tied to a goal worked this week; notes that feed a listed task (class notes behind a re-do).
  - File everything else by reference on its real home page and remove it from the bucket. YNG side pages (email draft, interview questions) go on the `👬 YNG` page under 🛠️ Projects. Every class sub-page (prompts, questions, report notes, drafts, research notes for a class) goes by reference on that class's page under 🧠 School / 🎒 F26, whether or not the assignment is due this week (Isaac 2026-11-27: he looked for the MSB 430 Marketing 4 Ps notes on the MSB 430 class page and they were only in the week toggle). A week-toggle mention is allowed in addition, never instead. Research notes and lists go on `Curiosity`. Career notes go on `Career Networking`.
  - Never link a Groceries page to a bucket for Isaac. He makes a groceries plan on a day page and references it there. Reference it only when a daily plan needs it.
  - Check this on every weekly build and every EOD filing pass.

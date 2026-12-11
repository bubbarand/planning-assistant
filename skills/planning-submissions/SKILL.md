---
name: planning-submissions
description: Submits a finished assignment on Canvas or BYU Learning Suite via browser automation — flows, click-verification cautions, and multi-file/combined-PDF handling. Load only when Isaac has explicitly asked to submit/turn something in.
---

# Submissions (Canvas and Learning Suite)

## Shared rules

- Submit only when Isaac explicitly asked to turn something in, or confirmed the target after you asked. Submitting is outward-facing and hard to undo.
- Controls in these flows often do nothing on the first click (ref-based or coordinate-based) and fire on an identical second click. Screenshot or re-check after each click. If nothing changed, click the same spot again.
- If a coordinate click still does nothing, switch: run a fresh `find` right before the click, then click that result's `ref`. Do not repeat the same coordinate.
- After any state-changing click (follow, submit, check off), verify with a fresh screenshot.

## Canvas

Use the browser (Claude in Chrome), not the API token. Isaac is logged in to `byu.instructure.com`.

- Flow: find the course, open the assignment, click "Start Assignment", pick the submission tab (File Upload is usually default), use the `file_upload` tool on the file input's `ref` (found with `find`), click "Submit Assignment". Verify: the button flips from "Start Assignment" to "New Attempt".
- Never click a file input directly. It opens a native picker you cannot see.
- Check "Allowed Attempts" on the assignment page before you submit. If only 1 attempt is allowed, tell Isaac and get a yes first, even if he already said "submit it".
- The upload form can stay hidden after the first "Start Assignment" click, while its file input still accepts `file_upload`. Click "Start Assignment" again until the form shows the attached file name.
- After a scroll, a coordinate click on "Submit Assignment" can miss. Use `find` + ref-click.
- Confirm with the API (`/assignments/<id>/submissions/self` gives `workflow_state: submitted`), not only the button label.
- Watch for duplicate assignment entries: same title, instructions, points, due date, different IDs. Check the assignments list and Modules page for a real difference (due date, points, module position). If none, ask Isaac. If truly identical, his call is to submit to both.

### Multi-part submissions that must be one file

- Read the assignment page text first (`get_page_text`). It states file-format requirements ("combine your reflection and the pdf report into one file"). Do not assume from Isaac's phrasing.
- Build the combined PDF with the `pdf` skill: a small reportlab script renders the text pages and pypdf merges them with the existing PDF(s).
- `pip install` outside a venv fails (externally-managed-environment). Create a throwaway venv in the scratchpad: `python3 -m venv venv && ./venv/bin/pip install reportlab pypdf`. Run scripts with `./venv/bin/python`.
- Never edit the human-written part. If Isaac's own unedited writing is required (for example "no AI" reflections), render it verbatim. No rewriting, no typo fixes.
- Reflection or journal text often lives in a linked Notion subpage off that day's page, not inline. Check the day page for a nested page link (for example "IS 111 Reflection Essay") before you ask Isaac to paste it.

## Learning Suite

These are quiz/exam objects, not file uploads.

- Flow: Assignments page (`/student/home/assignments`), click the row to expand it, "Begin exam", exam info page (`/student/exam/info/id-<hash>`, shows time limit, attempts, honor code), that page's "Begin Exam" button, the real exam (`/student/exam/exam`, live word counter), type or paste the answer, "Finish and Submit", confirmation modal, "Submit Exam" (redirects to the info page).
- Confirm success by re-reading the info page's "Previous Attempts" for "Submitted: `<date time>`". A score of 0 until hand-graded is not a failure.
- The assignments list does not auto-collapse other rows. Stale screenshot coordinates expand the wrong row after reflow. Re-`find` the exact assignment title before each click, or re-screenshot right before each coordinate click. Several rows open at once is harmless if you verify which row's button you click.
- A new browser tab or tab group does not inherit an earlier sign-in, even the same day. Expect to re-authenticate per tab group. If you land on the BYU CAS login page, ask Isaac to sign in.
- Before you export or submit a Class Prep Questions page, cross-check its Q4 (extra talk) against the day page's checked-off "extra talk" listen task. The Notion page can hold last week's talk and quote pasted in. Once you know the real talk, verify the quote against the talk text (WebFetch the churchofjesuschrist.org page). Do not trust the quote already in the Notion doc, and do not reconstruct one from memory.
- Before you regenerate an export PDF, check for an existing same-named file in `~/Downloads/School/`. If it is newer than or equal to the Notion page's `page_last_edited_at`, it is current. Do not rebuild it.

## After every verified submission

In the same turn, after the submit is verified: check off, then REMOVE, every line for that assignment from today's day page AND from the week page's bucket toggle (the "Submit ..." line, its prep/answer/write lines, and the notes-page mention line on the day page; the notes page itself stays). Do not leave it to EOD carryover-sync. (Isaac, 2026-11-30: "Every time you turn something in, you can check it off my daily plan and remove them from my daily plan and weekly plan." Replaces the 2026-11-18 check-off-only rule.) Follow `connector-notion` "Delete one line from a weekly toggle": copy each line from a fresh fetch, then re-fetch and compare the toggle after the edit.

- **Honor Code pledge (Isaac, 2026-11-27, standing):** Isaac always accepts the BYU Honor Code pledge on Learning Suite "Begin Exam" and "Submit Exam". When he asks for the turn-in, click through both without asking. Do not stop to confirm it.

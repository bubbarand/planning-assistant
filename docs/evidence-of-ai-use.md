# Evidence: prompt history for the planner + agent-router (for the IS 111 final)

Sources: `~/.claude/history.jsonl` (787 related prompts, 8/24 to 12/10), the Compound ledger (176 logged lessons), and the Sprint 1-2 review/retro files.
Raw pulls (PRIVATE, contain Employer A/Employer B/personal data, never show on screen): `prompt-history-all-since-aug.md`, `prompt-history-planner-router.md`.
Everything below is paraphrased from your own prompts; dates are the prompt dates. Safe to show: the themes and the ledger lessons that name no company or person.

## A. How the build grew (timeline)
| Date | What you asked for | What it became |
|---|---|---|
| 9/8 | Guess at what an AI agent and a "skill" are | The starting idea: skills that switch on under conditions |
| 9/10 | Compare Codex and Claude Code; asked Codex for a model-agnostic weekly-planner plan | First test of more than one tool |
| 9/12-9/13 | Gmail + Calendar readers, "write what we learned into the skills" | Weekly + daily planning skill; you "train" it by showing real days |
| 9/14 | "How do skills interact with the context window?"; pull Granola notes into Notion | Context-window thinking; Granola connector |
| 9/15 | Re-evaluate a day when plans change | Re-evaluate mode |
| 9/16 | Buckets: Work vs Employer A AI; pro/con of splitting daily and weekly | First split into separate skills |
| 9/28 | "Try the full meta-skill split now"; frontrunner (transit) skill | Router skill + task skills; transit lookup skill |
| 9/29 | Sprint 2: memory files, "Daily Plan Builder", did you learn from this session? | Memory store + agents + the learning demand |
| 10/2 | "One class-planner agent for all classes is not good: one per class" | Per-class skills and a class-planner agent per class |
| 10/1-10/2 | ChatGPT plan, opencode, Gemini tie-break, "GPT reviewed this?" | Model router (Claude / GPT / Gemini) + GPT reviewer |
| 10/5 | Goal: improve Claude's learning capacity | Compound loop (capture a lesson after each correction) |
| 10/9 | "ROUTER-V2: save Anthropic usage on all my work" | Agent-router mod v2, handoffs, spawn gate |
| 10/13 | Auto-supply with verification; launchd | Hooks + automatic weekly review |
| 10/22 | Project log (opt-in) | Opt-in project log |
| 10/29 | "Build EOD into daily planning" | EOD runs inside every daily plan |
| 11/20-11/21 | Which tasks go to Codex vs Claude; "Codex should use Notion"; Codex builds, Claude audits, Codex checks the audit | Codex-first lane + Gemini lane |
| 11/28 | "Frontload workload; Saturday is a buffer" | Frontload spacing rules |
| 12/8-12/10 | Meta ads, Android build, wrap-up filing by agents | Agents doing submissions and filing end to end |

## B. Capabilities (the demo list)
1. Weekly planning: reads Canvas modules, Learning Suite, calendar; one planner agent per class chunks the work into timed tasks; auditor agent checks the week page.
2. Daily planning: calendar skeleton, gap filling, energy ordering, transit legs (real UTA times), listen/talk/terminal grouping.
3. Re-evaluate: shifts times mid-day when something changes; never deletes tasks.
4. EOD: reconciles checked items, files sub-pages, triages Gmail, pulls Granola action items, mines habits.
5. Submissions: turns in finished work on Canvas / Learning Suite after your approval.
6. Memory store and per-class skills (rules you taught it once).
7. Agent router: sends each task to Claude, Codex or Gemini; GPT reviews Claude's answers; tier choice (Opus/Sonnet/Haiku); handoff file at the context limit; usage gates.
8. Compound loop: every correction becomes a rule in a skill, with a ledger and a weekly review.

## C. Problems overcome (pick 4-5 for the video)
1. **Context rot.** One big skill made the agent forget details. You split it: router skill, task skills, one skill and agent per class, memory files (9/16 pro/con, 9/28 meta split, 10/2 per-class agents). Sprint 2 retro: "I was trying to reduce context rot and I did."
2. **The same mistakes came back.** 9/29: "Did you learn from this session? If not, you are disobeying the skill manager." Fix: the Compound loop (hooks force a capture step; a ledger of 176 lessons; a weekly review). Proof: "fill transit legs with tasks" recurred 6 times (9/22 to 10/1) before it was written as a gate; the UTC date bug (a Saturday 11:59 PM item read as Sunday) happened on 9/12 and again on 10/18, which led to a "convert to Mountain time before any date filter" rule.
3. **Usage limits.** You hit the Claude limit and bought a ChatGPT plan (10/1), built the router (10/2-10/9), tuned it to use Opus more when Sonnet left usage unused (11/12), then Codex-first (11/20). Router bugs you found yourself: the GPT reviewer replaced the full answer so you lost context (10/2); the prompt drop failed (10/9); it never sent the final output (10/26); Codex took over Chrome while you typed (11/27) so it is now banned by default.
4. **Wrong order and wrong guesses.** 11/5 and 11/9: a quiz was placed before the reading it depended on; fix: a dependency-order check in the day-page audit. 10/12: "Did it actually read the assignment page, or did it just guess?" Fix: re-read the live assignment before building and before submitting. 11/12: a re-eval removed tasks you only wanted re-timed; fix: re-eval changes times only.
5. **Trusting AI output.** GPT reviews every Claude answer; Claude audits Codex; Codex audits the audit (11/21); a lint script checks placed tasks; you never accept "done" without a check (Sprint 4-5 retros).
6. **Tools do not always do what you expect.** Notion edit quirks (a mention tag breaks the whole batch, guessed text fails); headless Gemini cannot read files; a process wait that matched itself; "Codex has no browser" turned out to be wrong, so now test the real mode first.

## D. Lessons that name no person or company (good to read on screen)
- "A mention-page tag inside an update_content old_str never matches and drops the whole batch." (10/5, notion)
- "Convert Canvas due_at to Mountain before any date filter; a Sat 11:59 PM item read as Sunday in UTC and was dropped." (10/18)
- "A headless session stopped by the usage breaker exits 0 with no work; count progress by git HEAD change, not exit code." (10/13)
- "Test a tool in the real mode before saying it cannot do something; I said Codex had no browser and was wrong." (11/23)
- "Never wait for a process with pgrep -f on a string in my own command line; it matches itself." (11/23)
- "Day-page builds put a terminal quiz on an earlier leg than its reading; added an order check." (11/5)
- "In a re-eval, change times only." (11/12)

## E. Not found / confirm
- The earliest Sprint 1 reviews are in the old Brain2 repo (now in the Trash; the GitHub copy still exists: bubbarand/brain2-product, sprints/sprint-1-review.md and sprint-2-review.md).
- The numbers in the video (hours saved, tasks per week) are not in the history. Only say a number you can show.

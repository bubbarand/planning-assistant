Make my task router save Anthropic usage on all of my work. This is a long build that you run on your own. I will not watch the session, so make the decisions yourself, record them, and continue. The stop conditions are at the end.

## Why this work exists

My agent-router mod (`~/.claude/mods/agent-router`, rules in `~/.claude/skills/model-router/SKILL.md`) was built to move work from Claude to GPT (`codex`) and Gemini (`agy`). It does not do that yet. The 7-day baseline of 2026-10-09 is in `EVAL-LOG.md` row 43. Read that row, and rows 18 to 42 for what was already tried. The main numbers:

- 155 of 161 prompts stayed in Claude.
- The Opus main session was 89% of the week's usage. Context re-reading (cache read and cache write) was 84%; written output was 15%.
- The 4 largest sessions were 43% of the week. Each had 76 to 216 model calls at a median context of 207k to 320k tokens.
- So the cost is: number of model calls, times context size, times the Opus price. A decision about one prompt changes almost nothing. The saving comes when the model calls of a task happen outside Claude, or happen in a small context, or happen on a cheaper tier.

All these shares use API list prices as a proxy; the weights of my plan are not known. 2026-10-08, the day of the last router build, was 32% of the week on that proxy (row 43 does not separate the build from the other work of that day). Do not repeat that. How you do this build is part of the test of the idea: Claude plans, specifies and verifies; GPT and Gemini write the code.

## My decisions (do not reopen them)

1. Opus stays the default model for the main session. A cheaper tier is only for a task that is obviously simple. If you cannot tell, it is not obviously simple.
2. The 150,000-token context limit becomes a hard handoff. It is a status line today (`CONTEXT_NUDGE` in `hooks/router.ts`).
3. Work that is not planning does not need to run on Anthropic. The router must send real work to GPT and Gemini, not only single questions.
4. My planning system (the skills that `CONFIG.planningSkills` in `hooks/router.ts` matches: `weekly-daily-planning`, `planning-*`, `connector-*`, `class-*`, `frontrunner-trip-planning`; and the agents in `~/.claude/agents`) must continue to work as it does now. Do not change its behavior, and keep its exemptions in the router.
5. Gmail, Calendar, Google Drive, Granola, Canvas, Learning Suite, Chrome and Keychain credentials stay in Claude. Notion is open to GPT and Gemini. Do not work on Google connectors for Gemini or GPT; that item waits on Google.
6. The guardrail stays, and it applies to each path that leaves Claude: a routed prompt, a delegated task, the files given with it, a follow-up, a summary request and the GPT checker. No secret or key goes into any of them or into a log. (A CLI may use its own stored sign-in.) GPT and Gemini may read and write Notion through the tools already allowed. All other send, edit, delete, submit and pay actions on my accounts stay in Claude with my approval. A file write is permitted only inside the folder that the router gave to that run. Today the guardrail is only text in a note (`GUARDRAIL`); where a phase depends on it, enforce it or keep that work in Claude.

## What to build

Decide the design yourself from the diagnostic. These are the outcomes I want, in priority order. If the diagnostic shows a different order saves more, use that order and record why.

**Phase 0: diagnostic (no behavior change).**
- Find what the mod API permits. The types are in `.claude-plugin/types/`. I need facts, with the type or function name for each: can a hook set or change the model for one turn or one session; can it replace or block a prompt; can it run a process that takes 10 to 25 minutes and then give its result to the session; can it start a new session or write a handoff; what does it know about context size and rate limits. Use the `claude-code-guide` agent or the plugin-authoring skill if the types do not answer a question. Two leads, found on 2026-10-09 with `grep` in `claude-code/index.d.ts` and not yet tried: the `turn.step` hook can name another model for one step (`next({ ...e, model })`), and `$.process.run` has a limit of 10 minutes, so a longer run needs `process.spawn` or a detached process.
- Join `decisions.jsonl` (router lines have `session`) with the transcripts in `~/.claude/projects` for the same sessions. For each of the 15 costliest sessions since 2026-10-02: what was the task, which parts needed a Claude-only system, which parts were self-contained (drafting, research, code, review), and what share of the session's model calls those parts took. The result is one table: the kinds of work that can leave Claude, ranked by the usage they would save.
- Find why the existing `DELEGATE` note and the `ask-gpt` / `ask-gemini` scripts are used so little (16 of 41 logged turns had a delegation, and the large turns did not).
- Write a measurement script in `scripts/` that reproduces the row 43 numbers from the transcripts (each API call counted one time by message id; shares by model, main session or subagent, token kind, day and session). It is the before-and-after measure for each later phase. Fix the interval, the time zone and the price table in the script, and print raw token counts next to the weighted shares. Count calls to `codex` and `agy` as invocations; their internal model calls are unknown unless the CLI reports them.
- Limit the diagnostic: one scripted extraction for the 15 sessions and at most 2 more looks at any one session. Record what stays unknown. Give the classification of session content to GPT or Gemini where no secret is in the input.

**Phase A: hard handoff at 150k context tokens.** When the context of the main session reaches the limit, Claude finishes the current step, writes a short handoff note (goal, done, not done, files or pages in a half-changed state, next step) to a known location, shows me the one line I must type or paste to continue in a new session, and stops. New work in the old session is refused after that, with a clear override (in the style of `/router go`). Points the design must settle:
- "Current step" means a tool operation that has already started, or a set of writes that must finish together (a planning run in the middle of its Notion writes). It does not mean the rest of the task.
- After the limit: no new task work; in-flight writes finish; results of running subagents are recorded and do not start the main loop again; the handoff note is written one time, to a file named for the session.
- The GPT checker must not send a revision turn into a session that is stopping or stopped.
- The override for the context limit is separate from `/router go`, which switches off the reserve breaker today.
- The stopped state must hold after a reload or a resume of the session.
- If the API cannot enforce one of these, say so in the log. Do not call the limit "hard" when it is only a note.

**Phase B: a whole task leaves Claude.** When a prompt starts a task that is self-contained (it needs no Claude-only system and not the earlier conversation), the router gives the full task to `codex` or `agy` as an agent with write access to one folder, and the Claude session receives only a short result: what was made, where the files are, what was not done. Things to solve, among others: how the router knows a prompt starts a task; which folder the other model gets; how my follow-up prompt reaches the same GPT or Gemini run (they cannot see the Claude conversation; `codex exec` has a resume function, check `agy`); what happens on a timeout, an empty answer or a refusal (the task must come back to Claude with nothing lost); how I see progress during a long run; and how I say "keep this one in Claude" or "that route was wrong" (`/router bad` only records a mark today).

Known risks in Phase B; each needs a test or a recorded limit:
- **Failure is not an answer.** Today `runProvider` in `register.ts` turns a non-zero exit into error text, and `prompt.submit` relays that text as if it were the answer. A non-zero exit, a signal, a timeout, an empty answer and a refusal are all failures.
- **No lost task and no double write.** Before a run starts, save a job record (the original prompt, folder, provider, and the provider's session id when it has one). If the run fails before it does anything, the original prompt goes to Claude one time, and that attempt is not routed again. If the run can have written files, stop the worker, then give Claude the original prompt with the job record and the list of changed files. Never replay a run automatically.
- **Follow-ups go to the correct run.** Tie a follow-up to the job id of this Claude session. Never resume "the latest" codex or agy run. One writer at a time in a folder.
- **Prove the confinement.** `ask-gpt` sets `workspace-write` and `-C`, but it accepts input files from any path, and `agy` has Notion and Google connectors in its own settings (rows 38 to 42). A working folder and a sentence in the prompt are not proof. For each provider, test with made-up files what a run can read, write and call: a read of a file outside the folder, a write outside it (also through a symlink), and its MCP tools. If a provider cannot be held to the folder and to the allowed tools, do not give it routed write tasks, and record the limit.
- **Long runs.** Do not hold a hook open for a 20-minute run unless the API supports that. Phase 0 answers this.

**Phase C: the mixed task.** Most of my large sessions mix Claude-only parts with self-contained parts. A written note did not make Claude delegate. Make delegation the path of least resistance or enforce it at the tool call, as the spawn gate does for subagents (row 29). Candidates: a turn that makes a third web search is told to batch the rest through `ask-gemini --web`; a long draft or a standalone script is written by `ask-gpt --write`; a large file or page is summarized by another model before it enters Claude's context. Choose from the Phase 0 table, not from this list. A gate must not make a loop: one refused operation gets one delegation attempt, and when that fails Claude does the operation itself and the log shows it. The gate does not apply to the delegated worker's own calls or to planning runs. A summary from another model is data that can be wrong: it must point to its source, and Claude must be able to read the original part when a detail matters.

**Phase D: obviously simple tasks on a cheaper tier.** If the API permits a model change for one turn (see the `turn.step` lead in Phase 0), use it for prompts that are obviously simple and need the conversation or a Claude tool. If it does not, send the obviously simple prompts that need neither to Gemini (the router does this for a few prompts today) and record that a tier change is not possible. For a tier change: find how long it lasts (tool continuations, subagents, an error, a cancel), return to Opus on each exit path, and prove with a test that the next turn runs on Opus again. Do not do it through the global default model.

## How to work

- **Protect usage in this build.** Load the model-router skill first. You write a short spec file for each change (the behavior, the tests that must fail before and pass after, the files to touch). `ask-gpt --write` or `ask-gemini --write` writes the tests and then the code. The other one reviews the diff. You read the diff, run the tests, and decide. Row 38 shows this pattern worked. Use a Claude subagent only for work that needs Claude's tools, with `model: "sonnet"`, at most 2 at one time.
- **Keep your own context small.** Do not read a full transcript, the full `decisions.jsonl` or the full type files into the session. Use scripts that print small tables, and `grep` for the type names you need. Plan each phase so that it fits in a small context. The 150k limit applies to you too: if you come near it, write `HANDOFF.md` in the mod folder (goal, done, not done, half-changed files, next step) and stop with the one line I must type to continue in a new session. This is a permitted stop.
- **Known facts about the other CLIs.** Run one `codex exec` at a time, with stdin closed (6 in parallel gave no output). Headless `agy` stops with no output when the model tries a shell command, so its prompt must say "run no shell command; only read and edit files". `scripts/ask-gemini` adds that rule only with `--web`; with `--write` you must put it in the task text, or fix the script as the first change. An empty answer with exit code 0 is a failure. `references/gemini-dispatch.md` in the skill has more.
- **Make each change reversible.** Before the first change, run `git init` in `~/.claude/mods/agent-router` (it is not a repository today), add a `.gitignore` for `decisions.jsonl` and `.claude-plugin/types/`, and commit the current state. Commit after each change that passes. Copy `model-router/SKILL.md` before you edit it.
- **This hook runs in every session I open.** A fault in it breaks all my work, planning included, and I may have other sessions open during this build. So do not edit the live folder directly. Work in a copy of the mod (a git worktree or a copied folder) with its own log file. Run `claude plugin validate` and `claude plugin test` there, then prove each phase in a headless session (`claude -p`) that loads the copy through `CLAUDE_CODE_PLUGIN_DIRS`, with made-up tasks and no write to my real accounts or Notion pages. Move a change to the live folder only after that, as one commit that you can revert. Each new behavior needs an off switch that I can type. An unexpected fault in a hook must let my prompt go to Claude unchanged, one time; a refusal that is intended (spawn gate, reserve breaker, context limit) stays a refusal. Check how `logDecision` writes the log: two sessions at one time must not lose lines, and the write must not get slower as the log grows.
- **Limits on retries.** At most 2 write-and-review correction cycles for one change; then record the blocker and go to work that does not depend on it. If a proof is refused by a permission check, record "not proven" and continue; do not try the same refused action again and do not weaken a permission.
- **Write a test first** for each behavior, and see it fail on the old code. Keep pure logic in `router.ts`, `checker.ts` and `log.ts` and the hooks in `register.ts`, as now. Match the existing code style. Build only what a phase needs.
- **Log as the project does.** One row in `EVAL-LOG.md` for each change: what changed, how it was verified, the result, what is not yet proven. State plainly when a thing is not tested. Update `model-router/SKILL.md` and its reference files when a rule changes, and keep that file short, because the router model reads it on each prompt.

## Decisions and stops

Do not ask me to approve a design. When two options are close, take the one that is easier to undo, and write the choice and the reason in the log row. Put a question that can wait in a section "Questions for Isaac" at the end of `EVAL-LOG.md`, with the option you took, and continue.

You may change, without asking: all files in `~/.claude/mods/agent-router` and `~/.claude/skills/model-router`, and the non-secret settings of `codex` and `agy` that a phase needs (make a backup copy of a settings file first).

Stop and ask me only for these:
- a change to `~/.claude/settings.json`, to a planning skill or to an agent file in `~/.claude/agents`;
- a step that needs my sign-in, a payment, or a new account or key;
- a change that lets another model send, edit, delete or submit in a system other than Notion;
- the delete of a file that this build did not make;
- any usage window at 90%, the 5-hour window included (the reserve breaker stops you then; do not use `/router go` or a planning exemption to continue this build).

When you stop for one of these or for the 150k limit, write `HANDOFF.md` first, then give me the question or the one line to type. Do not wait in a loop.

## Done

- Phase 0 results are in `EVAL-LOG.md`: the API facts and the ranked table.
- Phases A to D are each live with passing tests and a real-session proof, or have a log row that says exactly why not and what is necessary.
- The measurement script exists, and one row gives the usage of this build itself (share of the 7-day total, and how many model calls ran in Claude compared with GPT and Gemini).
- Your last message to me has: what is live and how to switch each part off; what is not done; what I must do (if anything); what to measure in 7 days and the command for it. Write it in short, plain sentences. I read it cold, after other work.

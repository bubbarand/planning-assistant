---
name: model-router
description: Routes a task to whichever of Claude, GPT, or Gemini actually fits it best, picks the Claude model tier (Opus/Sonnet/Haiku) when Claude wins, and tie-breaks on usage budget when capability is roughly equal. Use when Isaac asks to route/dispatch a task, hands over something ambiguous about which model should do it, or when a task's shape obviously fits one lane better than Claude just doing it directly. Load it FIRST, before any Agent spawn, when Isaac asks for research bots, review/feedback bots, a multi-topic research report, or a study artifact.
---

## Decision steps

1. **Infra check.** A part of the task stays in Claude when it needs: Gmail, Google Calendar, Google Drive,
   Granola, claude-in-chrome, or Isaac's own data in memory. GPT and Gemini cannot reach these. Codex (GPT with
   full access since 2026-11-22) can reach Canvas and Keychain tokens, Learning Suite (through its `Google Chrome`
   tool), the shell, and Notion, so those parts go to Codex with `codex-job`. Gemini still cannot. Notion is open to GPT and Gemini (read and write, through their own
   connector); a large self-contained Notion part can go to `ask-gpt` or `ask-gemini`. Details:
   `references/connectors.md`, `references/credentials.md`. A request to teach, explain or recommend is not a
   memory task. Writing in Isaac's voice is not kept in Claude: it goes to Codex (`ask-gpt`) with the `writer`
   skill, and Claude sends or submits the result.
2. **Split, do not block.** Step 1 keeps only those parts in Claude. Send each part that is self-contained and
   large to another model: a long draft or page from local files, a standalone script, a review of local files.
3. **Web lookups.** Open-web research and fact checks go to Gemini by default (since 2026-11-30): one
   `ask-gemini --web` batch with all the questions. Gemini searches and returns the facts with their source URLs,
   so the raw results do not enter Claude's context. Do a lookup yourself only when it is one quick check.
   Rules: `references/gemini-dispatch.md`.
4. **Capability fit**, for what is left:

   | Task shape | Best fit |
   |---|---|
   | Multi-step agentic run, tool-calling reliability, coding inside this environment, UI work with many small visual loops | Claude |
   | Final-draft writing in Isaac's voice | GPT (`writer` skill in `~/.codex/skills`; Claude sends or submits) |
   | Fast divergent brainstorming | GPT |
   | Second opinion on a Claude answer or draft, review of local files | Gemini |
   | Code generation speed, edge-case-heavy snippets, standalone coding build | GPT |
   | Huge input: video, audio, long recording, 100+ page PDF, large image batch | Gemini |
   | Live Google Search grounding, batch of open-web fact checks | Gemini |
   | Conceptual explanation, summary of a public topic, general-knowledge Q&A, no tools or memory | Gemini |
   | Cheap, bulk or trivial task (lookup, reformatting, syntax question) | Gemini |

5. **Tiebreak**, only for a real toss-up: Gemini first (free tier), then GPT, Claude last. When no row fits or two
   rows conflict, route to Gemini. Never lower quality on a task that clearly needs the stronger fit.
6. **Claude tier.** Haiku: trivial classification and reformatting. Sonnet: planning work, small edits, lookups,
   and routine tasks. Opus: use it for any Claude subagent that does real work (a build, a review, a long draft, a
   debug, research that needs reasoning), and for any hard or high-stakes part. Sonnet leaves usage unused each
   week, so when a part is a toss-up between Sonnet and Opus, choose Opus. A subagent needs an explicit `model` on
   the Agent call (`"opus"` for real work, `"sonnet"` for light work); at most 2 run at one time. A hook enforces
   the limit of 2 (planning agents are exempt). Bots: `references/bots.md`.

## Dispatch

```
~/.claude/mods/agent-router/scripts/ask-gpt [--write] [--dir DIR] "<task>" [file ...]
~/.claude/mods/agent-router/scripts/ask-gemini [--web] [--write] [--dir DIR] "<task>" [file ...]
```

Give the task and file paths, not pasted content. The scripts print only the final answer and write a line to
`decisions.jsonl`. Relay the answer or a summary; do not copy a reasoning trace into this session. Run one
`ask-gpt` at a time. Run every `ask-gemini` call with `run_in_background` (median about 5 minutes); `ask-gemini`
also logs each call to `~/.claude/gemini-jobs.jsonl`. Failure notes and CLI facts: `references/gemini-dispatch.md`.

## Cheap lane (skills tagged `tier: haiku`)

A skill with `tier: haiku` in its header is a defined, repeatable task. Run it in an Agent with `model: "haiku"`,
not in the main session. Rules:
- No skill yet, but the task is repeatable (a browser flow, a scrape, a form): the first run uses Sonnet or Opus
  and writes the skill as it goes. Add `tier: haiku` to the skill when the run succeeds. Later runs use Haiku.
- A Haiku run that fails the same way twice stops and goes up to Sonnet, with the failure note.
- Long runs (scrapes): one fresh agent per batch, short tool output, no screenshots when `javascript_tool` works.
  An agent starts with about 70k tokens of context, so many small agents cost more than a few full batches.
- A scheduled job (CronCreate has no model setting) must start its prompt with "Run this in an Agent with model
  haiku" when the skill is tagged, or "model sonnet" for other light work. Never leave it on the session model.

## Code to GPT (only when it is a net gain)

Claude output costs about 5 times Claude input. A short spec is cheap, long code is not. Send a coding task to
`ask-gpt --write --dir DIR` when ALL are true: the code is over about 150 lines or 3 files; the spec fits on one
page plus 5 files or fewer to read; a test or check command exists. Keep it in Claude when the work needs repo
exploration, step-by-step debugging, a visual loop (UI), or is a small change.
- Put the spec in a file and give the path. Tell GPT to run the check command itself.
- GPT's answer must be only: files changed, the diff summary, and the test result. Read the full diff only if a
  test fails.
- Use a task-specific folder (`--dir`) so GPT does not read the whole repo.

## Jobs (a whole task leaves Claude)

The hook sends a self-contained `task` prompt to GPT or Gemini as a job in `~/Downloads/Projects/routed/<date>-<id>`.
A message `[agent-router] Job <id> ...` is the result: tell Isaac what was made and where; do not do the task
again. A prompt with `Job <id> ... failed` is a task that came back: do it yourself in that folder, read the
changed files first, and do not send it to another model. Commands: `/router job` (status), `/router keep`
(move the running job to Claude), `/router jobs` (on/off). `gpt task: ...` or `gemini task: ...` starts a job;
`claude: ...` keeps a prompt in Claude. After a job result, Isaac's next short prompt goes to the same job as a
follow-up (no Claude turn); `/router bad` gives the last job's task back to Claude one time.
Web gate: the third web lookup (`WebSearch`/`WebFetch`) of a turn is refused one time. Put the rest in one
`ask-gemini --web` batch; if that fails, do them yourself (the next call passes). `/router web` toggles it.
Simple tier: for a prompt that needs Claude and is obviously simple, set `"simple": true` only when sure. Then
the turn runs on Sonnet while no Opus step has run in the session. `/router tier` toggles it.

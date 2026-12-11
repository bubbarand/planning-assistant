---
name: compound
description: The Compound loop — how Claude turns each correction, solved problem, or confirmed approach into a permanent improvement, so the same lesson is never taught twice. Load when a hook message starts with "[compound]", when a Stop hook says "Compound step owed", when Isaac asks "what did you learn" / "learn from this", or when he asks for the compound review.
---

# Compound loop

Source: the Compound Engineering framework (Plan -> Work -> Review -> Compound). Each unit of
work must make the next unit easier. The first three steps already exist in Isaac's system. This
skill owns the fourth step and the weekly review that checks it.

| Step | Where it lives |
|---|---|
| Plan | Recalled memory (`MEMORY.md`), the task's skill, `planning-memory/` |
| Work | The task's skill or agent |
| Review | Isaac's corrections, `agent-router` checker, `eod-improvement` (planning only) |
| Compound | This skill. Enforced by hooks in `~/.claude/compound/compound.py` |

## Compound step

Run this in the same turn as the correction. Do not batch it for the end of the session.

1. **Name the lesson.** One sentence that a future session can act on with no other context.
   Include the cause, not only the symptom.
2. **Test it.** Is it applicable (it changes future behavior) and durable (it applies to more
   than this session)? If not, run `skip` with the reason and stop here.
3. **Find the key.** Run `grep -o '"key": "[^"]*"' ~/.claude/compound/ledger.jsonl | sort | uniq -c`.
   If the lesson is a repeat, use the existing key. If it is new, make a short kebab-case key.
4. **Write it to one store.** Use the routing map. Edit the existing rule if one exists. Do not
   make a second copy.
5. **Log it.** Run `python3 ~/.claude/compound/compound.py log ...`. The tool refuses a
   `--stored` path that does not exist. The tool prints the occurrence count and the level.
6. **Do the level action** that the tool prints (see the escalation ladder).
7. **Report.** End the answer with `Compounded: <lesson> -> <file>` or `Compound: none (<reason>)`.

Confirmed approaches count also. When Isaac confirms that a non-obvious approach was correct,
run the same steps.

## Routing map

Each lesson has one home. Choose the first row that applies.

| The lesson is about | Store |
|---|---|
| How to do a repeatable task: mechanics, tool quirks, a solved problem | The skill that owns the task (`~/.claude/skills/<skill>/SKILL.md`). No skill owns it and it will recur: make a skill. |
| The behavior of one agent | That agent's file in `~/.claude/agents/` |
| The behavior of a mod or script | The code, plus `EVAL-LOG.md` for `agent-router` |
| Isaac's planning trade-offs, habits, or plan-edit patterns | `~/.claude/planning-memory/` (see its `INDEX.md`) |
| How to work with Isaac in general; who he is | Memory, type `feedback` or `user` |
| Project state or a pointer to an external resource | Memory, type `project` or `reference` |
| A rule for every session in every domain | `~/.claude/CLAUDE.md`. Ask Isaac first. |

## Escalation ladder

The ledger counts each time the same key occurs. The count sets the level. This extends the
repeated-mistake policy in `planning-memory/improvement.md` to all domains.

| Occurrence | Level | Action |
|---|---|---|
| 1 | Note | Write the rule in its store. |
| 2 | Sharpen | Rewrite the rule where it lives: wording, position, example. |
| 3 | Gate | Convert the rule into a named, mandatory, numbered audit step. The result of the step must be in the report. Tell Isaac. |
| 4+ | Enforce | Propose deterministic enforcement to Isaac: a hook, a script, or a test. |

Reason: a rule that was written and then missed will be missed again. More words do not correct
it. Structure does.

## Review step (weekly)

A session-start hook says when the review is due (7 days). Offer it. Run it only when Isaac agrees.

1. Run `python3 ~/.claude/compound/compound.py review`.
2. Section 1 lists corrections with no ledger entry. For each one, find if the lesson is already
   in a store. If it is not, run the Compound step now.
3. Section 2 lists recurring lessons. Open each stored file and make sure that the level action
   was done.
4. Section 3 lists ledger entries whose file is gone. Move or remove the lesson.
5. Section 4 gives the detector quality. If skips are more than learnings, tighten `SIGNALS`.
6. Give Isaac a short report: lessons recovered, escalations made, decisions he must make.
7. Run `python3 ~/.claude/compound/compound.py review --done`.

Planning-memory hygiene stays with the `memory-hygiene` agent. This review does not repeat it.

## Enforcement (for reference)

Three hooks in `~/.claude/settings.json` call `compound.py`:

- `UserPromptSubmit` -> `detect`: a prompt that matches `SIGNALS` sets a flag for the session
  and adds the instructions to context.
- `Stop` -> `gate`: if the flag is still set, the turn cannot end until `log` or `skip` runs.
  The gate blocks one time only for each turn.
- `SessionStart` -> `due`: says when the weekly review is due.

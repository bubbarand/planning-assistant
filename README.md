# AI Planning Assistant (IS 111 Final Project)

A set of Claude Code skills and agents that plan one student's whole week in Notion, plus a router that sends each task to the cheapest model that can do it, a small web app that ranks what to do next, and a voice loop for use while driving.

Built September to December 2026 by Isaac Kaufman, solo, with Claude Code, Codex and Gemini.

## What is in here
| Folder | What it is |
|---|---|
| `skills/` | The planning skills: weekly, daily, end-of-day (EOD), re-evaluate, carryover sync, Notion structure, submissions, plus `model-router` and the `compound` learning loop. Class-specific skills, personal memory and credentials are left out on purpose. |
| `agents/` | The agent fleet: class-planner (one per class), week-auditor, daily-plan-builder, travel-agent, carryover-sync, gmail-triage, granola-agent, notion-filing, eod-improvement and more. |
| `router/` | The agent-router mod: sends work to Claude, Codex or Gemini, has GPT review answers, and writes a handoff file near the context limit. Includes its tests. |
| `homework-ranker/` | The new piece for this final: a web app that ranks homework chunks ("what now?") and, new this week, a sidebar that shows how full each bucket of the week is (total, done, left). `python3 hw.py serve`, `python3 -m unittest discover tests`. |
| `voice/` | The auto-send script for dictated replies and the read-aloud hook. |
| `docs/` | The agent-structure diagram and the evidence of AI use. |

## A typical week
See `docs/agent-structure.pdf`. In short: Sunday, one planner agent per class builds that class's part of the week page and an auditor checks it. Each morning the EOD agents close out yesterday, then the daily-plan-builder lays out the day from the calendar and real transit times. During the day the Homework Ranker picks the next task, and re-evaluate shifts times when plans change. Every correction is logged by the compound loop and reviewed weekly. The router decides which model does each job.

## Privacy
Names, addresses, employers and credentials were removed or replaced with placeholders (for example "Employer A"). The real planning data and memory are not in this repository.

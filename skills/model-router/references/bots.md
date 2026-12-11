# Research bots and review bots

Load this file when Isaac asks for "a research bot", "a feedback bot", or one bot for each topic.
"Bot" means "delegate this part", not "spawn a Claude subagent". Route each bot with the decision steps first.

- **Open-web research for a topic:** Gemini, one `ask-gemini --web` batch for each topic, questions only. Check the
  allowed-domain list first and add the `read_url(<domain>)` rules the topic needs.
- **Review, professor or second-opinion bot over local files:** GPT, `ask-gpt --dir <dir> "<task>" <files>`.
- **Claude subagent:** only for the part that Gemini cannot reach (blocked domains, PDFs that need parsing,
  multi-step source chasing). Then:
  1. Set `model` on the Agent call: `"opus"` for a bot that reasons or writes, `"sonnet"` for a bot that only
     fetches or reformats. The model-router skill must be loaded first, or the spawn gate refuses an Opus bot.
  2. Run at most 2 at one time. Six parallel Opus bots used about 240k tokens each and reached the session limit
     (2026-10-07). The hook refuses a third.
  3. Ask for the number of claims the deliverable needs (about 25 to 30 for a 1 to 2 page section), not 60 to 90.
- Tell Isaac the routing in one line before the first spawn, so he can change it.

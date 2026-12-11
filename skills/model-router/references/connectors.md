# Connectors: what each model can reach

| Connector | Claude | Gemini (`agy`) | GPT (`codex`) |
|---|---|---|---|
| Notion | yes | yes, read and write, same 6 tools as GPT (2026-10-08) | yes, read and write: search, fetch, create pages, update page, comments (2026-10-08) |
| Gmail | yes | no: config and sign-in done, read tools only, but Google refuses the calls. Calendar needs the Cloud project in the Workspace Developer Preview Program; the Gmail and Drive errors are not diagnosed (2026-10-08) | no: the codex sign-in with the current OAuth client failed (2026-10-08) |
| Google Drive | yes | no: config and sign-in done, read tools only, but Google refuses the calls. Calendar needs the Cloud project in the Workspace Developer Preview Program; the Gmail and Drive errors are not diagnosed (2026-10-08) | no: the codex sign-in with the current OAuth client failed (2026-10-08) |
| Google Calendar | yes | no: config and sign-in done, read tools only, but Google refuses the calls. Calendar needs the Cloud project in the Workspace Developer Preview Program; the Gmail and Drive errors are not diagnosed (2026-10-08) | no: the codex sign-in with the current OAuth client failed (2026-10-08) |
| Granola | yes | no | no |
| Canvas, Learning Suite (API key or browser) | yes | no | no |
| claude-in-chrome | yes | no | no |
| Open web | yes | yes, allowed domains only | yes |
| Local files | yes | inside its work folder | yes |

When a connector is set up for Gemini or GPT, change its row here, and remove it from step 1 of SKILL.md and from
the `claudeOnly` rule in `~/.claude/mods/agent-router/hooks/router.ts`.

Guardrail rule (Isaac, 2026-10-08; it reverses EVAL-LOG row 8): GPT and Gemini can read and write Notion through
their own connector. For all other systems they get read tools only: send, edit, delete, submit and pay stay in
Claude, with Isaac's approval as today. No secret or key goes to another model in any form.

Where the limits are set: `~/.codex/config.toml` (`enabled_tools` in `[mcp_servers.<name>]`) and
`~/.gemini/config/mcp_config.json` (`enabledTools`) plus the `mcp(<server>/<tool>)` rules in
`~/.gemini/antigravity-cli/settings.json`. A tool that is not in these lists does not exist for that model.

A connector with "no" in its row is not set up: for that connector, send only the questions or the files the model
needs.

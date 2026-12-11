# Dispatch rules for Gemini and GPT

Load this file before a web batch for Gemini, or when a dispatch fails.

## Web batch (`ask-gemini --web`)
- The script adds the lines that headless `agy` needs: `search_web` only, no shell or files, and "prefer primary
  sources, else UNVERIFIED". Without them 2 runs failed on 2026-10-02.
- Headless `agy` has no page reader (2026-11-30 test: its tools are `search_web`, files, shell, MCP; no
  `read_url_content`). It gives the source URLs from search, not text it read on the page. Do not tell it to use a
  read-URL tool. Its URLs are Google grounding redirects (`vertexaisearch.cloud.google.com/...`), so the script asks
  for the page title and site domain too; cite the real page, not the redirect.
- Put all questions of a batch in one call. One call for each fact costs more in overhead than it saves.
- Send only the questions. A web batch needs no notes and no private data, and never a secret or key. Ask for each number with the exact URL that was read.
- Claude checks at least one answer of each batch against its URL before the result goes into graded or shared work.
- Expect Wikipedia citations (3 of 3 in the 2026-10-02 test). Replace them with primary sources for graded work.
- Gemini is slower than Claude's own search (about 2 minutes for 3 facts, against about 20 seconds). The gain is that
  the search results stay out of Claude's context. Use it for batches, not for one quick check.
- `~/.gemini/antigravity-cli/settings.json` has `read_url(*)` (Isaac approved, 2026-11-30; the 72-domain list is in
  `settings.json.bak-2026-11-30`). It has no effect until headless `agy` gets a page reader. Never use
  `--dangerously-skip-permissions`.

## Files
- `agy` reads and writes files only inside its work folder (`--dir`). Put a spec file there, not beside it.
  Writing needs `--write` (`--mode accept-edits`).
- `codex` reads any path. Writing needs `--write` (`-s workspace-write`) and is limited to `--dir`.
- If a spec for Gemini says "no shell", tell GPT in its task that the line is not for it.

## Known failures
- `codex exec` hangs on an open standard input (10 minutes on 2026-10-08). `ask-gpt` closes it.
- 6 parallel `codex exec` calls gave no output (2026-10-05). Run one at a time.
- `agy -p` takes the next argument as its prompt, so options go before `-p`. `ask-gemini` does this.
- A large `agy` task can need more than 10 minutes. The scripts allow 25 minutes.
- opencode's OpenAI lane was broken on 2026-10-01 (ChatGPT-account models rejected). Use `codex`, not opencode.
- `agy` needs a one-time interactive sign-in (`agy`, Google Sign-In). If it is not signed in, say so and stop.
- Read-only `ask-gemini --dir DIR "<task>" <files>` works again (2026-11-30 test, 10 seconds). It failed with
  `read_file permission ... auto-denied` on 2026-10-09. If that error comes back, use `--write` and put "Do NOT edit or
  create any file; run no shell command" in the task, then check `git status`. A review is slow (5 to 15 minutes):
  run it in the background and wait for the exit.
- A `--write` run that dies on a network error can leave partial edits. Commit a WIP point first, then read the
  diff and run the tests; finish with a second run that lists the exact defects.
- A proof session for a dev copy of a mod: `CLAUDE_CODE_PLUGIN_DIRS` in `settings.json` env beats an inline env var,
  so the live mod loaded. Use `claude --settings '{"env":{"CLAUDE_CODE_PLUGIN_DIRS":"<dev folder>"}}'` in `tmux`.
  A model name given to `turn.step` must be a full id (`claude-sonnet-5-5`); the alias `sonnet` is refused.

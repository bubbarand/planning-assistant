# Homework Ranker
Homework Ranker tells you the best homework chunk to do now.
Run `python3 hw.py init`, then `python3 hw.py import FILE.json`.
Run `python3 hw.py now [--type listen|talk|terminal] [--minutes N] [--top N]`.
Run `python3 hw.py start ID` for the full context card.
Run `python3 hw.py done ID --spent N` to finish work and teach its class pace.
Run `python3 hw.py owner ID you|claude|together` to assign a chunk.
Run `python3 hw.py weights`, `weight ID 1|2|3 --why TEXT`, or `suggest-weights`.
Run `python3 hw.py capacity DATE MINUTES` or `capacity-import FILE.json`.
Use `skip ID`, `move ID DATE`, or `snooze ID` to change the current plan.
Run `python3 hw.py status` or `export-md` for plan summaries.
Run `python3 hw.py week` for the Sunday-to-Saturday bucket summary.
Run `python3 hw.py add` with its required flags to add one chunk.
Run `python3 hw.py inbox` or `inbox done ID --result TEXT` for captured requests.
Run `python3 hw.py serve [--port 8765]`; use `sync push|pull` with the Vercel app.
Example: `python3 hw.py now --type listen --minutes 30`.

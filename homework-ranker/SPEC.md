# Homework Ranker: spec v1 (2026-12-08)

Goal: one command, `hw`, that tells Isaac the best homework item to do right now. Plan data lives in a hidden
local database. No strict daily schedule. Tool: Python 3 standard library only (sqlite3, argparse, json, datetime).
No other dependency.

## Folder layout (do not add other folders)
- `SPEC.md` this file
- `hw.py` the whole program (one file; if over 600 lines, split into `hw_core.py` + `hw.py`)
- `prefs.json` weights and preferences (see below)
- `data/homework.db` the SQLite file (created by `hw init`)
- `data/import-sample.json` a sample import file (6 items, made-up classes)
- `tests/test_hw.py` unittest tests, run with `python3 -m unittest discover tests`
- `README.md` 15 lines: commands and one example

## Data model
Table `assignments`: id, class, title, url, context (what it is, the prompt, the requirements, in plain text),
due_at (ISO date or datetime, Mountain time), weight (1 normal, 2 important, 3 critical), big (0/1), role_ok (0/1; 0 = not
Isaac's role, never shown), source ('notion', 'canvas', 'manual').
Table `chunks`: id, assignment_id (FK), seq, of_n, label, summary (what this chunk is and why it matters to the whole
assignment), type ('listen' | 'talk' | 'terminal'), minutes, target_date (recommended work day, Isaac may set it or
the importer guesses it), status ('todo' | 'done' | 'dropped'), done_at.
Every chunk row shows its assignment through a join; a one-chunk assignment has seq 1 of 1.
Table `capacity`: day (ISO date), minutes (free work minutes that day). Default when missing: Mon-Fri 180,
Sat 0, Sun 60. `hw capacity DATE MINUTES` sets one day.

## Commands
- `hw init`: create the database.
- `hw import FILE.json`: upsert assignments + chunks (format: see `data/import-sample.json`; key = class + title + seq).
  Never delete rows that are not in the file.
- `hw` or `hw now [--type listen|talk|terminal] [--minutes N] [--top N]`: ranked list, default top 5. Each line:
  rank, id, class, chunk label, minutes, type, one reason in plain words ("due today", "tomorrow is heavy", "ahead of plan").
  `--minutes N` hides chunks longer than N. `--type` filters.
- `hw start ID`: context card: class, assignment title + url + context, "chunk 2 of 4: <summary>", how critical it is
  today (one of: "must do today", "should do today", "can wait", "ahead: optional"), and why.
- `hw done ID [ID...]`, `hw drop ID`, `hw move ID DATE` (change the recommended day), `hw add` (interactive-free: flags).
- `hw status`: one line "ahead 120 min" / "on plan" / "behind 45 min", plus the next 5 days: work minutes needed vs capacity.
- `hw export-md`: print a markdown "Homework Now" page: status line, top 7, and for each day this week the open chunks.
  This text is what gets mirrored to a Google Doc for the phone (the mirror is built later, not in this job).
All output is plain text, short, readable aloud (no tables, no color codes).

## Ranking (must be explainable)
1. Hidden: role_ok = 0, status != 'todo'.
2. finish_by(chunk) = due day minus 1 work day (minus 2 if the assignment is big); never later than Friday for a
   Sat/Sun/Mon due date. If a chunk has its own target_date, finish_by = min(target_date, that).
3. Tier: 4 = past due or finish_by < today (overdue); 3 = needed today (see step 4); 2 = target_date <= today or
   weight 3 within 3 days; 1 = everything else.
4. "Needed today" by backward fill: sort open chunks by finish_by descending. For each chunk, place its minutes on the
   latest day <= finish_by that still has spare capacity (capacity table). Chunks that land on today, or that find no
   room, are "needed today". This is what makes a busy tomorrow push work into today.
5. Within a tier, score = 100*weight + (days early bonus: 10 per day finish_by is in the future, max 50, because Isaac
   works better early) - (minutes/10), plus preference points from prefs.json.
6. `--type`, `--minutes` filter after ranking. Convenience points (+20) when type matches `--type`.
7. Ahead/behind: behind = sum of minutes of open chunks with target_date < today; ahead = sum of minutes of done
   chunks with target_date > today. Show whichever is larger; "on plan" if both are under 15.

## prefs.json (start with this; Isaac edits it)
```
{
 "weights": {"overdue": 1000, "due_today": 500, "important": 100, "early_bonus_per_day": 10},
 "class_boost": {},                 // e.g. {"MSB 430": 40} when Isaac says "study for exams today"
 "prefer_type_when": {"driving": "listen", "walking": "listen"},
 "reading_cap_min_per_class_per_day": 60,
 "reading_cap_min_total_per_day": 120,
 "saturday_required_work": false
}
```
The reading cap applies when placing in step 4: do not place more than 60 reading minutes for one class on one day
(a "reading" chunk is marked by `"kind": "reading"` in the import file; add that column `kind` to chunks).

## Tests (must pass)
1. Overdue chunk ranks above due-today.
2. Tomorrow has a 300-minute due load and capacity 180: a chunk due tomorrow is "needed today".
3. role_ok = 0 never shown.
4. `--type listen` filters; `--minutes 10` hides a 15-minute chunk.
5. `hw start` on a 2 of 3 chunk prints "chunk 2 of 3" and the summary.
6. Import twice makes no duplicates.
7. Saturday capacity 0 means nothing is placed on Saturday.
8. Ahead/behind numbers match a hand-made example.

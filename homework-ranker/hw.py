#!/usr/bin/env python3
"""Homework Ranker v1."""
import argparse
import http.cookiejar
import json
import os
import sqlite3
import urllib.request
import uuid
from datetime import date, datetime, timedelta
from pathlib import Path
ROOT = Path(__file__).resolve().parent
DB_PATH = Path(os.environ.get("HOMEWORK_DB", ROOT / "data" / "homework.db"))
PREFS_PATH = ROOT / "prefs.json"
WEIGHT_LOG_PATH = ROOT / "data" / "weight-log.jsonl"
WEB_PATH = ROOT / "web" / "index.html"
SCHEMA = """
CREATE TABLE IF NOT EXISTS assignments (
    id INTEGER PRIMARY KEY, class TEXT NOT NULL, title TEXT NOT NULL, url TEXT,
    context TEXT, due_at TEXT NOT NULL, weight INTEGER NOT NULL DEFAULT 1,
    big INTEGER NOT NULL DEFAULT 0, role_ok INTEGER NOT NULL DEFAULT 1,
    source TEXT NOT NULL DEFAULT 'manual', description TEXT, points REAL, suggested_weight INTEGER,
    weight_reason TEXT, weight_reason_user TEXT, bucket TEXT NOT NULL DEFAULT 'Classes',
    sub TEXT, UNIQUE(class, title)
);
CREATE TABLE IF NOT EXISTS chunks (
    id INTEGER PRIMARY KEY, assignment_id INTEGER NOT NULL REFERENCES assignments(id),
    seq INTEGER NOT NULL, of_n INTEGER NOT NULL, label TEXT NOT NULL, summary TEXT,
    type TEXT NOT NULL CHECK(type IN ('listen', 'talk', 'terminal')),
    kind TEXT NOT NULL DEFAULT 'task', minutes INTEGER NOT NULL, target_date TEXT,
    status TEXT NOT NULL DEFAULT 'todo' CHECK(status IN ('todo', 'done', 'dropped')),
    done_at TEXT, spent_min INTEGER, owner TEXT NOT NULL DEFAULT 'you' CHECK(owner IN ('you', 'claude', 'together')),
    snooze_until TEXT,
    UNIQUE(assignment_id, seq)
);
CREATE TABLE IF NOT EXISTS capacity (day TEXT PRIMARY KEY, minutes INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS pace (
    class TEXT PRIMARY KEY, factor REAL NOT NULL, samples INTEGER NOT NULL
);
CREATE TABLE IF NOT EXISTS inbox (
    id INTEGER PRIMARY KEY, created_at TEXT NOT NULL, kind TEXT NOT NULL CHECK(kind IN ('task', 'find', 'sweep')),
    text TEXT, bucket TEXT NOT NULL DEFAULT 'Classes', status TEXT NOT NULL DEFAULT 'pending'
    CHECK(status IN ('pending', 'done')), result TEXT
);
CREATE TABLE IF NOT EXISTS sync_events (event_id TEXT PRIMARY KEY, applied_at TEXT NOT NULL);
"""
class Connection(sqlite3.Connection):
    def __exit__(self, exc_type, exc_value, traceback):
        result = super().__exit__(exc_type, exc_value, traceback)
        self.close()
        return result
def today():
    override = os.environ.get("HOMEWORK_TODAY")
    return date.fromisoformat(override) if override else date.today()
def migrate(connection):
    have = {r[1] for r in connection.execute("PRAGMA table_info(assignments)")}
    if not have:
        return
    for col, ddl in (("description", "TEXT"), ("points", "REAL"), ("suggested_weight", "INTEGER"),
                     ("weight_reason", "TEXT"), ("weight_reason_user", "TEXT"),
                     ("bucket", "TEXT NOT NULL DEFAULT 'Classes'"), ("sub", "TEXT")):
        if col not in have:
            connection.execute(f"ALTER TABLE assignments ADD COLUMN {col} {ddl}")
    connection.execute("UPDATE assignments SET bucket='Classes' WHERE bucket IS NULL OR bucket='' ")
    connection.execute("UPDATE assignments SET sub=class WHERE sub IS NULL OR sub='' ")
    chunk_columns = {r[1] for r in connection.execute("PRAGMA table_info(chunks)")}
    for col, ddl in (("owner", "TEXT NOT NULL DEFAULT 'you'"), ("spent_min", "INTEGER"), ("snooze_until", "TEXT"),
                     ("difficulty", "INTEGER NOT NULL DEFAULT 2"), ("url", "TEXT")):
        if col not in chunk_columns:
            connection.execute(f"ALTER TABLE chunks ADD COLUMN {col} {ddl}")
    connection.execute("CREATE TABLE IF NOT EXISTS pace (class TEXT PRIMARY KEY, factor REAL NOT NULL, samples INTEGER NOT NULL)")
    connection.execute("""CREATE TABLE IF NOT EXISTS inbox (
        id INTEGER PRIMARY KEY, created_at TEXT NOT NULL, kind TEXT NOT NULL,
        text TEXT, bucket TEXT NOT NULL DEFAULT 'Classes', status TEXT NOT NULL DEFAULT 'pending', result TEXT)""")
    connection.execute("CREATE TABLE IF NOT EXISTS sync_events (event_id TEXT PRIMARY KEY, applied_at TEXT NOT NULL)")
    connection.commit()
def connect(require=True):
    if require and not DB_PATH.exists():
        raise SystemExit("Homework database is not initialized. Run: hw init")
    connection = sqlite3.connect(DB_PATH, factory=Connection)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    migrate(connection)
    return connection
def init_db():
    DB_PATH.parent.mkdir(parents=True, exist_ok=True)
    with connect(require=False) as db:
        db.executescript(SCHEMA)
    print(f"Initialized homework database at {DB_PATH}")
def load_prefs():
    with PREFS_PATH.open(encoding="utf-8") as stream:
        return json.load(stream)
def due_day(value):
    return date.fromisoformat(value[:10])
def previous_workday(day):
    day -= timedelta(days=1)
    while day.weekday() >= 5:
        day -= timedelta(days=1)
    return day
def finish_by(row):
    day = due_day(row["due_at"])
    for _ in range(2 if row["big"] else 1):
        day = previous_workday(day)
    if row["target_date"]:
        day = min(day, date.fromisoformat(row["target_date"]))
    return day
def default_capacity(day):
    if day.weekday() == 5:
        return 0
    if day.weekday() == 6:
        return 60
    return 180
def get_capacity(db, day):
    row = db.execute("SELECT minutes FROM capacity WHERE day = ?", (day.isoformat(),)).fetchone()
    return row[0] if row else default_capacity(day)
def is_exam(row):
    text = f"{row['title']} {row['label']} {row['kind']}".lower()
    return any(word in text for word in ("exam", "final", "midterm"))
def pace_factor(db, class_name):
    row = db.execute("SELECT factor, samples FROM pace WHERE class = ?", (class_name,)).fetchone()
    return row["factor"] if row and row["samples"] >= 3 else 1.0
def effective_minutes(db, row):
    factor = 1.0 if is_exam(row) else pace_factor(db, row["class"])
    return max(1, round(row["minutes"] * factor))
def open_chunks(db, current=None, include_claude=True):
    current = current or today()
    return db.execute(
        """SELECT c.*, a.class, a.title, a.url, a.context, a.due_at,
                  a.weight, a.big, a.role_ok, a.source, a.bucket, a.sub
             FROM chunks c JOIN assignments a ON a.id = c.assignment_id
            WHERE c.status = 'todo' AND a.role_ok = 1
              AND (c.snooze_until IS NULL OR c.snooze_until <= ?)
              AND (? OR c.owner != 'claude')""",
        (current.isoformat(), int(include_claude)),
    ).fetchall()
def needed_today(db, rows, current):
    """Return IDs backward-filled onto today or unable to fit by finish-by."""
    spare = {}
    reading_class = {}
    reading_total = {}
    needed = set()
    prefs = load_prefs()
    per_class_cap = prefs["reading_cap_min_per_class_per_day"]
    total_cap = prefs["reading_cap_min_total_per_day"]
    for row in sorted(rows, key=lambda item: (finish_by(item), item["id"]), reverse=True):
        minutes = effective_minutes(db, row)
        candidate = finish_by(row)
        placed = None
        while candidate >= current:
            available = spare.setdefault(candidate, get_capacity(db, candidate))
            reading_ok = True
            if row["kind"] == "reading":
                key = (candidate, row["class"])
                reading_ok = (
                    reading_class.get(key, 0) + minutes <= per_class_cap
                    and reading_total.get(candidate, 0) + minutes <= total_cap
                )
            if available >= minutes and reading_ok:
                placed = candidate
                spare[candidate] -= minutes
                if row["kind"] == "reading":
                    key = (candidate, row["class"])
                    reading_class[key] = reading_class.get(key, 0) + minutes
                    reading_total[candidate] = reading_total.get(candidate, 0) + minutes
                break
            candidate -= timedelta(days=1)
        if placed == current or placed is None:
            needed.add(row["id"])
    return needed
def tier_for(row, current, needed):
    finish = finish_by(row)
    if due_day(row["due_at"]) < current or finish < current:
        return 4
    # 2026-12-08 (Isaac, cases 1 and 8): "must" = real consequence tonight or tomorrow; later work is "should".
    if row["id"] in needed and finish <= current + timedelta(days=1):
        return 3
    if row["id"] in needed:
        return 2
    target = date.fromisoformat(row["target_date"]) if row["target_date"] else None
    if (target and target <= current) or (row["weight"] == 3 and due_day(row["due_at"]) <= current + timedelta(days=3)):
        return 2
    return 1
def streak_context(db):
    last = db.execute(
        "SELECT assignment_id, kind FROM chunks WHERE status='done' AND done_at IS NOT NULL ORDER BY done_at DESC, id DESC LIMIT 1"
    ).fetchone()
    if not last:
        return None
    still_open = db.execute(
        "SELECT 1 FROM chunks WHERE assignment_id=? AND status='todo' LIMIT 1", (last["assignment_id"],)
    ).fetchone()
    return ("assignment", last["assignment_id"]) if still_open else ("different_kind", last["kind"])
def score_for(row, current, type_filter=None, streak=None, minutes=None):
    prefs = load_prefs()
    weights = prefs["weights"]
    future_days = max(0, (finish_by(row) - current).days)
    # 2026-12-08: soonest finish day first; a far-away phase must not outrank a near one.
    score = 100 * row["weight"] + max(0, 50 - weights["early_bonus_per_day"] * future_days) - (minutes or row["minutes"]) / 10
    if due_day(row["due_at"]) < current:
        score += weights["overdue"]
    elif due_day(row["due_at"]) == current:
        score += weights["due_today"]
    if row["weight"] > 1:
        score += weights["important"]
    score += prefs["class_boost"].get(row["class"], 0)
    if type_filter and row["type"] == type_filter:
        score += 20
    score += 10 * (row["difficulty"] - 1)  # Isaac 2026-12-08: do the hardest first
    if streak and streak[0] == "assignment" and row["assignment_id"] == streak[1]:
        score += 30  # Isaac, case 10: next chunk of the same assignment
    elif streak and streak[0] == "different_kind" and row["kind"] != streak[1]:
        score += 20
    return score
def is_final_study(row):
    # Isaac 2026-12-08: finish homework before studying for finals; taking the exam itself is exempt.
    return "exam" in row["title"].lower() and "take " not in row["label"].lower()


def ranked(db, current, type_filter=None, max_minutes=None):
    rows = open_chunks(db, current, include_claude=False)
    needed = needed_today(db, rows, current)
    streak = streak_context(db)
    ranked_rows = []
    first_open = {}
    for row in rows:
        first_open[row["assignment_id"]] = min(first_open.get(row["assignment_id"], row["seq"]), row["seq"])
    for row in rows:
        minutes = effective_minutes(db, row)
        tier = tier_for(row, current, needed)
        final_study = is_final_study(row) and tier in (2, 3)
        if final_study:
            tier = 2
        # 2026-12-08: a later chunk waits for the earlier chunks of its assignment (unless overdue or needed today).
        if tier < 3 and row["seq"] > first_open[row["assignment_id"]]:
            tier = 0
        ranked_rows.append((tier, score_for(row, current, type_filter, streak, minutes) - (100 if final_study else 0), row))
    ranked_rows.sort(key=lambda item: (item[0], item[1], -item[2]["id"]), reverse=True)
    if type_filter:
        ranked_rows = [item for item in ranked_rows if item[2]["type"] == type_filter]
    if max_minutes is not None:
        ranked_rows = [item for item in ranked_rows if effective_minutes(db, item[2]) <= max_minutes]
    return ranked_rows, needed
def reason_for(row, tier, current):
    if due_day(row["due_at"]) < current:
        return "past due"
    if due_day(row["due_at"]) == current:
        return "due today"
    if tier == 4:
        return "past its finish day"
    if tier == 3:
        return "needed today to keep up"
    if tier == 0:
        return "waits for an earlier chunk of this assignment"
    target = date.fromisoformat(row["target_date"]) if row["target_date"] else None
    if target and target <= current:
        return "on today's plan"
    if row["weight"] == 3:
        return "critical assignment"
    return "ahead of plan"
def now_command(args):
    with connect() as db:
        current = today()
        rows, _ = ranked(db, current, args.type, args.minutes)
        if not rows:
            if args.type == "listen":
                print("Nothing to listen to.")
                nearest, _ = ranked(db, current, "listen")
                if nearest:
                    row = nearest[0][2]
                    print(f"Nearest listen item: ID {row['id']}, {row['class']} — {row['label']}.")
                print("On request, I can offer a read-aloud of a reading or a BYU speech.")
            else:
                print("No matching homework chunks.")
        for rank, (tier, _, row) in enumerate(rows[:args.top], 1):
            minutes = effective_minutes(db, row)
            print(f"{rank}. ID {row['id']}: {row['class']} — {row['label']}, {minutes} min, {row['type']}; {reason_for(row, tier, current)}.")
        claude = open_chunks(db, current)
        claude = [row for row in claude if row["owner"] == "claude"]
        if claude:
            labels = ", ".join(f"ID {row['id']} {row['class']} — {row['label']}" for row in claude)
            print(f"Claude can do: {labels}.")
def import_file(path):
    with open(path, encoding="utf-8") as stream:
        payload = json.load(stream)
    with connect() as db:
        for assignment in payload["assignments"]:
            fields = ("class", "title", "url", "context", "due_at", "weight", "big", "role_ok", "source")
            values = tuple(assignment.get(field) for field in fields)
            bucket = assignment.get("bucket", "Classes")
            sub = assignment.get("sub", assignment["class"] if bucket == "Classes" else None)
            extra = {k: assignment.get(k) for k in ("description", "points", "suggested_weight", "weight_reason") if k in assignment}
            db.execute(
                """INSERT INTO assignments(class, title, url, context, due_at, weight, big, role_ok, source)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                   ON CONFLICT(class, title) DO UPDATE SET url=excluded.url, context=excluded.context,
                   due_at=excluded.due_at, weight=excluded.weight, big=excluded.big,
                   role_ok=excluded.role_ok, source=excluded.source""",
                values,
            )
            assignment_id = db.execute(
                'SELECT id FROM assignments WHERE class = ? AND title = ?',
                (assignment["class"], assignment["title"]),
            ).fetchone()[0]
            db.execute("UPDATE assignments SET bucket=?, sub=? WHERE id=?", (bucket, sub, assignment_id))
            for k, v in extra.items():
                db.execute(f"UPDATE assignments SET {k} = ? WHERE id = ?", (v, assignment_id))
            for chunk in assignment["chunks"]:
                db.execute(
                    """INSERT INTO chunks(assignment_id, seq, of_n, label, summary, type, kind, minutes, target_date)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                       ON CONFLICT(assignment_id, seq) DO UPDATE SET of_n=excluded.of_n,
                       label=excluded.label, summary=excluded.summary, type=excluded.type,
                       kind=excluded.kind, minutes=excluded.minutes, target_date=excluded.target_date""",
                    (assignment_id, chunk["seq"], chunk["of_n"], chunk["label"],
                     chunk.get("summary", ""), chunk["type"], chunk.get("kind", "task"),
                     chunk["minutes"], chunk.get("target_date")),
                )
                if chunk.get("owner") in ("you", "claude", "together"):
                    db.execute("UPDATE chunks SET owner = ? WHERE assignment_id = ? AND seq = ?",
                               (chunk["owner"], assignment_id, chunk["seq"]))
    print(f"Imported {len(payload['assignments'])} assignments from {path}")
def criticality(row, tier):
    if tier >= 3:
        return "must do today"
    if tier == 2:
        return "should do today"
    if tier == 0:
        return "can wait"
    return "ahead: optional"
def start_command(chunk_id):
    current = today()
    with connect() as db:
        rows = open_chunks(db)
        row = next((item for item in rows if item["id"] == chunk_id), None)
        if row is None:
            raise SystemExit(f"Open homework chunk ID {chunk_id} was not found.")
        needed = needed_today(db, rows, current)
        tier = tier_for(row, current, needed)
        first = min(r["seq"] for r in rows if r["assignment_id"] == row["assignment_id"])
        if tier < 3 and row["seq"] > first:
            tier = 0
    print(row["class"])
    title_line = row["title"] + (f" — {row['url']}" if row["url"] else "")
    print(title_line)
    print(row["context"] or "No assignment context.")
    print(f"Chunk {row['seq']} of {row['of_n']}: {row['summary'] or row['label']}")
    print(f"{criticality(row, tier)} — {reason_for(row, tier, current)}.")
def refresh_pace(db, class_names):
    for class_name in class_names:
        rows = db.execute(
            """SELECT c.*, a.title FROM chunks c JOIN assignments a ON a.id=c.assignment_id
                WHERE a.class=? AND c.status='done' AND c.spent_min IS NOT NULL""", (class_name,)
        ).fetchall()
        rows = [row for row in rows if not is_exam(row)]
        if rows:
            estimated = sum(row["minutes"] for row in rows)
            factor = sum(row["spent_min"] for row in rows) / estimated if estimated else 1.0
            db.execute(
                "INSERT INTO pace(class, factor, samples) VALUES (?, ?, ?) ON CONFLICT(class) DO UPDATE SET factor=excluded.factor, samples=excluded.samples",
                (class_name, factor, len(rows)),
            )
def set_status(ids, status, spent=None):
    if spent is not None and (status != "done" or len(ids) != 1):
        raise SystemExit("--spent requires exactly one chunk ID with hw done.")
    with connect() as db:
        placeholders = ",".join("?" for _ in ids)
        done_at = datetime.now().isoformat(timespec="minutes") if status == "done" else None
        cursor = db.execute(
            f"UPDATE chunks SET status = ?, done_at = ?, spent_min = COALESCE(?, spent_min) WHERE id IN ({placeholders})",
            (status, done_at, spent, *ids),
        )
        if status == "done":
            classes = [row[0] for row in db.execute(
                f"SELECT DISTINCT a.class FROM chunks c JOIN assignments a ON a.id=c.assignment_id WHERE c.id IN ({placeholders})", ids
            )]
            refresh_pace(db, classes)
    print(f"Marked {cursor.rowcount} chunk(s) {status}.")
def move_command(chunk_id, target):
    date.fromisoformat(target)
    with connect() as db:
        cursor = db.execute("UPDATE chunks SET target_date = ? WHERE id = ?", (target, chunk_id))
    if not cursor.rowcount:
        raise SystemExit(f"Homework chunk ID {chunk_id} was not found.")
    print(f"Moved chunk {chunk_id} to {target}.")
def owner_command(chunk_id, owner):
    with connect() as db:
        cursor = db.execute("UPDATE chunks SET owner = ? WHERE id = ?", (owner, chunk_id))
    if not cursor.rowcount:
        raise SystemExit(f"Homework chunk ID {chunk_id} was not found.")
    print(f"Chunk {chunk_id} owner is now {owner}.")
def snooze_command(chunk_id):
    until = (today() + timedelta(days=1)).isoformat()
    with connect() as db:
        cursor = db.execute("UPDATE chunks SET snooze_until = ? WHERE id = ?", (until, chunk_id))
    if not cursor.rowcount:
        raise SystemExit(f"Homework chunk ID {chunk_id} was not found.")
    print(f"Chunk {chunk_id} is hidden until {until}.")
def weight_command(assignment_id, weight, why=None):
    with connect() as db:
        assignment = db.execute("SELECT class, points FROM assignments WHERE id = ?", (assignment_id,)).fetchone()
        cursor = db.execute(
            "UPDATE assignments SET weight = ?, weight_reason_user = COALESCE(?, weight_reason_user) WHERE id = ?",
            (weight, why, assignment_id),
        )
    if not cursor.rowcount:
        raise SystemExit(f"Assignment ID {assignment_id} was not found.")
    if why:
        WEIGHT_LOG_PATH.parent.mkdir(parents=True, exist_ok=True)
        entry = {"date": today().isoformat(), "class": assignment["class"], "points": assignment["points"],
                 "weight": weight, "reason": why}
        with WEIGHT_LOG_PATH.open("a", encoding="utf-8") as stream:
            stream.write(json.dumps(entry, separators=(",", ":")) + "\n")
    print(f"Assignment {assignment_id} weight is now {weight}.")
def weights_command():
    with connect() as db:
        rows = db.execute(
            "SELECT id, class, title, points, suggested_weight, weight_reason, weight FROM assignments ORDER BY class, due_at"
        ).fetchall()
    if not rows:
        print("No assignments.")
    for row in rows:
        print(f"ID {row['id']}: {row['class']} — {row['title']}; points {row['points'] if row['points'] is not None else 'unknown'}; "
              f"suggested {row['suggested_weight'] if row['suggested_weight'] is not None else 'none'}; "
              f"reason {row['weight_reason'] or 'none'}; current {row['weight']}.")
def point_band(points):
    if points is None:
        return None
    return "small" if points <= 10 else "medium" if points <= 50 else "large"
def suggest_weights_command():
    samples = {"small": [], "medium": [], "large": []}
    if WEIGHT_LOG_PATH.exists():
        with WEIGHT_LOG_PATH.open(encoding="utf-8") as stream:
            for line in stream:
                item = json.loads(line)
                band = point_band(item.get("points"))
                if band:
                    samples[band].append(item["weight"])
    rules = {band: min(3, max(1, int(sum(values) / len(values) + 0.5)))
             for band, values in samples.items() if values}
    with connect() as db:
        rows = db.execute("SELECT id, class, title, points FROM assignments WHERE points IS NOT NULL ORDER BY class, due_at").fetchall()
    suggestions = [(row, rules.get(point_band(row["points"]))) for row in rows]
    suggestions = [(row, weight) for row, weight in suggestions if weight is not None]
    if not suggestions:
        print("Not enough weight history to suggest weights.")
        return
    for row, weight in suggestions:
        print(f"ID {row['id']}: {row['class']} — {row['title']}; suggest weight {weight} from the {point_band(row['points'])} points band.")
def capacity_command(day, minutes):
    date.fromisoformat(day)
    with connect() as db:
        db.execute(
            "INSERT INTO capacity(day, minutes) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET minutes=excluded.minutes",
            (day, minutes),
        )
    print(f"Capacity on {day} is now {minutes} minutes.")
def capacity_import(path):
    with open(path, encoding="utf-8") as stream:
        payload = json.load(stream)
    with connect() as db:
        for day, minutes in payload.items():
            date.fromisoformat(day)
            db.execute("INSERT INTO capacity(day, minutes) VALUES (?, ?) ON CONFLICT(day) DO UPDATE SET minutes=excluded.minutes",
                       (day, int(minutes)))
    print(f"Imported capacity for {len(payload)} day(s).")
def plan_status(db, current):
    behind = db.execute(
        """SELECT COALESCE(SUM(c.minutes), 0) FROM chunks c JOIN assignments a ON a.id=c.assignment_id
           WHERE c.status='todo' AND a.role_ok=1 AND c.target_date < ?""",
        (current.isoformat(),),
    ).fetchone()[0]
    ahead = db.execute(
        """SELECT COALESCE(SUM(c.minutes), 0) FROM chunks c JOIN assignments a ON a.id=c.assignment_id
           WHERE c.status='done' AND a.role_ok=1 AND c.target_date > ?""",
        (current.isoformat(),),
    ).fetchone()[0]
    if max(ahead, behind) < 15:
        return "on plan"
    return f"{'ahead' if ahead > behind else 'behind'} {max(ahead, behind)} min"
def status_command():
    current = today()
    with connect() as db:
        print(plan_status(db, current))
        rows = open_chunks(db)
        for offset in range(5):
            day = current + timedelta(days=offset)
            needed = sum(row["minutes"] for row in rows if finish_by(row) == day)
            print(f"{day.isoformat()}: {needed} min needed, {get_capacity(db, day)} min capacity")

def week_summary(current=None):
    current = current or today()
    start = current - timedelta(days=(current.weekday() + 1) % 7)
    end = start + timedelta(days=6)
    with connect() as db:
        rows = db.execute(
            """SELECT c.*, a.class, a.title, a.url, a.due_at, a.bucket, a.sub
                 FROM chunks c JOIN assignments a ON a.id=c.assignment_id
                WHERE c.status != 'dropped'
                  AND ((c.target_date BETWEEN ? AND ?)
                       OR c.target_date IS NULL
                       OR (c.status='todo' AND (c.target_date < ? OR substr(a.due_at, 1, 10) < ?)))
                ORDER BY a.id, c.seq""",
            (start.isoformat(), end.isoformat(), current.isoformat(), current.isoformat()),
        ).fetchall()

    assignments = {}
    for row in rows:
        item = assignments.setdefault(row["assignment_id"], {
            "id": row["assignment_id"], "class": row["class"], "title": row["title"],
            "url": row["url"], "bucket": row["bucket"], "sub": row["sub"],
            "total_min": 0, "done_min": 0, "left_min": 0, "chunks": [],
        })
        minutes = row["minutes"]
        item["total_min"] += minutes
        if row["status"] == "done":
            item["done_min"] += minutes
        elif row["status"] == "todo":
            item["left_min"] += minutes
        item["chunks"].append({
            "id": row["id"], "seq": row["seq"], "of_n": row["of_n"],
            "label": row["label"], "minutes": minutes, "status": row["status"],
            "target_date": row["target_date"], "snooze_until": row["snooze_until"],
        })

    bucket_order = {name: index for index, name in enumerate(("Classes", "Work", "MISC", "Calling", "YNG"))}
    buckets = {}
    for assignment in assignments.values():
        bucket = buckets.setdefault(assignment["bucket"], {
            "name": assignment["bucket"], "total_min": 0, "done_min": 0,
            "left_min": 0, "assignments": [],
        })
        bucket["assignments"].append(assignment)
        for key in ("total_min", "done_min", "left_min"):
            bucket[key] += assignment[key]
    for bucket in buckets.values():
        bucket["assignments"].sort(key=lambda item: (item["class"].lower(), item["title"].lower()))
        if bucket["name"] == "Classes":
            classes = {}
            for assignment in bucket["assignments"]:
                group = classes.setdefault(assignment["class"], {
                    "name": assignment["class"], "total_min": 0, "done_min": 0,
                    "left_min": 0, "assignments": [],
                })
                group["assignments"].append(assignment)
                for key in ("total_min", "done_min", "left_min"):
                    group[key] += assignment[key]
            bucket["classes"] = sorted(classes.values(), key=lambda item: item["name"].lower())
    ordered = sorted(buckets.values(), key=lambda item: (bucket_order.get(item["name"], len(bucket_order)), item["name"].lower()))
    return {"start": start.isoformat(), "end": end.isoformat(), "today": current.isoformat(), "buckets": ordered}

def week_command():
    print(json.dumps(week_summary(today()), indent=2))
def add_command(args):
    with connect() as db:
        cursor = db.execute(
            """INSERT INTO assignments(class, title, url, context, due_at, weight, big, role_ok, source, bucket, sub)
               VALUES (?, ?, ?, ?, ?, ?, ?, 1, 'manual', 'Classes', ?)""",
            (args.class_name, args.title, args.url, args.context, args.due, args.weight, int(args.big), args.class_name),
        )
        db.execute(
            """INSERT INTO chunks(assignment_id, seq, of_n, label, summary, type, kind, minutes, target_date)
               VALUES (?, 1, 1, ?, ?, ?, ?, ?, ?)""",
            (cursor.lastrowid, args.label, args.summary, args.type, args.kind, args.minutes, args.target_date),
        )
    print(f"Added {args.class_name}: {args.title}.")

def add_inbox(kind, text="", bucket="Classes", minutes=30, db=None):
    """Add an inbox request; task requests also become immediately rankable work."""
    owns_connection = db is None
    db = db or connect()
    created = datetime.now().isoformat(timespec="seconds")
    try:
        cursor = db.execute(
            "INSERT INTO inbox(created_at, kind, text, bucket, status) VALUES (?, ?, ?, ?, 'pending')",
            (created, kind, text, bucket),
        )
        chunk_id = None
        if kind == "task":
            class_name = "Classes" if bucket == "Classes" else bucket
            title = text.strip() or "New task"
            existing = db.execute("SELECT 1 FROM assignments WHERE class=? AND title=?", (class_name, title)).fetchone()
            if existing:
                title = f"{title} ({created})"
            assignment = db.execute(
                """INSERT INTO assignments(class, title, url, context, due_at, weight, big, role_ok,
                   source, bucket, sub) VALUES (?, ?, '', ?, ?, 1, 0, 1, 'manual', ?, ?)""",
                (class_name, title, text, (today() + timedelta(days=7)).isoformat(), bucket,
                 class_name if bucket == "Classes" else None),
            )
            chunk = db.execute(
                """INSERT INTO chunks(assignment_id, seq, of_n, label, summary, type, kind, minutes, target_date)
                   VALUES (?, 1, 1, ?, ?, 'terminal', 'task', ?, ?)""",
                (assignment.lastrowid, title, text, int(minutes), today().isoformat()),
            )
            chunk_id = chunk.lastrowid
        if owns_connection:
            db.commit()
        return cursor.lastrowid, chunk_id
    finally:
        if owns_connection:
            db.close()

def inbox_command(args):
    with connect() as db:
        if args.inbox_action == "done":
            cursor = db.execute("UPDATE inbox SET status='done', result=? WHERE id=?", (args.result, args.id))
            if not cursor.rowcount:
                raise SystemExit(f"Inbox ID {args.id} was not found.")
            print(f"Marked inbox item {args.id} done.")
            return
        rows = db.execute(
            "SELECT id, created_at, kind, text, bucket FROM inbox WHERE status='pending' ORDER BY id"
        ).fetchall()
    if not rows:
        print("Inbox is empty.")
    for row in rows:
        print(f"ID {row['id']}: {row['kind']} · {row['bucket']} · {row['text'] or '(no text)'} · {row['created_at']}")

def env_settings():
    values = {}
    path = Path.home() / ".homework-ranker.env"
    if path.exists():
        for line in path.read_text(encoding="utf-8").splitlines():
            if line and not line.lstrip().startswith("#") and "=" in line:
                key, value = line.split("=", 1)
                values[key.strip()] = value.strip().strip("'\"")
    for key in ("SYNC_TOKEN", "APP_URL"):
        if os.environ.get(key):
            values[key] = os.environ[key]
    missing = [key for key in ("SYNC_TOKEN", "APP_URL") if not values.get(key)]
    if missing:
        raise SystemExit("Missing sync setting(s): " + ", ".join(missing))
    return values

def snapshot(db):
    assignments = [dict(row) for row in db.execute("SELECT * FROM assignments ORDER BY id")]
    chunks = [dict(row) for row in db.execute("SELECT * FROM chunks ORDER BY id")]
    order, _ = ranked(db, today())
    place = {item[2]["id"]: (n, reason_for(item[2], item[0], today())) for n, item in enumerate(order, 1)}
    for chunk in chunks:
        chunk["rank"], chunk["reason"] = place.get(chunk["id"], (9999, ""))
    capacity = [dict(row) for row in db.execute("SELECT * FROM capacity ORDER BY day")]
    inbox = [dict(row) for row in db.execute("SELECT * FROM inbox ORDER BY id")]
    return {"assignments": assignments, "chunks": chunks, "capacity": capacity, "inbox": inbox}

def sync_request(method, settings, payload=None):
    url = settings["APP_URL"].rstrip("/") + "/api/sync"
    data = json.dumps(payload).encode() if payload is not None else None
    request = urllib.request.Request(url, data=data, method=method, headers={
        "Authorization": "Bearer " + settings["SYNC_TOKEN"],
        "Content-Type": "application/json",
    })
    try:
        with urllib.request.urlopen(request, timeout=30) as response:
            return json.load(response)
    except Exception as error:
        raise SystemExit(f"Sync failed: {error}") from None

def apply_event(db, event):
    kind = event.get("kind")
    data = event.get("data", {})
    if kind == "done":
        db.execute("UPDATE chunks SET status='done', done_at=? WHERE id=?", (event.get("created_at"), data["id"]))
    elif kind == "skip":
        db.execute("UPDATE chunks SET status='dropped' WHERE id=?", (data["id"],))
    elif kind == "snooze":
        db.execute("UPDATE chunks SET snooze_until=? WHERE id=?", (data["until"], data["id"]))
    elif kind == "owner":
        db.execute("UPDATE chunks SET owner=? WHERE id=?", (data["owner"], data["id"]))
    elif kind == "weight":
        db.execute("UPDATE assignments SET weight=? WHERE id=?", (data["weight"], data["id"]))
    elif kind == "add_task":
        add_inbox(data.get("request_kind", "task"), data.get("text", ""),
                  data.get("bucket", "Classes"), data.get("minutes", 30), db)
    elif kind == "inbox_done":
        db.execute("UPDATE inbox SET status='done', result=? WHERE id=?", (data.get("result"), data["id"]))
    elif kind not in ("start", "inbox"):
        raise ValueError(f"Unknown sync event kind: {kind}")

def sync_command(direction):
    settings = env_settings()
    if direction == "push":
        with connect() as db:
            payload = {"snapshot": snapshot(db)}
        result = sync_request("POST", settings, payload)
        print(f"Pushed {result.get('assignments', 0)} assignments and {result.get('chunks', 0)} chunks.")
        return
    result = sync_request("GET", settings)
    events = result.get("events", [])
    applied = 0
    with connect() as db:
        for event in events:
            event_id = event.get("id")
            if not event_id or db.execute("SELECT 1 FROM sync_events WHERE event_id=?", (event_id,)).fetchone():
                continue
            apply_event(db, event)
            db.execute("INSERT INTO sync_events(event_id, applied_at) VALUES (?, ?)",
                       (event_id, datetime.now().isoformat(timespec="seconds")))
            applied += 1
    print(f"Applied {applied} new event(s).")

def export_md():
    current = today()
    with connect() as db:
        print("# Homework Now\n")
        print(f"**{plan_status(db, current)}**\n")
        print("## Top 7\n")
        rows, _ = ranked(db, current)
        for tier, _, row in rows[:7]:
            print(f"- {row['class']}: {row['label']} ({row['minutes']} min) — {reason_for(row, tier, current)}")
        print("\n## This week")
        start = current - timedelta(days=current.weekday())
        open_rows = open_chunks(db)
        for offset in range(7):
            day = start + timedelta(days=offset)
            print(f"\n### {day.strftime('%A, %Y-%m-%d')}")
            day_rows = [row for row in open_rows if row["target_date"] == day.isoformat()]
            if day_rows:
                for row in day_rows:
                    print(f"- {row['class']}: {row['label']} ({row['minutes']} min)")
            else:
                print("- No planned chunks")
def serve_command(port):
    from web.server import serve
    serve(__import__(__name__), port)
def parser():
    root = argparse.ArgumentParser(prog="hw", description="Rank the best homework to do now.")
    sub = root.add_subparsers(dest="command")
    sub.add_parser("init")
    importer = sub.add_parser("import")
    importer.add_argument("file")
    now = sub.add_parser("now")
    now.add_argument("--type", choices=("listen", "talk", "terminal"))
    now.add_argument("--minutes", type=int)
    now.add_argument("--top", type=int, default=5)
    start = sub.add_parser("start")
    start.add_argument("id", type=int)
    done = sub.add_parser("done")
    done.add_argument("ids", nargs="+", type=int)
    done.add_argument("--spent", type=int)
    drop = sub.add_parser("drop", aliases=["skip"], help="decided not to do this")
    drop.add_argument("id", type=int)
    move = sub.add_parser("move")
    move.add_argument("id", type=int)
    move.add_argument("date")
    weight = sub.add_parser("weight", help="set an assignment weight 1-3 (weekly scoring)")
    weight.add_argument("id", type=int)
    weight.add_argument("weight", type=int, choices=(1, 2, 3))
    weight.add_argument("--why")
    sub.add_parser("weights")
    sub.add_parser("suggest-weights")
    owner = sub.add_parser("owner")
    owner.add_argument("id", type=int)
    owner.add_argument("owner", choices=("you", "claude", "together"))
    capacity = sub.add_parser("capacity")
    capacity.add_argument("date")
    capacity.add_argument("minutes", type=int)
    capacity_importer = sub.add_parser("capacity-import")
    capacity_importer.add_argument("file")
    add = sub.add_parser("add")
    add.add_argument("--class", dest="class_name", required=True)
    add.add_argument("--title", required=True)
    add.add_argument("--due", required=True)
    add.add_argument("--label", required=True)
    add.add_argument("--minutes", required=True, type=int)
    add.add_argument("--type", choices=("listen", "talk", "terminal"), required=True)
    add.add_argument("--url", default="")
    add.add_argument("--context", default="")
    add.add_argument("--summary", default="")
    add.add_argument("--kind", default="task")
    add.add_argument("--target-date")
    add.add_argument("--weight", type=int, choices=(1, 2, 3), default=1)
    add.add_argument("--big", action="store_true")
    inbox = sub.add_parser("inbox")
    inbox_sub = inbox.add_subparsers(dest="inbox_action")
    inbox_done = inbox_sub.add_parser("done")
    inbox_done.add_argument("id", type=int)
    inbox_done.add_argument("--result", default="")
    sync = sub.add_parser("sync")
    sync.add_argument("direction", choices=("push", "pull"))
    sub.add_parser("status")
    sub.add_parser("week")
    sub.add_parser("export-md")
    snooze = sub.add_parser("snooze", help="hide a chunk until tomorrow")
    snooze.add_argument("id", type=int)
    serve = sub.add_parser("serve")
    serve.add_argument("--port", type=int, default=8765)
    return root
def main(argv=None):
    args = parser().parse_args(argv)
    if args.command is None:
        args = parser().parse_args(["now"])
    command = args.command
    if command == "init": init_db()
    elif command == "import": import_file(args.file)
    elif command == "now": now_command(args)
    elif command == "start": start_command(args.id)
    elif command == "done": set_status(args.ids, "done", args.spent)
    elif command in ("drop", "skip"): set_status([args.id], "dropped")
    elif command == "move": move_command(args.id, args.date)
    elif command == "weight": weight_command(args.id, args.weight, args.why)
    elif command == "weights": weights_command()
    elif command == "suggest-weights": suggest_weights_command()
    elif command == "owner": owner_command(args.id, args.owner)
    elif command == "capacity": capacity_command(args.date, args.minutes)
    elif command == "capacity-import": capacity_import(args.file)
    elif command == "add": add_command(args)
    elif command == "inbox": inbox_command(args)
    elif command == "sync": sync_command(args.direction)
    elif command == "status": status_command()
    elif command == "week": week_command()
    elif command == "export-md": export_md()
    elif command == "snooze": snooze_command(args.id)
    elif command == "serve": serve_command(args.port)
if __name__ == "__main__":
    main()

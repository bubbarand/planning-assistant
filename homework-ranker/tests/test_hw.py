import contextlib
import io
import json
import os
import sqlite3
import tempfile
import unittest
from unittest import mock
from datetime import date
from pathlib import Path

import hw
from web import server


class HomeworkRankerTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.old_db = hw.DB_PATH
        self.old_log = hw.WEIGHT_LOG_PATH
        self.old_today = os.environ.get("HOMEWORK_TODAY")
        hw.DB_PATH = Path(self.temp.name) / "homework.db"
        hw.WEIGHT_LOG_PATH = Path(self.temp.name) / "weight-log.jsonl"
        os.environ["HOMEWORK_TODAY"] = "2026-12-08"
        with contextlib.redirect_stdout(io.StringIO()):
            hw.init_db()

    def tearDown(self):
        hw.DB_PATH = self.old_db
        hw.WEIGHT_LOG_PATH = self.old_log
        if self.old_today is None:
            os.environ.pop("HOMEWORK_TODAY", None)
        else:
            os.environ["HOMEWORK_TODAY"] = self.old_today
        self.temp.cleanup()

    def add(self, class_name, title, due, chunks, role_ok=1, weight=1, big=0, **extra):
        payload = {"assignments": [{
            "class": class_name, "title": title, "url": "https://example.com",
            "context": "Test context.", "due_at": due, "weight": weight,
            "big": big, "role_ok": role_ok, "source": "manual", "chunks": chunks,
            **extra,
        }]}
        path = Path(self.temp.name) / f"{title}.json"
        path.write_text(json.dumps(payload), encoding="utf-8")
        with contextlib.redirect_stdout(io.StringIO()):
            hw.import_file(path)

    @staticmethod
    def chunk(seq=1, of_n=1, minutes=30, target=None, type_name="terminal", summary="Summary"):
        return {"seq": seq, "of_n": of_n, "label": f"Chunk {seq}", "summary": summary,
                "type": type_name, "kind": "task", "minutes": minutes, "target_date": target}

    def test_overdue_ranks_above_due_today(self):
        current = date(2026, 12, 8)
        self.add("A", "Due today", "2026-12-08", [self.chunk(target="2026-12-08")])
        self.add("B", "Overdue", "2026-12-07", [self.chunk(target="2026-12-07")])
        with hw.connect() as db:
            rows, _ = hw.ranked(db, current)
        self.assertEqual("Overdue", rows[0][2]["title"])

    def test_heavy_tomorrow_pushes_work_to_today(self):
        current = date(2026, 12, 8)
        self.add("A", "Heavy", "2026-12-10", [self.chunk(1, 2, 150), self.chunk(2, 2, 150)])
        with hw.connect() as db:
            rows = hw.open_chunks(db)
            needed = hw.needed_today(db, rows, current)
        self.assertEqual(1, len(needed))

    def test_wrong_role_is_hidden(self):
        self.add("A", "Other role", "2026-12-09", [self.chunk()], role_ok=0)
        with hw.connect() as db:
            self.assertEqual([], hw.open_chunks(db))

    def test_type_and_minutes_filters(self):
        current = date(2026, 12, 8)
        self.add("A", "Filters", "2026-12-10", [
            self.chunk(1, 3, 10, type_name="listen"),
            self.chunk(2, 3, 15, type_name="listen"),
            self.chunk(3, 3, 5, type_name="talk"),
        ])
        with hw.connect() as db:
            rows, _ = hw.ranked(db, current, "listen", 10)
        self.assertEqual([("listen", 10)], [(item[2]["type"], item[2]["minutes"]) for item in rows])

    def test_start_prints_sequence_and_summary(self):
        self.add("A", "Sequence", "2026-12-10", [self.chunk(2, 3, summary="The middle step.")])
        with hw.connect() as db:
            chunk_id = db.execute("SELECT id FROM chunks").fetchone()[0]
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            hw.start_command(chunk_id)
        self.assertIn("Chunk 2 of 3: The middle step.", output.getvalue())

    def test_import_twice_has_no_duplicates(self):
        chunk = self.chunk()
        self.add("A", "Unique", "2026-12-10", [chunk])
        self.add("A", "Unique", "2026-12-10", [chunk])
        with hw.connect() as db:
            self.assertEqual(1, db.execute("SELECT COUNT(*) FROM chunks").fetchone()[0])

    def test_saturday_has_zero_capacity(self):
        with hw.connect() as db:
            self.assertEqual(0, hw.get_capacity(db, date(2026, 12, 12)))

    def test_ahead_and_behind_numbers(self):
        current = date(2026, 12, 8)
        self.add("A", "Behind", "2026-12-10", [self.chunk(minutes=45, target="2026-12-07")])
        self.add("B", "Ahead", "2026-12-12", [self.chunk(minutes=30, target="2026-12-10")])
        with hw.connect() as db:
            ahead_id = db.execute("SELECT c.id FROM chunks c JOIN assignments a ON a.id=c.assignment_id WHERE a.title='Ahead'").fetchone()[0]
            db.execute("UPDATE chunks SET status='done' WHERE id=?", (ahead_id,))
            self.assertEqual("behind 45 min", hw.plan_status(db, current))

    def test_pace_factor_after_three_samples_and_not_for_exam(self):
        self.add("A", "Regular", "2026-12-20", [self.chunk(i, 4) for i in range(1, 5)])
        self.add("A", "Final exam", "2026-12-20", [self.chunk()])
        with hw.connect() as db:
            ids = [row[0] for row in db.execute("SELECT id FROM chunks ORDER BY id")]
        for chunk_id in ids[:2]:
            with contextlib.redirect_stdout(io.StringIO()):
                hw.set_status([chunk_id], "done", 60)
        with hw.connect() as db:
            regular = db.execute("SELECT c.*, a.class, a.title FROM chunks c JOIN assignments a ON a.id=c.assignment_id WHERE a.title='Regular' AND c.status='todo' LIMIT 1").fetchone()
            self.assertEqual(30, hw.effective_minutes(db, regular))
        with contextlib.redirect_stdout(io.StringIO()):
            hw.set_status([ids[2]], "done", 60)
        with hw.connect() as db:
            regular = db.execute("SELECT c.*, a.class, a.title FROM chunks c JOIN assignments a ON a.id=c.assignment_id WHERE a.title='Regular' AND c.status='todo'").fetchone()
            exam = db.execute("SELECT c.*, a.class, a.title FROM chunks c JOIN assignments a ON a.id=c.assignment_id WHERE a.title='Final exam'").fetchone()
            self.assertEqual(60, hw.effective_minutes(db, regular))
            self.assertEqual(30, hw.effective_minutes(db, exam))

    def test_owner_hides_claude_and_lists_it_separately(self):
        self.add("A", "Owners", "2026-12-20", [self.chunk(1, 2), self.chunk(2, 2)])
        with hw.connect() as db:
            ids = [row[0] for row in db.execute("SELECT id FROM chunks ORDER BY id")]
        with contextlib.redirect_stdout(io.StringIO()):
            hw.owner_command(ids[0], "claude")
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            hw.now_command(hw.parser().parse_args(["now"]))
        self.assertIn("Claude can do:", output.getvalue())
        self.assertNotIn(f"1. ID {ids[0]}:", output.getvalue())

    def test_listen_no_match_offers_nearest_and_audio(self):
        self.add("A", "Listen", "2026-12-20", [self.chunk(minutes=15, type_name="listen")])
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            hw.now_command(hw.parser().parse_args(["now", "--type", "listen", "--minutes", "10"]))
        self.assertIn("Nothing to listen to.", output.getvalue())
        self.assertIn("Nearest listen item:", output.getvalue())
        self.assertIn("read-aloud", output.getvalue())

    def test_weight_reason_log_list_and_suggestions(self):
        self.add("A", "Points", "2026-12-20", [self.chunk()])
        with hw.connect() as db:
            assignment_id = db.execute("SELECT id FROM assignments").fetchone()[0]
            db.execute("UPDATE assignments SET points=25, suggested_weight=2, weight_reason='Medium score' WHERE id=?", (assignment_id,))
        with contextlib.redirect_stdout(io.StringIO()):
            hw.weight_command(assignment_id, 3, "Major rubric")
        entry = json.loads(hw.WEIGHT_LOG_PATH.read_text().strip())
        self.assertEqual("Major rubric", entry["reason"])
        with hw.connect() as db:
            self.assertEqual("Major rubric", db.execute("SELECT weight_reason_user FROM assignments").fetchone()[0])
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            hw.weights_command()
            hw.suggest_weights_command()
        self.assertIn("suggested 2", output.getvalue())
        self.assertIn("suggest weight 3", output.getvalue())

    def test_finished_assignment_boosts_different_kind(self):
        self.add("A", "Finished", "2026-12-20", [self.chunk()])
        self.add("B", "Same kind", "2026-12-20", [self.chunk()])
        self.add("C", "Different kind", "2026-12-20", [self.chunk()])
        with hw.connect() as db:
            finished = db.execute("SELECT c.id FROM chunks c JOIN assignments a ON a.id=c.assignment_id WHERE a.title='Finished'").fetchone()[0]
            db.execute("UPDATE chunks SET kind='reading', status='done', done_at='2026-12-08T10:00' WHERE id=?", (finished,))
            db.execute("UPDATE chunks SET kind='reading' WHERE assignment_id=(SELECT id FROM assignments WHERE title='Same kind')")
            rows, _ = hw.ranked(db, date(2026, 12, 8))
        self.assertEqual("Different kind", rows[0][2]["title"])

    def test_capacity_import_upserts(self):
        path = Path(self.temp.name) / "capacity.json"
        path.write_text('{"2026-12-09":240,"2026-12-12":45}', encoding="utf-8")
        with contextlib.redirect_stdout(io.StringIO()):
            hw.capacity_import(path)
        with hw.connect() as db:
            self.assertEqual(240, hw.get_capacity(db, date(2026, 12, 9)))
            self.assertEqual(45, hw.get_capacity(db, date(2026, 12, 12)))

    def test_web_api_and_snooze(self):
        self.add("A", "Web", "2026-12-20", [self.chunk()])
        first = server.api_now(hw)["items"][0]
        with contextlib.redirect_stdout(io.StringIO()):
            hw.snooze_command(first["id"])
        self.assertEqual([], server.api_now(hw)["items"])
        self.assertIn("Not right now", hw.WEB_PATH.read_text())

    def test_week_summary_uses_sunday_week_and_stored_minutes(self):
        self.add("IS 111", "This week", "2026-12-20", [
            self.chunk(1, 4, 30, "2026-12-06"),
            self.chunk(2, 4, 40, "2026-12-12"),
            self.chunk(3, 4, 50, None),
            self.chunk(4, 4, 60, "2026-12-13"),
        ])
        self.add("Employer B", "Overdue work", "2026-12-20", [self.chunk(1, 1, 25, "2026-12-05")], bucket="Work", sub="Employer B")
        with hw.connect() as db:
            rows = db.execute("SELECT id, seq FROM chunks ORDER BY id").fetchall()
            db.execute("UPDATE chunks SET status='done' WHERE id=?", (rows[0]["id"],))
            db.execute("UPDATE chunks SET snooze_until='2026-12-10' WHERE id=?", (rows[1]["id"],))
        result = hw.week_summary(date(2026, 12, 8))
        self.assertEqual(("2026-12-06", "2026-12-12"), (result["start"], result["end"]))
        self.assertEqual(["Classes", "Work"], [bucket["name"] for bucket in result["buckets"]])
        classes = result["buckets"][0]
        self.assertEqual((120, 30, 90), (classes["total_min"], classes["done_min"], classes["left_min"]))
        self.assertEqual(("IS 111", 120), (classes["classes"][0]["name"], classes["classes"][0]["total_min"]))
        self.assertEqual(25, result["buckets"][1]["left_min"])

    def test_week_summary_skips_dropped_and_outside_future_chunks(self):
        self.add("A", "Mixed", "2026-12-20", [
            self.chunk(1, 3, 10, "2026-12-07"),
            self.chunk(2, 3, 20, "2026-12-07"),
            self.chunk(3, 3, 30, "2026-12-14"),
        ])
        with hw.connect() as db:
            db.execute("UPDATE chunks SET status='dropped' WHERE seq=2")
        assignment = hw.week_summary(date(2026, 12, 8))["buckets"][0]["assignments"][0]
        self.assertEqual([1], [chunk["seq"] for chunk in assignment["chunks"]])
        self.assertEqual((10, 0, 10), (assignment["total_min"], assignment["done_min"], assignment["left_min"]))

    def test_week_cli_prints_json(self):
        self.add("A", "Week CLI", "2026-12-20", [self.chunk(target="2026-12-08")])
        output = io.StringIO()
        with contextlib.redirect_stdout(output):
            hw.main(["week"])
        self.assertEqual("2026-12-06", json.loads(output.getvalue())["start"])

    def test_bucket_import_accepts_defaults_and_explicit_values(self):
        self.add("GSCM 211", "Default bucket", "2026-12-20", [self.chunk()])
        self.add("Employer B", "Explicit bucket", "2026-12-20", [self.chunk()], bucket="Work", sub="Employer B")
        with hw.connect() as db:
            rows = db.execute("SELECT title, bucket, sub FROM assignments ORDER BY id").fetchall()
        self.assertEqual(("Classes", "GSCM 211"), (rows[0]["bucket"], rows[0]["sub"]))
        self.assertEqual(("Work", "Employer B"), (rows[1]["bucket"], rows[1]["sub"]))

    def test_legacy_assignment_migrates_to_classes_and_class_sub(self):
        legacy = Path(self.temp.name) / "legacy.db"
        db = sqlite3.connect(legacy)
        db.executescript("""
            CREATE TABLE assignments (id INTEGER PRIMARY KEY, class TEXT NOT NULL, title TEXT NOT NULL,
              url TEXT, context TEXT, due_at TEXT NOT NULL, weight INTEGER NOT NULL DEFAULT 1,
              big INTEGER NOT NULL DEFAULT 0, role_ok INTEGER NOT NULL DEFAULT 1,
              source TEXT NOT NULL DEFAULT 'manual', UNIQUE(class,title));
            CREATE TABLE chunks (id INTEGER PRIMARY KEY, assignment_id INTEGER NOT NULL, seq INTEGER NOT NULL,
              of_n INTEGER NOT NULL, label TEXT NOT NULL, summary TEXT, type TEXT NOT NULL,
              kind TEXT NOT NULL DEFAULT 'task', minutes INTEGER NOT NULL, target_date TEXT,
              status TEXT NOT NULL DEFAULT 'todo', done_at TEXT, UNIQUE(assignment_id,seq));
            CREATE TABLE capacity (day TEXT PRIMARY KEY, minutes INTEGER NOT NULL);
            INSERT INTO assignments(class,title,due_at) VALUES ('IS 111','Legacy','2026-12-20');
        """)
        db.close()
        hw.DB_PATH = legacy
        with hw.connect() as migrated:
            row = migrated.execute("SELECT bucket, sub FROM assignments").fetchone()
        self.assertEqual(("Classes", "IS 111"), tuple(row))

    def test_inbox_task_creates_manual_chunk_and_done_records_result(self):
        inbox_id, chunk_id = hw.add_inbox("task", "Prepare notes", "MISC", 45)
        with hw.connect() as db:
            row = db.execute("""SELECT a.bucket, a.source, c.minutes FROM chunks c
                JOIN assignments a ON a.id=c.assignment_id WHERE c.id=?""", (chunk_id,)).fetchone()
        self.assertEqual(("MISC", "manual", 45), tuple(row))
        args = hw.parser().parse_args(["inbox", "done", str(inbox_id), "--result", "Captured"])
        with contextlib.redirect_stdout(io.StringIO()):
            hw.inbox_command(args)
        with hw.connect() as db:
            item = db.execute("SELECT status, result FROM inbox WHERE id=?", (inbox_id,)).fetchone()
        self.assertEqual(("done", "Captured"), tuple(item))

    def test_sync_event_application_supports_phone_changes(self):
        self.add("A", "Phone", "2026-12-20", [self.chunk()])
        with hw.connect() as db:
            chunk_id = db.execute("SELECT id FROM chunks").fetchone()[0]
            hw.apply_event(db, {"kind": "owner", "data": {"id": chunk_id, "owner": "together"}})
            hw.apply_event(db, {"kind": "snooze", "data": {"id": chunk_id, "until": "2026-12-09"}})
            row = db.execute("SELECT owner, snooze_until FROM chunks WHERE id=?", (chunk_id,)).fetchone()
        self.assertEqual(("together", "2026-12-09"), tuple(row))

    def test_sync_pull_is_idempotent_by_event_id(self):
        self.add("A", "Phone", "2026-12-20", [self.chunk()])
        with hw.connect() as db:
            chunk_id = db.execute("SELECT id FROM chunks").fetchone()[0]
        response = {"events": [{"id": "event-1", "created_at": "2026-12-08T12:00:00",
                                 "kind": "done", "data": {"id": chunk_id}}]}
        output = io.StringIO()
        with mock.patch.object(hw, "env_settings", return_value={}), \
             mock.patch.object(hw, "sync_request", return_value=response), \
             contextlib.redirect_stdout(output):
            hw.sync_command("pull")
            hw.sync_command("pull")
        with hw.connect() as db:
            self.assertEqual(1, db.execute("SELECT COUNT(*) FROM sync_events").fetchone()[0])
        self.assertIn("Applied 0 new event(s).", output.getvalue())


if __name__ == "__main__":
    unittest.main()

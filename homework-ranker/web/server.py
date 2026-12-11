"""Small loopback-only HTTP layer for Homework Ranker."""

import json
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer


def api_now(model):
    current = model.today()
    with model.connect() as db:
        rows, _ = model.ranked(db, current)
        items = [{"id": row["id"], "class": row["class"], "title": row["title"], "url": row["url"], "label": row["label"],
                  "minutes": model.effective_minutes(db, row), "type": row["type"], "owner": row["owner"],
                  "bucket": row["bucket"], "sub": row["sub"],
                  "reason": model.reason_for(row, tier, current)} for tier, _, row in rows[:7]]
        claude = [{"id": row["id"], "class": row["class"], "label": row["label"],
                   "bucket": row["bucket"], "sub": row["sub"]}
                  for row in model.open_chunks(db, current) if row["owner"] == "claude"]
    return {"items": items, "claude": claude}


def api_start(model, chunk_id):
    current = model.today()
    with model.connect() as db:
        rows = model.open_chunks(db, current)
        row = next((item for item in rows if item["id"] == chunk_id), None)
        if row is None:
            raise ValueError(f"Open homework chunk ID {chunk_id} was not found.")
        needed = model.needed_today(db, [item for item in rows if item["owner"] != "claude"], current)
        tier = model.tier_for(row, current, needed)
    return {"class": row["class"], "title": row["title"], "url": row["url"],
            "bucket": row["bucket"], "sub": row["sub"],
            "context": row["context"] or "No assignment context.",
            "chunk": f"Chunk {row['seq']} of {row['of_n']}: {row['summary'] or row['label']}",
            "criticality": model.criticality(row, tier), "reason": model.reason_for(row, tier, current)}


def handler_for(model):
    class Handler(BaseHTTPRequestHandler):
        def send_json(self, status, payload):
            body = json.dumps(payload).encode()
            self.send_response(status)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

        def do_GET(self):
            if self.path == "/api/now":
                self.send_json(200, api_now(model))
            elif self.path == "/api/week":
                self.send_json(200, model.week_summary(model.today()))
            elif self.path in ("/", "/index.html"):
                body = model.WEB_PATH.read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "text/html; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            elif self.path == "/themes.json":
                body = (model.ROOT / "web" / "themes.json").read_bytes()
                self.send_response(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            else:
                self.send_json(404, {"error": "Not found"})

        def do_POST(self):
            try:
                length = int(self.headers.get("Content-Length", "0"))
                payload = json.loads(self.rfile.read(length) or b"{}")
                chunk_id = int(payload.get("id", 0))
                if self.path == "/api/done": model.set_status([chunk_id], "done", payload.get("spent"))
                elif self.path == "/api/skip": model.set_status([chunk_id], "dropped")
                elif self.path == "/api/start":
                    self.send_json(200, api_start(model, chunk_id))
                    return
                elif self.path == "/api/owner": model.owner_command(chunk_id, payload["owner"])
                elif self.path == "/api/weight": model.weight_command(int(payload["assignment_id"]), int(payload["weight"]), payload.get("why"))
                elif self.path == "/api/snooze": model.snooze_command(chunk_id)
                elif self.path == "/api/add-task":
                    inbox_id, new_chunk_id = model.add_inbox(
                        payload["kind"], payload.get("text", ""), payload.get("bucket", "Classes"),
                        int(payload.get("minutes", 30)))
                    self.send_json(200, {"ok": True, "inbox_id": inbox_id, "chunk_id": new_chunk_id})
                    return
                else:
                    self.send_json(404, {"error": "Not found"})
                    return
                self.send_json(200, {"ok": True})
            except (KeyError, ValueError, json.JSONDecodeError) as error:
                self.send_json(400, {"error": str(error)})

        def log_message(self, format, *args):
            pass
    return Handler


def serve(model, port):
    server = ThreadingHTTPServer(("127.0.0.1", port), handler_for(model))
    print(f"Homework Ranker is serving on http://127.0.0.1:{port}")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        pass
    finally:
        server.server_close()

#!/usr/bin/env python3
"""Compound loop tool. Procedure: ~/.claude/skills/compound/SKILL.md

Hook modes (read hook JSON on stdin):  detect | gate | due
Claude modes:                          log | skip | review [--done]
"""
import argparse
import json
import re
import sys
import time
from datetime import datetime
from pathlib import Path

HOME = Path(__file__).resolve().parent
LEDGER = HOME / "ledger.jsonl"
STATE = HOME / "state"
LAST_REVIEW = STATE / "last-review"
PROJECTS = HOME.parent / "projects"
REVIEW_DAYS = 7
TOOL = "python3 ~/.claude/compound/compound.py"

# A prompt that matches is treated as a possible correction or standing instruction.
# Tune from the skip rate that `review` prints.
SIGNALS = re.compile(
    r"^\s*no\b[,.! ]"
    r"|\b(that'?s|this is|it'?s) (wrong|not right|incorrect|not what)"
    r"|\bnot what i (asked|meant|wanted|said)"
    r"|\bi (already |just )?(told|asked) you"
    r"|\byou (missed|forgot|skipped|ignored|keep|still|were supposed|should(n'?t| not)? have)\b"
    r"|\bwhy (did|didn'?t|do|are) you\b"
    r"|\bdid you learn\b|\blearn from\b"
    r"|\b(stop|quit) (doing|adding|using|asking|putting)\b"
    r"|\b(don'?t|do not|never) (do|add|use|put|ask|make|assume) (that|this|it)\b"
    r"|\b(from now on|going forward|next time|in the future)\b"
    r"|\bremember (this|that|to)\b"
    r"|\byou made (a|some|a few) mistakes?\b|\bfeedback:",
    re.I,
)

# Tagged blocks (pasted content, system reminders) are not Isaac's own words.
TAGGED = re.compile(r"<(\w[\w-]*)[^>]*>.*?</\1[^>]*>", re.S)

LEVELS = {
    1: "Level 1 NOTE: the rule is written in its store. Nothing more is necessary.",
    2: "Level 2 SHARPEN: this lesson was missed before. Rewrite the rule where it lives "
       "(wording, position, example). Do not add a second copy.",
    3: "Level 3 GATE: a written rule did not hold. Convert it into a named, mandatory, numbered "
       "audit step, and make the result of the step part of the report. Tell Isaac.",
    4: "Level 4 ENFORCE: a gate did not hold. Propose deterministic enforcement to Isaac "
       "(hook, script, or test). Do not rely on text.",
}


def entries():
    if not LEDGER.exists():
        return []
    return [json.loads(line) for line in LEDGER.read_text().splitlines() if line.strip()]


def append(entry):
    entry = {"at": datetime.now().astimezone().isoformat(timespec="seconds"), **entry}
    with LEDGER.open("a") as f:
        f.write(json.dumps(entry) + "\n")


def flag(session):
    return STATE / f"owed-{session}"


def instructions(session):
    return (
        "Run the compound skill's Compound step before this turn ends, then run one of:\n"
        f"  {TOOL} log --session {session} --key <slug> --domain <domain> "
        "--lesson '<one sentence>' --stored <path of the file you edited>\n"
        f"  {TOOL} skip --session {session} --reason '<why nothing durable>'\n"
        "End the answer with one line: 'Compounded: <lesson> -> <file>' or 'Compound: none (<reason>)'."
    )


def detect(hook):
    prompt = TAGGED.sub("", hook.get("prompt", ""))
    if prompt.lstrip().lower().startswith(("/", "fb:")) or not SIGNALS.search(prompt):  # fb: is the supervisor inbox
        return
    STATE.mkdir(exist_ok=True)
    flag(hook["session_id"]).touch()
    print("[compound] This prompt may contain a correction or a standing instruction.\n"
          + instructions(hook["session_id"]))


def gate(hook):
    owed = flag(hook["session_id"])
    if not owed.exists():
        return
    if hook.get("stop_hook_active"):  # already blocked once this turn; never loop
        owed.unlink()
        append({"type": "skip", "session": hook["session_id"], "reason": "gate ignored"})
        return
    print(json.dumps({"decision": "block",
                      "reason": "Compound step owed.\n" + instructions(hook["session_id"])}))


def due(hook):
    if hook.get("source") != "startup":
        return
    last = LAST_REVIEW.stat().st_mtime if LAST_REVIEW.exists() else 0
    days = (time.time() - last) / 86400
    if days >= REVIEW_DAYS:
        print(f"[compound] The weekly compound review is due (last: "
              f"{'never' if not last else f'{days:.0f} days ago'}). Tell Isaac in one line and "
              "offer to run it (compound skill, Review step). Do not run it without his approval.")


def log(a):
    stored = Path(a.stored).expanduser()
    if not stored.is_file():
        sys.exit(f"--stored must be an existing file. Not found: {stored}")
    count = sum(1 for e in entries() if e.get("key") == a.key) + 1
    level = min(count, 4)
    append({"type": "learning", "session": a.session, "key": a.key, "domain": a.domain,
            "lesson": a.lesson, "stored": a.stored, "occurrence": count, "level": level})
    if a.session:
        flag(a.session).unlink(missing_ok=True)
    print(f"Logged '{a.key}', occurrence {count}.\n{LEVELS[level]}")


def skip(a):
    append({"type": "skip", "session": a.session, "reason": a.reason})
    flag(a.session).unlink(missing_ok=True)
    print("Skip logged.")


def user_prompts(path):
    for line in path.open(errors="ignore"):
        try:
            d = json.loads(line)
        except ValueError:
            continue
        text = d.get("message", {}).get("content") if d.get("type") == "user" else None
        if isinstance(text, str) and not d.get("isSidechain") and not d.get("isMeta") \
                and not text.lstrip().startswith(("<", "/", "This session is being continued")):
            yield d.get("timestamp", "")[:10], d.get("sessionId", path.stem), TAGGED.sub("", text)


def review(a):
    if a.done:
        STATE.mkdir(exist_ok=True)
        LAST_REVIEW.touch()
        print("Review recorded.")
        return
    since = LAST_REVIEW.stat().st_mtime if LAST_REVIEW.exists() else time.time() - a.days * 86400
    led = entries()
    logged = {e.get("session") for e in led}
    learned = [e for e in led if e["type"] == "learning"]
    skips = [e for e in led if e["type"] == "skip"]

    print("== 1. Corrections with no ledger entry (possible lost lessons) ==")
    for path in sorted(PROJECTS.glob("*/*.jsonl"), key=lambda p: p.stat().st_mtime):
        if path.stat().st_mtime < since or "scratchpad" in path.parent.name:
            continue
        for day, session, text in user_prompts(path):
            if session not in logged and SIGNALS.search(text):
                print(f"- {day} {session[:8]} | {' '.join(text.split())[:200]}")

    print("\n== 2. Recurring lessons (check that the level action was done) ==")
    latest = {e["key"]: e for e in learned}
    for e in latest.values():
        if e["occurrence"] >= 2:
            print(f"- {e['key']} x{e['occurrence']} (level {e['level']}) -> {e['stored']}")

    print("\n== 3. Stored files that no longer exist ==")
    for e in latest.values():
        if not (HOME.parent / Path(e["stored"]).expanduser()).is_file():
            print(f"- {e['key']} -> {e['stored']}")

    print(f"\n== 4. Detector quality ==\n{len(learned)} learnings, {len(skips)} skips. "
          "If skips are the larger number, tighten SIGNALS in compound.py.")
    for e in skips[-10:]:
        print(f"- skip: {e['reason']}")
    # 2026-11-30: Isaac wants both Codex and Gemini used; show the split since the last review.
    print("\n== 5. Delegate split since the last review ==")
    for name in ("codex", "gemini"):
        f = HOME.parent / f"{name}-jobs.jsonl"
        rows = [json.loads(l) for l in f.read_text().splitlines() if l.strip()] if f.exists() else []
        recent = [r for r in rows if r.get("ts", "") >= time.strftime("%Y-%m-%d", time.localtime(since))]
        failed = sum(1 for r in recent if r.get("exit") != 0)
        print(f"- {name}: {len(recent)} jobs, {failed} failed")
    print("If Gemini is far below Codex, check the Gemini lane in ~/.claude/CLAUDE.md.")
    print(f"\nWhen the review is complete: {TOOL} review --done")


def main():
    p = argparse.ArgumentParser()
    sub = p.add_subparsers(dest="mode", required=True)
    for name in ("detect", "gate", "due"):
        sub.add_parser(name)
    s = sub.add_parser("log")
    s.add_argument("--session", default="")
    for arg in ("--key", "--domain", "--lesson", "--stored"):
        s.add_argument(arg, required=True)
    s = sub.add_parser("skip")
    s.add_argument("--session", required=True)
    s.add_argument("--reason", required=True)
    s = sub.add_parser("review")
    s.add_argument("--done", action="store_true")
    s.add_argument("--days", type=int, default=REVIEW_DAYS)
    a = p.parse_args()
    if a.mode in ("detect", "gate", "due"):
        {"detect": detect, "gate": gate, "due": due}[a.mode](json.load(sys.stdin))
    else:
        {"log": log, "skip": skip, "review": review}[a.mode](a)


if __name__ == "__main__":
    main()

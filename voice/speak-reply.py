#!/usr/bin/env python3
"""Stop hook: speak the last assistant reply with macOS `say`. On only if ~/.claude/speak-on exists."""
import json, os, re, subprocess, sys

LAST = "--last" in sys.argv
FLAG = os.path.expanduser("~/.claude/speak-on")
if "--note" in sys.argv:  # UserPromptSubmit: remember the window you last typed in
    try:
        open(os.path.expanduser("~/.claude/last-session"), "w").write(json.load(sys.stdin).get("session_id", ""))
    except Exception:
        pass
    sys.exit(0)
if not LAST and not os.path.exists(FLAG):
    sys.exit(0)
if LAST:
    import glob
    fs = glob.glob(os.path.expanduser("~/.claude/projects/*/*.jsonl"))
    d = {"transcript_path": max(fs, key=os.path.getmtime)} if fs else {}
else:
    try:
        d = json.load(sys.stdin)
    except Exception:
        sys.exit(0)
    want = open(FLAG).read().strip()  # empty flag = every window; else only that session
    if want and want != d.get("session_id"):
        sys.exit(0)

text = d.get("last_assistant_message") or ""
if not text and d.get("transcript_path"):
    try:
        for line in open(d["transcript_path"]):
            m = json.loads(line)
            if m.get("type") == "assistant":
                c = m.get("message", {}).get("content", [])
                t = "\n".join(b.get("text", "") for b in c if isinstance(b, dict) and b.get("type") == "text")
                if t.strip():
                    text = t
    except Exception:
        pass
if not isinstance(text, str) or not text.strip():
    sys.exit(0)

text = re.sub(r"```.*?```", " code block. ", text, flags=re.S)
text = re.sub(r"`([^`]*)`", r"\1", text)
text = re.sub(r"\[([^\]]*)\]\([^)]*\)", r"\1", text)
text = re.sub(r"https?://\S+", " link ", text)
text = re.sub(r"[#*_>|~]", "", text)
text = re.sub(r"/[\w.\-~/ ]+", " path ", text)
text = text[:5000]

subprocess.run(["pkill", "-x", "say"], check=False)
subprocess.run(["pkill", "-f", "speak-autorec"], check=False)
subprocess.run(["pkill", "-f", "hooks/autosend.py"], check=False)
subprocess.Popen(["say", "-r", "190", text], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)

# Voice window only, and only when Isaac last typed here: after speech ends, press Space to start dictation (tap mode).
if not LAST and want and want == d.get("session_id") and want == open(os.path.expanduser("~/.claude/last-session")).read().strip():
    subprocess.Popen(["sh", "-c", "# speak-autorec\necho \"$(date +%T) say started\" >> ~/.claude/hooks/autorec.log; while pgrep -x say >/dev/null; do sleep 0.3; done; sleep 0.7; echo \"$(date +%T) pressing space\" >> ~/.claude/hooks/autorec.log; "
                      "osascript -e 'tell application \"System Events\" to keystroke \" \"'; sleep 0.5; exec python3 ~/.claude/hooks/autosend.py"],
                     stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, start_new_session=True)

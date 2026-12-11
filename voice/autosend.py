#!/usr/bin/env python3
# speak-autorec autosend: after dictation starts, wait for speech, then 5 s of quiet;
# then tap Space (stop dictation), wait, press Return (send). Isaac asked 2026-12-03 (safe while driving).
import re, subprocess, time, os

LOG = os.path.expanduser("~/.claude/hooks/autorec.log")
QUIET_SECS, MAX_SECS, MARGIN_DB = 8.0, 300.0, 8.0

def log(m):
    open(LOG, "a").write(time.strftime("%T ") + m + "\n")

def key(script):
    subprocess.run(["osascript", "-e", f'tell application "System Events" to {script}'])

p = subprocess.Popen(
    ["/opt/homebrew/bin/ffmpeg", "-hide_banner", "-nostats", "-f", "avfoundation", "-i", ":default",
     "-af", "highpass=f=300,lowpass=f=3400,astats=metadata=1:reset=12,ametadata=mode=print:key=lavfi.astats.Overall.RMS_level:file=/dev/stdout",
     "-f", "null", "-"],
    stdout=subprocess.PIPE, stderr=subprocess.DEVNULL, text=True)

start = time.time()
hist, spoke, last_dbg = [], False, start
for line in p.stdout:
    m = re.search(r"RMS_level=(-?[\d.]+|-inf)", line)
    if not m:
        continue
    now = time.time()
    db = -120.0 if m.group(1) == "-inf" else float(m.group(1))
    hist.append((now, db))
    levels = sorted(d for _, d in hist)
    floor = levels[len(levels) // 10]  # 10th percentile = noise between words
    loud = sorted(d for _, d in hist if d > floor + 12)  # readings are ~0.25 s apart
    loud_n = len(loud)
    # speech level = median of the loud readings; a short reply ("no, that's great") is under 10% of
    # the window, so the old 90th percentile stayed at road noise and the reply never sent (Isaac 12/5)
    peak = loud[len(loud) // 2] if loud else levels[len(levels) * 9 // 10]
    if peak - floor > MARGIN_DB and loud_n >= 3 and now - start > 3.0:
        spoke = True  # at least ~0.75 s of clear speech (a one-word reply like "stop" must count), not one road bump
    cut = peak - 7  # freeway noise sits about 9 dB under speech; quiet = 7 dB under your voice level
    recent = [d for t, d in hist if now - t <= QUIET_SECS]
    quiet = sum(d < cut for d in recent) / len(recent)
    if now - last_dbg >= 5:
        last_dbg = now
        log(f"debug floor {floor:.1f} peak {peak:.1f} now {db:.1f} quiet {quiet:.2f} spoke {spoke}")
    if spoke and now - start > QUIET_SECS + 1 and quiet >= 0.9:
        log(f"quiet {QUIET_SECS}s after speech, sending (floor {floor:.1f} dB)")
        break
    if now - start > MAX_SECS:
        log("max time reached" + (", sending" if spoke else ", no speech, not sending"))
        if not spoke:
            p.kill(); raise SystemExit
        break
p.kill()
key('keystroke " "')
time.sleep(2.0)
key("key code 36")
log("pressed return")

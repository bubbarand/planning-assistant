#!/usr/bin/env python3
"""Prerequisite-order check for a Notion day page.
Usage: check_order.py DAY.md [WEEK.md]
DAY.md / WEEK.md = fetched page text saved to a file.
Exit 1 if any ORDER defect. MISSING lines are warnings (exit 0)."""
import re, sys

GATE = re.compile(r'\b(quiz|exam|submit)\b', re.I)
PREREQ = re.compile(r'\((\d+) min (read|watch|listen)\)')

def items(path):
    out = []
    for n, line in enumerate(open(path, encoding='utf-8'), 1):
        m = re.match(r'\s*- \[[ x]\] (.*)', line)
        if not m:
            continue
        text = m.group(1)
        course = re.search(r'courses/(\d+)', text)
        title = re.sub(r'\[|\]\(.*?\)|\(.*?\)', '', text).strip()
        out.append(dict(n=n, text=text, title=title,
                        course=course.group(1) if course else None,
                        gate=bool(GATE.search(title)),
                        prereq=bool(PREREQ.search(text))))
    return out

day = items(sys.argv[1])
bad = 0
for g in (i for i in day if i['gate'] and i['course']):
    for p in day:
        if p['prereq'] and p['course'] == g['course'] and p['n'] > g['n']:
            print(f"ORDER   line {p['n']} \"{p['title']}\" comes AFTER line {g['n']} \"{g['title']}\"")
            bad = 1
if len(sys.argv) > 2:
    week = items(sys.argv[2])
    placed = {i['title'] for i in day}
    for g in (i for i in day if i['gate'] and i['course']):
        for w in week:
            if w['prereq'] and w['course'] == g['course'] and w['n'] < next(
                    (x['n'] for x in week if x['title'] == g['title']), 10**9) \
                    and w['title'] not in placed:
                print(f"MISSING \"{w['title']}\" is listed before \"{g['title']}\" on the week page but not on this day page (done on an earlier day, or place it)")
sys.exit(bad)

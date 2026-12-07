"""Temp: which questions gained `stem` / `options` between two revisions.

    python tools/prepare/tmp_added_stems.py e2f8559^ HEAD
"""
import json
import subprocess
import sys

ROOT = __import__("os").path.dirname(__import__("os").path.dirname(
    __import__("os").path.dirname(__import__("os").path.abspath(__file__))))

old_rev, new_rev = sys.argv[1], sys.argv[2]
import glob
import os

for path in sorted(glob.glob(os.path.join(ROOT, "public", "content", "*.json"))):
    if path.endswith("index.json"):
        continue
    rel = os.path.relpath(path, ROOT).replace("\\", "/")
    out = subprocess.run(["git", "show", "%s:%s" % (old_rev, rel)], cwd=ROOT,
                         capture_output=True, text=True, encoding="utf-8")
    if out.returncode != 0:
        print("!! no old version", rel)
        continue
    old = json.loads(out.stdout)
    out = subprocess.run(["git", "show", "%s:%s" % (new_rev, rel)], cwd=ROOT,
                         capture_output=True, text=True, encoding="utf-8")
    new = json.loads(out.stdout)
    oq = {q["no"]: q for q in old["questions"]}
    for q in new["questions"]:
        o = oq.get(q["no"], {})
        if q.get("stem") != o.get("stem") or q.get("options") != o.get("options"):
            print("%s Q%s\n  old stem: %r\n  new stem: %r\n  old opts: %r\n  new opts: %r"
                  % (new["id"], q["no"], o.get("stem"), q.get("stem"),
                     o.get("options"), q.get("options")))

"""Start a question at the second pass when the recording plays the text twice.

Some recordings read the whole passage first (no pauses), then say "listen
again" and read it again with pauses for the questions. The first pass has no
question, so a question window that starts there replays text that is not part
of the answer.

This drops the lines before the "listen again" cue, moves `from` to the cue's
first word, and leaves the platform to recompute the transcript crop.

    python tools/prepare/fix_prelude.py --dry
    python tools/prepare/fix_prelude.py
"""
import argparse
import glob
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
PUBLIC = os.path.join(ROOT, "public", "content")

CUE_RE = re.compile(r"listen\s+(?:to\s+the\s+[a-z ]+\s+)?again", re.I)


def line_text(line):
    return " ".join(w["w"] for w in line.get("words", []) if w.get("w"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true")
    ap.add_argument("--only", default="")
    args = ap.parse_args()

    changed = 0
    for path in sorted(glob.glob(os.path.join(PUBLIC, "*.json"))):
        if path.endswith("index.json"):
            continue
        with open(path, encoding="utf-8") as f:
            content = json.load(f)
        if args.only and args.only not in content["id"]:
            continue

        dirty = False
        for q in content["questions"]:
            lines = q["lines"]
            cue = next((i for i, line in enumerate(lines)
                        if i > 0 and CUE_RE.search(line_text(line))), None)
            if cue is None:
                continue
            first = next((w.get("s") for w in lines[cue]["words"] if w.get("s") is not None), None)
            if first is None:
                continue
            dropped = len(lines[:cue])
            if not args.dry:
                q["lines"] = lines[cue:]
                q["from"] = round(max(0.0, first - 0.15), 2)
                q.pop("transcript", None)  # needs recomputing
            dirty = True
            print("%-30s Q%-2s 跳过前奏 %d 行，新起点 %.1f 秒"
                  % (content["id"], q["no"], dropped, first))

        if dirty and not args.dry:
            with open(path, "w", encoding="utf-8") as f:
                json.dump(content, f, ensure_ascii=False, separators=(",", ":"))
            changed += 1

    print(("会修改 %d 条" if args.dry else "已修改 %d 条") % changed)


if __name__ == "__main__":
    sys.exit(main())

"""Seed correction drafts for content that predates the web studio."""
import glob
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)

import fixes  # noqa: E402


def main():
    made = 0
    for path in sorted(glob.glob(os.path.join(ROOT, "public", "content", "*.json"))):
        if path.endswith("index.json"):
            continue
        with open(path, encoding="utf-8") as f:
            content = json.load(f)
        if fixes.exists(content["id"]):
            continue
        segments = []
        for question in content["questions"]:
            lines = []
            for line in question["lines"]:
                text = " ".join(w["w"] for w in line["words"] if w.get("w"))
                if text:
                    lines.append({"who": line.get("who", "Narrator"), "text": text})
            segments.append(lines)
        fixes.write(content["id"],
                    fixes.dump(content["id"], content["title"], "", segments))
        made += 1
    print("seeded", made)


if __name__ == "__main__":
    main()

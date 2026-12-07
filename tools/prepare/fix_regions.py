"""Tighten every question's transcript crop to the rows printed for it.

The old crops came from searching the page for the head of each question's text
and guessing where it ends, which pulled in the next question's lines (and left
one question without a crop when the detector dropped its line). Here the whole
page is aligned against the whole exercise once, so a crop is exactly the rows
that question's words were printed on.

    python tools/prepare/fix_regions.py --dry
    python tools/prepare/fix_regions.py
"""
import argparse
import glob
import json
import os
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)

from lib_rows import assign_rows, page_rows  # noqa: E402

PUBLIC = os.path.join(ROOT, "public")
PAD = 3


def question_text(question):
    return " ".join(w["w"] for ln in question["lines"] for w in ln["words"] if w.get("w"))


def source_image(cid):
    for ext in (".jpg", ".jpeg", ".png"):
        path = os.path.join(PUBLIC, "source", cid + ext)
        if os.path.exists(path):
            return path
    return None


def spans_for(rows, owned):
    """Pixel ranges per question, with neighbouring crops kept apart."""
    spans = {}
    problems = []
    for qi, ris in owned.items():
        if not ris:
            continue
        spans[qi] = [max(0.0, rows[ris[0]]["y0"] - PAD),
                     min(float(rows[ris[-1]]["y1"] + PAD), 1e9)]
    order = sorted(spans)
    for a, b in zip(order, order[1:]):
        if spans[a][1] <= spans[b][0]:
            continue
        if owned[a][-1] >= owned[b][0]:
            problems.append("第 %d 段和第 %d 段的印刷行交错" % (a + 1, b + 1))
            continue
        mid = (rows[owned[a][-1]]["y1"] + rows[owned[b][0]]["y0"]) / 2
        spans[a][1] = mid
        spans[b][0] = mid
    return spans, problems


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true")
    ap.add_argument("--only", default="")
    args = ap.parse_args()

    paths = [p for p in sorted(glob.glob(os.path.join(PUBLIC, "content", "*.json")))
             if not p.endswith("index.json")]
    if args.only:
        paths = [p for p in paths if args.only in p]

    changed = 0
    missing = []
    for path in paths:
        with open(path, encoding="utf-8") as f:
            content = json.load(f)
        cid = content["id"]
        image = source_image(cid)
        if not image:
            print("%-28s 没有原图" % cid, flush=True)
            continue
        rows, width, height = page_rows(image, cid)
        texts = [question_text(q) for q in content["questions"]]
        owned = assign_rows(rows, texts)
        spans, problems = spans_for(rows, owned)
        for problem in problems:
            print("   ! %s %s" % (cid, problem), flush=True)
        rel = "source/" + os.path.basename(image)

        touched = 0
        for qi, q in enumerate(content["questions"]):
            span = spans.get(qi)
            if span is None:
                missing.append("%s Q%s" % (cid, q["no"]))
                continue
            shot = {"image": rel, "top": int(round(span[0])), "bottom": int(round(span[1])),
                    "width": width, "height": height}
            old = q.get("transcript")
            if not old or (old.get("top"), old.get("bottom")) != (shot["top"], shot["bottom"]):
                touched += 1
            q["transcript"] = shot
        changed += touched
        print("%-28s %d 段 / 改 %d 个框 / 页 %d 行" % (cid, len(content["questions"]), touched, len(rows)),
              flush=True)
        if not args.dry:
            with open(path, "w", encoding="utf-8") as f:
                json.dump(content, f, ensure_ascii=False, separators=(",", ":"))

    print("\n共改 %d 个裁切框" % changed)
    if missing:
        print("找不到印刷行的题（保留原样）：%s" % "、".join(missing))


if __name__ == "__main__":
    main()

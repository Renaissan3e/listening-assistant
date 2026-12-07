"""Temp: crop the printed page around each flagged question, for a human/agent to read.

    python tools/prepare/tmp_stem_crops.py leap-5a-ch6-practice-2:1,5,7,8,9 ...

Writes <out>/<cid>-q<no>.png and prints, per question: the stem/options now in
the data, and the OCR text of the rows the page assigns to it.
"""
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)

from lib_rows import assign_rows, page_rows  # noqa: E402

PUBLIC = os.path.join(ROOT, "public")
OUT = r"C:\Users\Yong Liu\AppData\Local\Temp\opencode\stemcrops"


def qtext(q):
    return " ".join(w["w"] for ln in q["lines"] for w in ln["words"] if w.get("w"))


def main():
    os.makedirs(OUT, exist_ok=True)
    from PIL import Image

    span = "--span" in sys.argv
    specs = [a for a in sys.argv[1:] if a != "--span"]
    for spec in specs:
        cid, nos = spec.split(":")
        with open(os.path.join(PUBLIC, "content", cid + ".json"), encoding="utf-8") as f:
            content = json.load(f)
        image = os.path.join(PUBLIC, "source", cid + ".jpg")
        rows, w, h = page_rows(image, cid)
        owned = assign_rows(rows, [qtext(q) for q in content["questions"]])
        img = Image.open(image)
        for no in [int(x) for x in nos.split(",")]:
            idx = next(i for i, q in enumerate(content["questions"]) if q["no"] == no)
            q = content["questions"][idx]
            ris = owned.get(idx)
            if not ris:
                # fall back to the row that prints "Question N:"
                ris = [i for i, r in enumerate(rows)
                       if re.search(r"question\s*%d\s*:" % no, r["text"], re.I)]
            if not ris:
                print("%s Q%s: 页面上找不到行" % (cid, no))
                continue
            top = max(0, rows[ris[0]]["y0"] - 34)
            bottom = min(h, rows[ris[-1]]["y1"] + 34)
            if span:
                # everything printed between this question and the next one
                following = [owned[j][0] for j in range(idx + 1, len(content["questions"]))
                             if owned.get(j)]
                stop = min(following) if following else len(rows)
                bottom = min(h, (rows[stop]["y0"] - 12) if stop < len(rows)
                             else rows[-1]["y1"] + 34)
            crop = img.crop((0, int(top), w, int(bottom)))
            if crop.width < 1200:
                k = 1200 / crop.width
                crop = crop.resize((1200, int(crop.height * k)), Image.LANCZOS)
            path = os.path.join(OUT, "%s-q%d.png" % (cid, no))
            crop.save(path)
            print("\n%s Q%s  -> %s  (y %d-%d)" % (cid, no, path, top, bottom))
            print("  数据 stem: %r" % q.get("stem"))
            print("  数据 options: %r" % q.get("options"))
            for ri in ris:
                print("  行 %4d-%4d: %s" % (rows[ri]["y0"], rows[ri]["y1"], rows[ri]["text"]))


if __name__ == "__main__":
    main()

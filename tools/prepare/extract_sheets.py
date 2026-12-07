"""Cut each practice's question block out of the answer-key scans.

The answer books are scans (no text layer) with answers inked in magenta. Each
practice is one labelled block on a page ("Skills Time", "Practice A/B/1/2").
We OCR the page to find those labels, then crop from a label to the next label
in the same column and attach the crop to the practice as `sheet`.

    python tools/prepare/extract_sheets.py --dry
    python tools/prepare/extract_sheets.py
"""
import argparse
import glob
import json
import os
import re
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
PUBLIC = os.path.join(ROOT, "public")
SHEET_DIR = os.path.join(PUBLIC, "sheet")

# pdf key -> (book title, first unit, audio/content book)
BOOKS = {
    "lew5a": ("LEW 5A", 6, "LEW 5A"),
    "lew5b": ("LEW 5B", 1, "LEW 5B"),
    "leap5a": ("LEAP 5A", 6, "LEAP 5A"),
    "leap5b": ("LEAP 5B", 1, "LEAP 5B"),
}

LABEL_RE = re.compile(r"^(skills?\s*time|practice\s*[ab12]?)$", re.I)


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def ocr_page(png):
    from rapidocr_onnxruntime import RapidOCR

    result, _ = RapidOCR()(png)
    items = []
    for box, text, _score in result or []:
        xs = [p[0] for p in box]
        ys = [p[1] for p in box]
        items.append({"x": min(xs), "y": min(ys), "x1": max(xs), "y1": max(ys),
                      "text": text.strip()})
    return items


def labels_of(items, width, page_no):
    """Practice labels with a column and reading order."""
    out = []
    for i, it in enumerate(items):
        t = re.sub(r"\s+", " ", it["text"]).strip()
        m = LABEL_RE.match(t)
        if not m:
            continue
        name = m.group(1).lower()
        if name.startswith("practice") and not re.search(r"[ab12]$", name):
            # LEAP prints "Practice" and puts the number in a badge to its right
            near = [o for o in items
                    if o is not it and re.fullmatch(r"[12]", o["text"].strip())
                    and 0 <= o["x"] - it["x"] <= 140 and abs(o["y"] - it["y"]) <= 40]
            if near:
                name = "practice " + near[0]["text"].strip()
            else:
                # LEAP prints the number in a badge the OCR cannot read; the
                # odd page of a unit holds Practice 1, the even page Practice 2.
                name = "practice 1" if page_no % 2 == 1 else "practice 2"
        col = 0 if it["x"] < width / 2 else 1
        out.append({"name": name, "x": it["x"], "y": it["y"], "col": col,
                    "x1": it["x1"], "y1": it["y1"]})
    out.sort(key=lambda l: (l["col"], l["y"]))
    return out


def crop_region(img, label, next_label, width, height):
    left = 0 if label["col"] == 0 else int(width / 2)
    right = int(width / 2) if label["col"] == 0 else width
    top = max(0, int(label["y"]) - 24)
    bottom = height if next_label is None else max(top + 60, int(next_label["y"]) - 18)
    bottom = min(bottom, height)
    return left, top, right, bottom


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--pages", default=r"C:\Users\Yong Liu\AppData\Local\Temp\opencode\ans")
    ap.add_argument("--dry", action="store_true")
    ap.add_argument("--only", default="")
    args = ap.parse_args()

    import cv2

    os.makedirs(SHEET_DIR, exist_ok=True)
    index = {}
    for path in sorted(glob.glob(os.path.join(PUBLIC, "content", "*.json"))):
        if path.endswith("index.json"):
            continue
        with open(path, encoding="utf-8") as f:
            c = json.load(f)
        index[c["id"]] = path

    made = 0
    for key, (book, unit0, _) in BOOKS.items():
        pages = sorted(glob.glob(os.path.join(args.pages, key + "-p*.png")))
        for page_no, png in enumerate(pages, start=1):
            if args.only and args.only not in key:
                continue
            items = ocr_page(png)
            if not items:
                continue
            img = cv2.imdecode(np.fromfile(png, dtype=np.uint8), cv2.IMREAD_COLOR)
            h, w = img.shape[:2]
            labels = labels_of(items, w, page_no)
            units = unit0 + (page_no - 1) // 2
            for i, label in enumerate(labels):
                # next label in the same column
                nxt = next((l for l in labels[i + 1:] if l["col"] == label["col"]), None)
                x0, y0, x1, y1 = crop_region(img, label, nxt, w, h)
                name = label["name"]
                if name.startswith("skills"):
                    title = "Skills Time"
                    rest = "skills-time"
                elif re.search(r"[ab]$", name):
                    title = "Practice " + name[-1].upper()
                    rest = name[-1]
                else:
                    num = name.split()[-1]
                    title = "Practice " + num
                    rest = "practice " + num
                cid = slug("%s CH%d %s" % (book, units, rest))
                if cid not in index:
                    print("  ? %s 没有对应内容（%s CH%d %s）" % (key, book, units, title))
                    continue
                out = os.path.join(SHEET_DIR, cid + ".jpg")
                if not args.dry:
                    crop = img[y0:y1, x0:x1]
                    cv2.imencode(".jpg", crop, [cv2.IMWRITE_JPEG_QUALITY, 88])[1].tofile(out)
                    with open(index[cid], encoding="utf-8") as f:
                        content = json.load(f)
                    content["sheet"] = {"image": "sheet/%s.jpg" % cid,
                                        "width": int(crop.shape[1]),
                                        "height": int(crop.shape[0])}
                    with open(index[cid], "w", encoding="utf-8") as f:
                        json.dump(content, f, ensure_ascii=False, separators=(",", ":"))
                made += 1
                print("%-8s p%d %-14s -> %-28s %dx%d" % (key, page_no, name, cid,
                                                         x1 - x0, y1 - y0))
    print("裁出 %d 块" % made)


if __name__ == "__main__":
    sys.exit(main())

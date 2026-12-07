"""Add stem + transcript image regions to existing content.

For every practice that has public/source/<id>.jpg, OCR the page once, then map
each question's text (the words we already stored) onto the rows of the scan to
get a y-range to crop. No re-alignment, no audio work.

    python tools/prepare/add_regions.py
"""
import glob
import json
import os
import re
import sys

import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
PUBLIC = os.path.join(ROOT, "public")
CACHE = os.path.join(HERE, "cache", "regions")
QUESTION_HEAD = re.compile(r"^\s*Question\s*\d+\s*:?\s*", re.I)


def norm(text: str) -> str:
    return re.sub(r"[^a-z0-9]", "", text.lower())


def ocr_rows(image_path, cid):
    os.makedirs(CACHE, exist_ok=True)
    path = os.path.join(CACHE, cid + ".json")
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            return json.load(f)

    import cv2
    from rapidocr_onnxruntime import RapidOCR

    img = cv2.imdecode(np.fromfile(image_path, dtype=np.uint8), cv2.IMREAD_COLOR)
    h, w = img.shape[:2]
    result, _ = RapidOCR()(image_path)
    boxes = []
    for box, text, _score in result or []:
        ys = [p[1] for p in box]
        boxes.append({"x": min(p[0] for p in box), "y0": min(ys), "y1": max(ys),
                      "text": text})
    boxes.sort(key=lambda b: (b["y0"], b["x"]))
    data = {"width": w, "height": h, "boxes": boxes}
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False)
    return data


def stream_of(boxes):
    text = ""
    owner = []
    for i, box in enumerate(boxes):
        t = norm(box["text"])
        text += t
        owner.extend([i] * len(t))
    return text, owner


def region_for(target, text, owner, boxes):
    if not target or len(target) < 8:
        return None
    head = target[:28]
    pos = text.find(head)
    if pos < 0:
        import difflib
        m = difflib.SequenceMatcher(None, text, head, autojunk=False).find_longest_match(
            0, len(text), 0, len(head))
        if m.size < 18:
            return None
        pos = m.a - m.b
    start = max(0, pos)
    end = min(len(text) - 1, start + int(len(target) * 1.02))
    if owner[end] < owner[start]:
        return None
    first, last = owner[start], owner[end]
    top = max(0, int(boxes[first]["y0"]) - 6)
    bottom = min(boxes[last]["y1"] + 6, 100000)
    if bottom - top < 24:
        return None
    return top, bottom


def main():
    changed = 0
    for path in sorted(glob.glob(os.path.join(PUBLIC, "content", "*.json"))):
        if path.endswith("index.json"):
            continue
        with open(path, encoding="utf-8") as f:
            content = json.load(f)
        cid = content["id"]
        image = next((os.path.join(PUBLIC, "source", cid + ext)
                      for ext in (".jpg", ".jpeg", ".png")
                      if os.path.exists(os.path.join(PUBLIC, "source", cid + ext))), None)
        if not image:
            print("%-30s 没有原图" % cid)
            continue

        data = ocr_rows(image, cid)
        text, owner = stream_of(data["boxes"])
        rel = "source/" + os.path.basename(image)

        for q in content["questions"]:
            words = [w["w"] for ln in q["lines"] for w in ln["words"] if w.get("w")]
            target = norm(" ".join(words))
            # stem: the narrator's question line, without the "Question N:" head
            stem_line = next((ln for ln in q["lines"] if ln.get("kind") == "question"), None)
            if stem_line:
                stem = " ".join(w["w"] for w in stem_line["words"] if w.get("w"))
                stem = QUESTION_HEAD.sub("", stem).strip()
                if stem:
                    q["stem"] = stem
            span = region_for(target, text, owner, data["boxes"])
            if span is None:
                print("%-30s Q%s 找不到区域" % (cid, q["no"]))
                continue
            q["transcript"] = {
                "image": rel, "top": span[0], "bottom": span[1],
                "width": data["width"], "height": data["height"],
            }

        with open(path, "w", encoding="utf-8") as f:
            json.dump(content, f, ensure_ascii=False, separators=(",", ":"))
        changed += 1
        print("%-30s %d 段" % (cid, len(content["questions"])))
    print("updated", changed)


if __name__ == "__main__":
    main()

"""Printed rows of a transcript page, with their geometry.

add_regions.py located a question's crop by searching the page for the head of
its text, which drifts: a line the detector missed, or a box that sorts before
its own row, and the crop swallows the next question's lines. This module keeps
the boxes, groups them into printed rows, and hands the rows to a caller that
aligns the whole page against the whole exercise at once.

The page is read in two overlapping tiles (as lib_ocr.read_page does) because
RapidOCR drops a line now and then on a full page.
"""
import difflib
import json
import os
import re
import tempfile

from lib_ocr import _dedupe_label

HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "cache", "rows")


def norm(text):
    return re.sub(r"[^a-z0-9]", "", text.lower())


def _similar(a, b):
    return difflib.SequenceMatcher(a=a.lower(), b=b.lower()).ratio()


def ocr_boxes(image_path):
    """Every text box on the page as {x, y0, y1, text}, tiles merged."""
    import cv2
    import numpy as np
    from rapidocr_onnxruntime import RapidOCR

    img = cv2.imdecode(np.fromfile(image_path, dtype=np.uint8), cv2.IMREAD_COLOR)
    h, w = img.shape[:2]
    cut = int(h * 0.52)
    tiles = [(0, cut + 40), (cut - 40, h)]
    engine = RapidOCR()
    tmp = os.path.join(tempfile.gettempdir(), "la_rows_%d.jpg" % os.getpid())
    found = []
    for y0, y1 in tiles:
        cv2.imwrite(tmp, img[y0:y1, :])
        result, _ = engine(tmp)
        for box, text, _score in result or []:
            text = (text or "").strip()
            if not text:
                continue
            ys = [p[1] for p in box]
            xs = [p[0] for p in box]
            if max(ys) - min(ys) < 8:      # circled numbers, specks
                continue
            found.append({"x": round(min(xs), 1), "y0": round(min(ys) + y0, 1),
                          "y1": round(max(ys) + y0, 1), "text": text})
    try:
        os.remove(tmp)
    except OSError:
        pass

    found.sort(key=lambda b: (b["y0"], b["x"]))
    boxes = []
    for b in found:
        dup = None
        for i, p in enumerate(boxes):
            if (abs(p["y0"] - b["y0"]) <= 12 and abs(p["x"] - b["x"]) <= 40
                    and _similar(p["text"], b["text"]) > 0.8):
                dup = i
                break
        if dup is None:
            boxes.append(b)
        elif len(b["text"]) > len(boxes[dup]["text"]):
            boxes[dup] = b
    return {"width": w, "height": h, "boxes": boxes}


def page_rows(image_path, cache_key=None):
    """Printed rows: [{y0, y1, x0, text}], top to bottom. Cached per page."""
    path = None
    if cache_key:
        os.makedirs(CACHE, exist_ok=True)
        path = os.path.join(CACHE, cache_key + ".json")
        if os.path.exists(path):
            with open(path, encoding="utf-8") as f:
                data = json.load(f)
            return data["rows"], data["width"], data["height"]

    data = ocr_boxes(image_path)
    rows = []
    for b in sorted(data["boxes"], key=lambda b: (b["y0"], b["x"])):
        height = b["y1"] - b["y0"]
        row = next((r for r in rows
                    if min(r["y1"], b["y1"]) - max(r["y0"], b["y0"]) > 0.5 * height), None)
        if row is None:
            rows.append({"y0": b["y0"], "y1": b["y1"], "parts": [b]})
            continue
        row["parts"].append(b)
        row["y0"] = min(row["y0"], b["y0"])
        row["y1"] = max(row["y1"], b["y1"])
    for row in rows:
        row["parts"].sort(key=lambda p: p["x"])
        row["x0"] = min(p["x"] for p in row["parts"])
        row["text"] = _dedupe_label(" ".join(p["text"] for p in row["parts"]))
        del row["parts"]
    rows.sort(key=lambda r: r["y0"])

    if path:
        with open(path, "w", encoding="utf-8") as f:
            json.dump({"width": data["width"], "height": data["height"], "rows": rows},
                      f, ensure_ascii=False)
    return rows, data["width"], data["height"]


LABEL = re.compile(r"^\[?\s*[A-Z][A-Za-z .'\-]{0,22}\s*:")
LABEL_STRIP = re.compile(r"^\[?\s*[A-Z][A-Za-z .'\-]{0,22}\s*:\s*")


def _shares(a, b, min_len=5):
    if not a or not b:
        return False
    return difflib.SequenceMatcher(None, a, b, autojunk=False).find_longest_match(
        0, len(a), 0, len(b)).size >= min_len


def assign_rows(rows, texts, min_chars=4):
    """Which printed rows carry each question's text.

    `texts` is one string per question, in order. The whole page and the whole
    exercise are aligned once, so a question's rows are the ones its own words
    were printed on -- not "everything between two guesses".

    A row claimed by two questions (one printed line that runs from one question
    into the next) goes to the question with more of its text on it, so crops
    never overlap. Rows nobody claims but printed between a question's own rows
    are its continuation lines ("once!" on its own line) and go to it as well.

    A dialogue line the data lost on the way in (printed, but not in `texts`)
    still belongs to the question whose words it shares, so the row directly
    above a question's first row is taken too when it is a spoken line --
    labelled, or opened with the print's "[" -- and not an instruction.

    Returns {question_index: [row_index, ...]} (rows in page order).
    """
    page = ""
    owner = []
    for i, row in enumerate(rows):
        piece = norm(row["text"])
        page += piece
        owner.extend([i] * len(piece))
    target = ""
    qowner = []
    for i, text in enumerate(texts):
        piece = norm(text)
        target += piece
        qowner.extend([i] * len(piece))

    claims = {}
    if page and target:
        matcher = difflib.SequenceMatcher(None, target, page, autojunk=False)
        for a, b, size in matcher.get_matching_blocks():
            for k in range(size):
                key = (qowner[a + k], owner[b + k])
                claims[key] = claims.get(key, 0) + 1

    row_owner = {}
    for (qi, ri), count in claims.items():
        if count < min_chars:
            continue
        if ri not in row_owner or count > row_owner[ri][1]:
            row_owner[ri] = (qi, count)

    out = {}
    for ri in sorted(row_owner):
        out.setdefault(row_owner[ri][0], []).append(ri)

    for qi, ris in out.items():
        for ri in range(ris[0], ris[-1]):
            if ri not in row_owner:
                ris.append(ri)
        ris.sort()
        text = norm(texts[qi])
        first = ris[0]
        while first > 0 and (first - 1) not in row_owner:
            raw = rows[first - 1]["text"]
            if not (raw.startswith("[") or LABEL.match(raw)):
                break
            body = norm(LABEL_STRIP.sub("", raw))
            if not (_shares(body, text) or _shares(norm(raw), text)):
                break
            ris.insert(0, first - 1)
            row_owner[first - 1] = (qi, 0)
            first -= 1
    return out

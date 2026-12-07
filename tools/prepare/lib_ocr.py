"""Turn a scanned transcript page into structured rows and segments.

Two things make this hard:
  * RapidOCR drops spaces between words ("blackenthecirclenexttothebest"),
    so longer tokens are re-split with a word-frequency model.
  * At full page size the detector misses a line now and then, so the page is
    OCR'd in overlapping tiles and the rows are merged.

The transcript prints a pause marker after every question -- "(beep)
(8-second pause)" -- which is the same anchor the audio has. Splitting the
text at those markers gives one text segment per answer pause, whatever the
exercise format (announcement, play, interview).
"""
import re

import wordninja

LABEL_RE = re.compile(r"^\[?\s*([A-Z][A-Za-z .'\-]{0,22}?)\s*:\s*")
TITLE_RE = re.compile(r"^(practice|part|unit|chapter|skills?)\s*[a-z0-9]*$", re.I)
MARK_RE = re.compile(
    r"(?:\(\s*beep\s*\)|\bbeep\b)\s*\(?\s*(?:[6-9]|\d{2,})-second\s+(?:pause|music)\s*\)?", re.I)
MARK_ANY = re.compile(
    r"(?:\(\s*beep\s*\)|\bbeep\b)\s*\(?\s*\d+-second\s+(?:pause|music)\s*\)?", re.I)
QUESTION_RE = re.compile(r"^\s*Question\s*\d+\s*:", re.I)


def _respace(piece: str) -> str:
    if "'" in piece:
        return "'".join(_respace(part) for part in piece.split("'"))
    if len(piece) >= 5 and piece.isalpha():
        parts = wordninja.split(piece)
        return " ".join(parts) if len(parts) > 1 else piece
    if len(piece) >= 8 and any(c.isdigit() for c in piece):
        parts = []
        for chunk in re.findall(r"[A-Za-z]+|\d+", piece):
            if chunk.isdigit():
                parts.append(chunk)
            else:
                parts.extend(wordninja.split(chunk))
        return " ".join(parts) if len(parts) > 1 else piece
    return piece


def repair_spaces(text: str) -> str:
    out = []
    for tok in text.split():
        pieces = re.split(r"([^A-Za-z0-9']+)", tok)
        out.append("".join(_respace(piece) if piece else "" for piece in pieces))
    text = " ".join(out)
    text = re.sub(r"\b(Question)\s*(\d+)\s*:", r"\1 \2:", text)
    text = re.sub(r"([.,!?;:])(?=[A-Za-z])", r"\1 ", text)
    return re.sub(r"\s{2,}", " ", text).strip()


def _rows(lines):
    rows = []
    for x, y, text in lines:
        if rows and y - rows[-1]["y"] <= 9:
            rows[-1]["parts"].append((x, text))
        else:
            rows.append({"y": y, "parts": [(x, text)]})
    out = []
    for row in rows:
        parts = sorted(row["parts"], key=lambda p: p[0])
        out.append((parts[0][0], row["y"], _dedupe_label(" ".join(p[1] for p in parts))))
    return out


def _similar(a: str, b: str) -> float:
    import difflib

    return difflib.SequenceMatcher(a=a.lower(), b=b.lower()).ratio()


def _dedupe_label(text: str) -> str:
    """Drop a speaker label repeated at the end of a row (tile-seam artefact)."""
    m = LABEL_RE.match(text)
    if not m:
        return text
    label = m.group(1).strip()
    tail = re.search(r"\s+" + re.escape(label) + r"\s*$", text, re.I)
    return text[: tail.start()].strip() if tail else text


def read_page(image_path: str):
    """OCR in two overlapping tiles, merge rows, correct spacing."""
    import cv2
    import numpy as np
    from rapidocr_onnxruntime import RapidOCR

    img = cv2.imdecode(np.fromfile(image_path, dtype=np.uint8), cv2.IMREAD_COLOR)
    h = img.shape[0]
    cut = int(h * 0.52)
    tiles = [(0, 0, cut + 40), (cut - 40, cut - 40, h)]

    engine = RapidOCR()
    import os
    import tempfile

    tmp = os.path.join(tempfile.gettempdir(), "la_tile.jpg")
    merged = []
    for y0, _a, y1 in tiles:
        cv2.imwrite(tmp, img[y0:y1, :])
        result, _ = engine(tmp)
        for box, text, _score in result or []:
            x = min(p[0] for p in box)
            y = min(p[1] for p in box) + y0
            merged.append((x, y, repair_spaces(text)))

    merged.sort(key=lambda t: t[1])
    deduped = []
    for x, y, text in merged:
        dup = None
        for i, (px, py, ptext) in enumerate(deduped):
            if abs(py - y) <= 12 and _similar(ptext, text) > 0.8:
                dup = i
                break
        if dup is None:
            deduped.append((x, y, text))
        elif len(text) > len(deduped[dup][2]):
            deduped[dup] = (x, y, text)
    return _rows(deduped)


def blocks_from_lines(lines):
    """Group rows into (who, text) blocks; labels are the left-margin speaker names."""
    blocks = []
    current = None
    for x, _y, text in lines:
        m = LABEL_RE.match(text) if x < 110 else None
        if m and len(m.group(1).strip()) <= 22:
            who = m.group(1).strip()
            rest = text[m.end():].strip()
            current = {"who": who, "text": rest}
            blocks.append(current)
            continue
        if not blocks and TITLE_RE.match(text.strip()):
            continue
        if current is None:
            blocks.append({"who": "intro", "text": text})
            current = blocks[-1]
        else:
            current["text"] = (current["text"] + " " + text).strip()
    return [b for b in blocks if b["text"].strip()]


def clean(text: str) -> str:
    text = text.replace("[", " ").replace("]", " ")
    return re.sub(r"\s{2,}", " ", text).strip()


def gaps(lines):
    """Line gaps much wider than usual hint at a line the OCR missed."""
    ys = [y for _x, y, _t in lines]
    if len(ys) < 6:
        return []
    diffs = sorted(b - a for a, b in zip(ys, ys[1:]) if b - a > 0)
    median = diffs[len(diffs) // 2]
    return [(round(d, 1), round(median, 1)) for d in diffs if d > median * 1.6]


def segments(blocks):
    """Split the transcript at the printed pause markers.

    Returns (lines_per_segment, trailing_text) where each segment is a list of
    {"who", "text"} in order. The trailing text after the last marker is the
    closing narration ("listen again ...").
    """
    out = [[]]
    for block in blocks:
        text = clean(block["text"])
        if not text:
            continue
        parts = MARK_RE.split(text)
        if len(parts) == 1:
            text = MARK_ANY.sub(" ", text).strip()
            if text:
                out[-1].append({"who": block["who"], "text": text})
            continue
        for i, part in enumerate(parts):
            part = MARK_ANY.sub(" ", part).strip()
            if i > 0:
                out.append([])
            if part:
                out[-1].append({"who": block["who"], "text": part})
    return out

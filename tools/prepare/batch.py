"""Batch import: a folder of mp3 + transcript scans -> content JSON.

    python tools/prepare/batch.py --audio-dir <..> --images-dir <..> --book "LEW 5B"
    python tools/prepare/batch.py ... --dry     # OCR + 分段 only, no alignment

Each practice is paired by file name (5B-CH2 B.mp3 <-> 5B-CH2-practice B.jpg).
The transcript and the audio share one anchor: the printed "(beep) (8-second
pause)" after every question. Splitting the text there gives exactly one text
segment per answer pause, so the same code handles announcements, plays and
interviews.
"""
import argparse
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile

sys.path.insert(0, os.path.dirname(__file__))

from lib_align import align_lines, clip, load_model  # noqa: E402
from lib_ocr import blocks_from_lines, gaps, read_page, segments  # noqa: E402
from lib_ocr import QUESTION_RE  # noqa: E402
from lib_seg import analyse, match_beeps, windows  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "cache")


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def parse_name(stem):
    m = re.match(r"^(\d+[A-Za-z])[-\s]*(CH\s*\d+)(?:[-\s]*(.*))?$", stem, re.I)
    if not m:
        return None
    grade, unit, rest = m.group(1), m.group(2).replace(" ", ""), (m.group(3) or "").strip()
    if not rest:
        title = "Practice"
    elif len(rest) == 1:
        title = "Practice " + rest.upper()
    elif rest.lower().startswith("skills"):
        title = "Skills Time"
    else:
        title = rest.title()
    return {"grade": grade, "unit": unit.upper(), "title": title, "rest": slug(rest) or "x"}


def build_id(meta):
    return slug("%s %s %s" % (meta["book"], meta["unit"], meta["rest"]))


def norm_key(text):
    return re.sub(r"[^a-z0-9]", "", text.lower().replace("practice", ""))


def find_pairs(audio_dir, images_dir):
    mp3s = [f for f in os.listdir(audio_dir) if f.lower().endswith(".mp3")]
    jpgs = {}
    for f in os.listdir(images_dir):
        if f.lower().endswith((".jpg", ".jpeg", ".png")):
            jpgs[norm_key(os.path.splitext(f)[0])] = os.path.join(images_dir, f)
    out = []
    for f in sorted(mp3s):
        stem = os.path.splitext(f)[0]
        out.append((stem, os.path.join(audio_dir, f), jpgs.get(norm_key(stem))))
    return out


def ocr_cached(image_path):
    os.makedirs(os.path.join(CACHE, "ocr"), exist_ok=True)
    key = slug(os.path.splitext(os.path.basename(image_path))[0]) + ".json"
    path = os.path.join(CACHE, "ocr", key)
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            return [tuple(x) for x in json.load(f)]
    lines = read_page(image_path)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(lines, f, ensure_ascii=False)
    return lines


def analyse_practice(stem, audio_path, image_path):
    lines = ocr_cached(image_path)
    blocks = blocks_from_lines(lines)
    segs = segments(blocks)
    flags = []
    wide = gaps(lines)
    if wide:
        flags.append("行距异常 %s（可能漏行）" % wide[:2])

    wav = os.path.join(tempfile.gettempdir(), "la_" + slug(stem) + ".wav")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", audio_path,
                    "-ac", "1", "-ar", "16000", wav], check=True)
    info = analyse(wav)
    return {"lines": lines, "blocks": blocks, "segments": segs,
            "info": info, "wav": wav, "flags": flags}


def build_one(model, stem, audio, image, meta, out_dir):
    found = analyse_practice(stem, audio, image)
    info, segs = found["info"], found["segments"]
    flags = found["flags"]

    long_pauses = info["long"]
    # the text after the last pause is the closing narration
    if len(segs) != len(long_pauses) + 1:
        raise RuntimeError("印刷标记 %d 个 / 音频停顿 %d 个，对不上"
                           % (len(segs) - 1, len(long_pauses)))

    wins = match_beeps(info, windows(info, len(long_pauses)))
    questions = []
    with tempfile.TemporaryDirectory() as tmp:
        for i, (seg, win) in enumerate(zip(segs, wins)):
            lines = [("narrator" if ln["who"] == "intro" else ln["who"],
                      "question" if QUESTION_RE.match(ln["text"]) else "speech",
                      ln["text"]) for ln in seg if ln["text"].strip()]
            if not lines:
                flags.append("第 %d 段没有文字" % (i + 1))
                continue
            start = win["from"] if win["from"] is not None else 0.0
            off = max(0.0, start - 0.2)
            cut = clip(found["wav"], off, win["to"], os.path.join(tmp, "w.wav"))
            aligned = align_lines(model, cut, off, lines)
            if aligned is None:
                raise RuntimeError("第 %d 段对齐失败" % (i + 1))

            if i == 0:
                content_words = [w for ln, orig in zip(aligned, seg)
                                 if orig["who"] != "intro"
                                 for w in ln["words"] if "s" in w]
                all_words = [w for ln in aligned for w in ln["words"] if "s" in w]
                anchor = content_words or all_words
                if not anchor:
                    raise RuntimeError("第 1 段没有对齐到任何词")
                start = max(0.0, round(anchor[0]["s"] - 0.15, 2))
                win["from"] = start

            kept = [ln for ln, orig in zip(aligned, seg)
                    if i > 0 or orig["who"] != "intro"]
            if not kept:
                kept = aligned
            questions.append({
                "no": i + 1,
                "from": round(win["from"], 2),
                "to": round(win["to"], 2),
                "beep": win["beep"],
                "lines": kept,
            })

    content = {
        "id": build_id(meta),
        "book": meta["book"],
        "unit": meta["unit"],
        "title": meta["title"],
        "subtitle": "",
        "audio": "audio/%s.mp3" % build_id(meta),
        "duration": round(info["duration"], 2),
        "questions": questions,
    }
    os.makedirs(os.path.join(out_dir, "audio"), exist_ok=True)
    os.makedirs(os.path.join(out_dir, "content"), exist_ok=True)
    shutil.copyfile(audio, os.path.join(out_dir, "audio/%s.mp3" % content["id"]))
    with open(os.path.join(out_dir, "content/%s.json" % content["id"]), "w",
              encoding="utf-8") as f:
        json.dump(content, f, ensure_ascii=False, separators=(",", ":"))
    for line in kept:
        for w in line["words"]:
            w.pop("contains_intro", None)
    return content, flags

def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--audio-dir", required=True)
    ap.add_argument("--images-dir", required=True)
    ap.add_argument("--book", required=True)
    ap.add_argument("--out", default=os.path.join(ROOT, "public"))
    ap.add_argument("--only", default="")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--dry", action="store_true")
    args = ap.parse_args()

    pairs = find_pairs(args.audio_dir, args.images_dir)
    if args.only:
        pairs = [p for p in pairs if args.only.lower() in p[0].lower()]
    if args.limit:
        pairs = pairs[: args.limit]

    model = None if args.dry else load_model()
    index, report = [], []

    for stem, audio, image in pairs:
        meta = parse_name(stem)
        entry = {"stem": stem}
        if not meta or not image:
            entry["status"] = "跳过：没有配对的原图" if image is None else "跳过：文件名不认识"
            report.append(entry)
            print("%-24s %s" % (stem, entry["status"]), flush=True)
            continue
        meta["book"] = args.book
        try:
            if args.dry:
                found = analyse_practice(stem, audio, image)
                entry["status"] = "ok"
                entry["segments"] = len(found["segments"]) - 1
                entry["pauses"] = len(found["info"]["long"])
                entry["flags"] = found["flags"]
                print("%-24s 文本段 %d / 停顿 %d  %s"
                      % (stem, entry["segments"], entry["pauses"],
                         " ".join(found["flags"]) or "—"), flush=True)
            else:
                content, flags = build_one(model, stem, audio, image, meta, args.out)
                entry.update({"status": "ok", "id": content["id"],
                              "questions": len(content["questions"]), "flags": flags})
                index.append({
                    "id": content["id"], "book": content["book"], "unit": content["unit"],
                    "title": content["title"], "subtitle": content["subtitle"],
                    "questionCount": len(content["questions"]),
                    "duration": content["duration"], "audio": content["audio"],
                })
                print("%-24s ok  %d 题  %s" % (stem, len(content["questions"]),
                                              " ".join(flags) or "—"), flush=True)
        except Exception as exc:  # noqa: BLE001
            entry["status"] = "失败：%s" % exc
            print("%-24s 失败：%s" % (stem, exc), flush=True)
        report.append(entry)

    if index:
        path = os.path.join(args.out, "content", "index.json")
        merged = {}
        if os.path.exists(path):
            with open(path, encoding="utf-8") as f:
                for entry in json.load(f):
                    merged[entry["id"]] = entry
        for entry in index:
            merged[entry["id"]] = entry
        with open(path, "w", encoding="utf-8") as f:
            json.dump(sorted(merged.values(),
                             key=lambda e: (e["book"], e["unit"], e["title"])),
                      f, ensure_ascii=False, indent=2)
    with open(os.path.join(HERE, "report.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print("\n%d ok / %d" % (sum(1 for r in report if r["status"] == "ok"), len(report)))


if __name__ == "__main__":
    main()

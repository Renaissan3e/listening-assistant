"""Batch import: a folder of mp3 + transcript scans -> content JSON.

    python tools/prepare/batch.py --audio-dir <..> --images-dir <..> --book "LEW 5B"
    python tools/prepare/batch.py ... --drafts   # 只生成可校对的草稿，不对齐
    python tools/prepare/batch.py ... --dry      # 只检查分段数量

Corrections live in tools/prepare/fixes/<stem>.txt (see fixes.py); when one
exists the importer uses it instead of the OCR result, so a bad page is fixed by
editing text, not code.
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

import fixes  # noqa: E402
from lib_align import align_lines, clip, load_model  # noqa: E402
from lib_covers import covers_for_question  # noqa: E402
from lib_ocr import QUESTION_RE, blocks_from_lines, gaps, read_page, segments  # noqa: E402
from lib_seg import analyse, match_beeps, windows  # noqa: E402

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
HERE = os.path.dirname(os.path.abspath(__file__))
CACHE = os.path.join(HERE, "cache")


def slug(text):
    return re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")


def parse_name(stem):
    """Understand the three naming styles in the library."""
    s = stem.strip()

    m = re.match(r"^(\d+[A-Za-z])[-\s]*(CH\s*\d+)(?:[-\s]*(.*))?$", s, re.I)
    if m:
        grade, unit, rest = m.group(1), m.group(2).replace(" ", ""), (m.group(3) or "").strip()
    else:
        m = re.match(r"^(?:Listening\s+)?CH\s*(\d+)\s*[-\s]*(Practice\s*\d+|Skills?\s*Time|[A-D])$", s, re.I)
        if m:
            grade, unit, rest = "", "CH" + m.group(1), m.group(2).strip()
        else:
            m = re.match(r"^Chapter\s*(\d+)\s*[-\s_]*(.*)$", s, re.I)
            if not m:
                return None
            grade, unit, rest = "", "CH" + m.group(1), m.group(2).strip()

    if not rest:
        title = "Practice"
    elif len(rest) == 1:
        title = "Practice " + rest.upper()
    elif rest.lower().startswith("skills"):
        title = "Skills Time"
    else:
        title = rest.title()
    return {"grade": grade, "unit": unit.upper(), "title": title,
            "rest": slug(rest) or "x"}


def build_id(meta):
    return slug("%s %s %s" % (meta["book"], meta["unit"], meta["rest"]))


def norm_key(text):
    """Pair audio and image names across "5B-CH2 B" / "Chapter6-A" / "Listening CH6-Practice 1"."""
    t = text.lower()
    for word in ("listening", "practice", "chapter"):
        t = t.replace(word, "" if word != "chapter" else "ch")
    t = re.sub(r"^\s*\d+[ab][-\s_]*", "", t)   # drop the grade prefix: 5a-, 5b-
    return re.sub(r"[^a-z0-9]", "", t)


def find_pairs(audio_dir, images_dir):
    mp3s = [f for f in os.listdir(audio_dir) if f.lower().endswith(".mp3")]
    jpgs = {}
    for f in os.listdir(images_dir):
        if f.lower().endswith((".jpg", ".jpeg", ".png")):
            jpgs[norm_key(os.path.splitext(f)[0])] = os.path.join(images_dir, f)
    return [(os.path.splitext(f)[0], os.path.join(audio_dir, f),
             jpgs.get(norm_key(os.path.splitext(f)[0]))) for f in sorted(mp3s)]


def ocr_cached(image_path):
    os.makedirs(os.path.join(CACHE, "ocr"), exist_ok=True)
    # books share page names ("5B-CH3-skills time.jpg"), so the folder is part of the key
    key = "%s__%s.json" % (slug(os.path.basename(os.path.dirname(image_path))),
                           slug(os.path.splitext(os.path.basename(image_path))[0]))
    path = os.path.join(CACHE, "ocr", key)
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            return [tuple(x) for x in json.load(f)]
    lines = read_page(image_path)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(lines, f, ensure_ascii=False)
    return lines


def audio_info(audio_path, stem):
    wav = os.path.join(tempfile.gettempdir(), "la_" + slug(stem) + ".wav")
    subprocess.run(["ffmpeg", "-v", "error", "-y", "-i", audio_path,
                    "-ac", "1", "-ar", "16000", wav], check=True)
    return wav, analyse(wav)


def from_ocr(image_path, stem):
    lines = ocr_cached(image_path)
    blocks = blocks_from_lines(lines)
    segs = segments(blocks)
    flags = []
    wide = gaps(lines)
    if wide:
        flags.append("行距异常 %s（可能漏行）" % wide[:2])
    return {"segments": segs, "intro": "", "flags": flags}


def build_one(model, stem, audio, image, meta, out_dir, progress=None, fix_key=None, content_id=None):
    cid = content_id or build_id(meta)
    key = fix_key or cid
    fix = fixes.load(key)
    wav, info = audio_info(audio, stem)
    pauses = info["long"]
    if progress:
        progress("音频分析完成：%d 个停顿" % len(pauses))

    if fix:
        segs = fix["segments"]
        intro = fix["intro"]
        flags = ["使用校对稿"]
    else:
        found = from_ocr(image, stem)
        ocr_segs = found["segments"]
        if len(ocr_segs) != len(pauses) + 1:
            raise RuntimeError("印刷标记 %d 个 / 音频停顿 %d 个，对不上"
                               % (len(ocr_segs) - 1, len(pauses)))
        segs = ocr_segs[:-1]
        intro = ""
        flags = found["flags"]
        if progress:
            progress("识别原文：%d 段" % len(segs))

    if len(segs) != len(pauses):
        raise RuntimeError("校对稿 %d 段 / 音频停顿 %d 个，对不上"
                           % (len(segs), len(pauses)))

    wins = match_beeps(info, windows(info, len(pauses)))
    questions = []
    with tempfile.TemporaryDirectory() as tmp:
        for i, (seg, win) in enumerate(zip(segs, wins)):
            spoken = ([{"who": "intro", "text": intro}] if (i == 0 and intro) else []) + seg
            block = [(ln["who"], "question" if QUESTION_RE.match(ln["text"]) else "speech",
                      ln["text"]) for ln in spoken if ln.get("text", "").strip()]
            if not block:
                flags.append("第 %d 段没有文字" % (i + 1))
                continue

            start = win["from"] if win["from"] is not None else 0.0
            off = max(0.0, start - 0.2)
            cut = clip(wav, off, win["to"], os.path.join(tmp, "w.wav"))
            aligned = align_lines(model, cut, off, block)
            if aligned is None:
                raise RuntimeError("第 %d 段对齐失败" % (i + 1))
            if progress:
                progress("对齐 %d/%d 段" % (i + 1, len(segs)))

            if i == 0:
                anchor = [w for ln, orig in zip(aligned, spoken)
                          if orig["who"] != "intro" for w in ln["words"] if "s" in w]
                if not anchor:
                    anchor = [w for ln in aligned for w in ln["words"] if "s" in w]
                if not anchor:
                    raise RuntimeError("第 1 段没有对齐到任何词")
                win["from"] = max(0.0, round(anchor[0]["s"] - 0.15, 2))

            kept = [ln for ln, orig in zip(aligned, spoken)
                    if i > 0 or orig["who"] != "intro"]
            if not kept:
                kept = aligned
            question = {
                "no": i + 1,
                "from": round(win["from"], 2),
                "to": round(win["to"], 2),
                "beep": win["beep"],
                "lines": kept,
            }
            covers = covers_for_question(cid, [t for _who, _kind, t in block], len(segs))
            if covers:
                question["covers"] = covers
            questions.append(question)

    content = {
        "id": cid,
        "book": meta["book"],
        "unit": meta["unit"],
        "title": meta["title"],
        "subtitle": "",
        "audio": "audio/%s.mp3" % cid,
        "rest": meta.get("rest", ""),
        "duration": round(info["duration"], 2),
        "questions": questions,
    }
    os.makedirs(os.path.join(out_dir, "audio"), exist_ok=True)
    os.makedirs(os.path.join(out_dir, "content"), exist_ok=True)
    shutil.copyfile(audio, os.path.join(out_dir, "audio/%s.mp3" % content["id"]))
    with open(os.path.join(out_dir, "content/%s.json" % content["id"]), "w",
              encoding="utf-8") as f:
        json.dump(content, f, ensure_ascii=False, separators=(",", ":"))
    return content, flags


def write_draft(stem, image, meta):
    key = build_id(meta)
    found = from_ocr(image, stem)
    segs = found["segments"]
    intro_lines = []
    if segs:
        intro_lines = [ln for ln in segs[0] if ln["who"] == "intro"]
        segs = [([ln for ln in s if ln["who"] != "intro"] or s) for s in segs]
        segs = segs[:-1]  # drop the closing narration
    intro = " ".join(ln["text"] for ln in intro_lines).strip()
    text = fixes.dump(key, "%s %s %s" % (meta["book"], meta["unit"], meta["title"]),
                      intro, segs)
    fixes.write(key, text)
    return text


def merge_index(out_dir, index):
    path = os.path.join(out_dir, "content", "index.json")
    merged = {}
    if os.path.exists(path):
        with open(path, encoding="utf-8") as f:
            for entry in json.load(f):
                merged[entry["id"]] = entry
    for entry in index:
        merged[entry["id"]] = entry
    with open(path, "w", encoding="utf-8") as f:
        json.dump(sorted(merged.values(), key=lambda e: (e["book"], e["unit"], e["title"])),
                  f, ensure_ascii=False, indent=2)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--audio-dir", required=True)
    ap.add_argument("--images-dir", required=True)
    ap.add_argument("--book", required=True)
    ap.add_argument("--out", default=os.path.join(ROOT, "public"))
    ap.add_argument("--only", default="")
    ap.add_argument("--limit", type=int, default=0)
    ap.add_argument("--dry", action="store_true")
    ap.add_argument("--drafts", action="store_true", help="生成可校对的草稿")
    args = ap.parse_args()

    pairs = find_pairs(args.audio_dir, args.images_dir)
    if args.only:
        pairs = [p for p in pairs if args.only.lower() in p[0].lower()]
    if args.limit:
        pairs = pairs[: args.limit]

    model = None if (args.dry or args.drafts) else load_model()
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
            if args.drafts:
                write_draft(stem, image, meta)
                entry["status"] = "draft"
                print("%-24s 草稿已写入 fixes/" % stem, flush=True)
            elif args.dry:
                found = from_ocr(image, stem)
                _, info = audio_info(audio, stem)
                entry.update({"status": "ok", "segments": len(found["segments"]) - 1,
                              "pauses": len(info["long"]), "flags": found["flags"]})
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
                print("%-24s ok  %d 段  %s" % (stem, len(content["questions"]),
                                              " ".join(flags) or "—"), flush=True)
        except Exception as exc:  # noqa: BLE001
            entry["status"] = "失败：%s" % exc
            print("%-24s 失败：%s" % (stem, exc), flush=True)
        report.append(entry)

    if index:
        merge_index(args.out, index)
    with open(os.path.join(HERE, "report.json"), "w", encoding="utf-8") as f:
        json.dump(report, f, ensure_ascii=False, indent=2)
    print("\n%d ok / %d" % (sum(1 for r in report if r["status"] in ("ok", "draft")),
                           len(report)))


if __name__ == "__main__":
    main()

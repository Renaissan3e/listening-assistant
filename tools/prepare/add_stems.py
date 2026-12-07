"""Fill in the question stems that the page prints but the data lost.

A stem is the printed question line ("Question 3: What does Kitty want to do?").
Most of them are already in the data, because the narrator reads them and the
alignment kept the line. Some were dropped on the way in (a speaker label glued
to "Question N:" is enough to lose the line), and for those the printed row is
still on public/source/<id>.jpg, so it is read back from there.

Options printed under a question ("a like  b bacon  c fried  d sweets") are split
into `options` -- but only when all four letters are there. A row where the
letters are missing stays one string and is left for a human (see
stem_checklist.py).

Exercises whose page prints no questions at all (interviews, dialogues, plays)
get nothing invented: no printed question, no stem.

An answer pause that covers several printed questions ("answer Questions 1 and
2") is recorded as `covers` on the data question, so the 讲评 page can show the
printed numbers instead of its own count.

    python tools/prepare/add_stems.py --dry
    python tools/prepare/add_stems.py --only leap-5a-ch7-practice-1
"""
import argparse
import glob
import json
import os
import re
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)

from lib_covers import covers_for_question, question_texts  # noqa: E402
from lib_ocr import repair_spaces  # noqa: E402
from lib_rows import assign_rows, norm, page_rows  # noqa: E402

PUBLIC = os.path.join(ROOT, "public")

# "(beep)", "(8-second pause)", "40-second music": everything from here on is
# the recording's instruction, not the question.
CUT = re.compile(r"(?:\(\s*beep\s*\)|\bbeep\b|\(\s*\d+\s*-\s*second\s+(?:pause|music)\s*\))",
                 re.I)
OPTION_MARK = re.compile(r"(?:(?<=\s)|^)([a-dA-D])[.)]?\s+")
REPEAT = re.compile(r"\(\s*Repeat[^)]*\)", re.I)


def question_text(question):
    return " ".join(w["w"] for ln in question["lines"] for w in ln["words"] if w.get("w"))


def page_stem(rows, ris, no):
    """The printed question line for question `no`, or None when the page has none."""
    text = " ".join(repair_spaces(rows[ri]["text"]) for ri in ris)
    head = re.search(r"question\s*%d\s*:" % no, text, re.I)
    if not head:
        return None
    text = text[head.end():]
    cut = CUT.search(text)
    if cut:
        text = text[:cut.start()]
    text = REPEAT.sub(" ", text)
    return re.sub(r"\s{2,}", " ", text).strip()


def split_options(text):
    """Split "stem a x b y c z d w" into (stem, [x, y, z, w]); None if not all four."""
    marks = [(m.start(), m.end(), m.group(1).lower()) for m in OPTION_MARK.finditer(text)]
    for i, (start, end, letter) in enumerate(marks):
        if letter != "a":
            continue
        chain = [(start, end, "a")]
        for s2, e2, l2 in marks[i + 1:]:
            if l2 == "bcd"[len(chain) - 1]:
                chain.append((s2, e2, l2))
        if [c[2] for c in chain] != ["a", "b", "c", "d"]:
            continue
        stem = text[:chain[0][0]].strip()
        options = []
        for k, (_s, e2, _l) in enumerate(chain):
            stop = chain[k + 1][0] if k + 1 < len(chain) else len(text)
            options.append(text[e2:stop].strip())
        if stem and all(options):
            return stem, options
    return None


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true")
    ap.add_argument("--only", default="", help="只处理内容 id 里带这个字符串的练习")
    args = ap.parse_args()

    added = 0
    options_set = 0
    covered = 0
    for path in sorted(glob.glob(os.path.join(PUBLIC, "content", "*.json"))):
        if path.endswith("index.json"):
            continue
        if args.only and args.only not in path:
            continue
        with open(path, encoding="utf-8") as f:
            content = json.load(f)
        cid = content["id"]
        image = next((os.path.join(PUBLIC, "source", cid + ext)
                      for ext in (".jpg", ".jpeg", ".png")
                      if os.path.exists(os.path.join(PUBLIC, "source", cid + ext))), None)
        if not image:
            print("%-28s 没有原图" % cid, flush=True)
            continue

        rows, _w, _h = page_rows(image, cid)
        owned = assign_rows(rows, [question_text(q) for q in content["questions"]])
        notes = []
        for qi, q in enumerate(content["questions"]):
            covers = covers_for_question(cid, question_texts(q), len(content["questions"]))
            if covers and q.get("covers") != covers:
                q["covers"] = covers
                covered += 1
                notes.append("Q%s 覆盖印刷第 %s 题" % (q["no"], covers))
            ris = owned.get(qi)
            if not ris:
                continue
            printed = page_stem(rows, ris, q["no"])
            if printed is None:
                continue
            split = split_options(printed)
            if split is None and q.get("stem"):
                # the printed row lost a letter, but the stored line still has all four
                split = split_options(q["stem"])
            if split:
                stem, options = split
                if not q.get("stem"):
                    q["stem"], q["options"] = stem, options
                    added += 1
                    options_set += 1
                    notes.append("Q%s 补题干+选项 %r" % (q["no"], stem))
                elif split_options(q["stem"]):
                    q["stem"], q["options"] = stem, options
                    options_set += 1
                    notes.append("Q%s 拆出选项 %r" % (q["no"], options))
                continue
            if not q.get("stem") and printed:
                q["stem"] = printed
                added += 1
                notes.append("Q%s 补题干 %r" % (q["no"], printed))
        if notes:
            print("%-28s %s" % (cid, "；".join(notes)), flush=True)
        if not args.dry:
            with open(path, "w", encoding="utf-8") as f:
                json.dump(content, f, ensure_ascii=False, separators=(",", ":"))

    print("\n补题干 %d 题，拆出选项 %d 题，标出覆盖的印刷题号 %d 题" % (added, options_set, covered))


if __name__ == "__main__":
    main()

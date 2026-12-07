"""Temp: per-question answer-pause check (printed annotation vs data vs audio).

For every question whose `to - beep` is not ~8 s (and, with --all, every question):

  * printed: the "(N-second pause)" / "(N-second music)" annotation printed on
    the page for that question (rows assigned to the question + the rows printed
    between it and the next question),
  * data: to - beep,
  * audio: where speech really stops before the beep, whether anything is loud
    inside the pause, and where speech picks up again.

    python tools/prepare/tmp_pause_check.py
    python tools/prepare/tmp_pause_check.py --all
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

import batch  # noqa: E402
from lib_rows import assign_rows, page_rows  # noqa: E402
from lib_seg import FRAME_SEC, load_wav  # noqa: E402

PUBLIC = os.path.join(ROOT, "public")
SILENCE = 0.02
PAUSE = re.compile(r"\(?\s*(\d+)\s*-\s*second\s*(pause|music)\s*\)?", re.I)
NARRATOR = re.compile(r"(\d+)\s*seconds?", re.I)


def frames(wav):
    import numpy as np

    sr, x = load_wav(wav)
    win = int(FRAME_SEC * sr)
    n = len(x) // win
    return np.sqrt((x[: n * win].reshape(n, win) ** 2).mean(axis=1))


def qtext(q):
    return " ".join(w["w"] for ln in q["lines"] for w in ln["words"] if w.get("w"))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--all", action="store_true")
    ap.add_argument("--only", default="")
    args = ap.parse_args()

    paths = [p for p in sorted(glob.glob(os.path.join(PUBLIC, "content", "*.json")))
             if not p.endswith("index.json")]
    if args.only:
        paths = [p for p in paths if args.only in p]

    for path in paths:
        with open(path, encoding="utf-8") as f:
            content = json.load(f)
        cid = content["id"]
        audio = os.path.join(PUBLIC, "audio", cid + ".mp3")
        if not os.path.exists(audio):
            continue
        questions = content["questions"]
        picked = [q for q in questions if args.all or not 7.5 <= q["to"] - q["beep"] <= 8.6]
        if not picked:
            continue

        image = os.path.join(PUBLIC, "source", cid + ".jpg")
        rows, _w, _h = page_rows(image, cid)
        owned = assign_rows(rows, [qtext(q) for q in questions])

        wav, info = batch.audio_info(audio, cid)
        rms = frames(wav)
        os.remove(wav)
        tones = info["beeps"]

        print("\n=== %s ===" % cid)
        for q in picked:
            idx = questions.index(q)
            gap = q["to"] - q["beep"]
            ris = owned.get(idx, [])
            # rows of this question plus every unowned row until the next question's rows
            stop = None
            for j in range(idx + 1, len(questions)):
                if owned.get(j):
                    stop = owned[j][0]
                    break
            span = list(ris)
            if ris:
                last = ris[-1]
                end = stop if stop is not None else len(rows)
                for ri in range(last + 1, end):
                    if ri not in {r for jj in owned.values() for r in jj}:
                        span.append(ri)
            printed = " | ".join(rows[ri]["text"] for ri in span)
            annot = [m.group(0) for m in PAUSE.finditer(printed)]
            narr = [m.group(0) for ln in q["lines"] if ln.get("who") == "Narrator"
                    for m in NARRATOR.finditer(" ".join(w["w"] for w in ln["words"]))]

            b = int(q["beep"] / FRAME_SEC)
            t = int(q["to"] / FRAME_SEC)
            # last loud frame before the beep
            e = b
            while e > 0 and rms[e - 1] <= SILENCE:
                e -= 1
            speech_end = e * FRAME_SEC
            # first loud frame after the beep
            s = b
            while s < len(rms) and rms[s] <= SILENCE:
                s += 1
            speech_start = s * FRAME_SEC
            inside = rms[b + 3:t]
            loud = int((inside > SILENCE).sum()) if len(inside) else 0
            # the 1 kHz tone that ends the question
            tone = next(((s, e) for s, e in tones if q["beep"] - 1.5 <= e <= q["beep"] + 0.3), None)
            last_word = max((w["e"] for ln in q["lines"] for w in ln["words"] if w.get("e") is not None),
                            default=None)
            gap_frames = 0
            if tone and last_word is not None:
                a0, a1 = int(last_word / FRAME_SEC), int(tone[0] / FRAME_SEC)
                gap_frames = int((rms[a0:a1] > SILENCE).sum()) if a1 > a0 else 0
            print("Q%s  from %.2f  beep %.2f  to %.2f  to-beep %.2f" %
                  (q["no"], q["from"], q["beep"], q["to"], gap))
            print("   印刷标注: %s" % (annot or "（这一题的行里没有）"))
            print("   播报里的秒数: %s" % (narr or "（无）"))
            print("   音频: beep 前最后有声 %.2f（距 beep %.2f 秒）；beep 后第一个有声 %.2f"
                  "（距 to %+.2f 秒）；留白内有声帧 %d/%d；实测静音 %.2f 秒"
                  % (speech_end, q["beep"] - speech_end, speech_start,
                     speech_start - q["to"], loud, len(inside), speech_start - speech_end))
            print("   提示音 %s；最后一个词的结束时间 %s；词尾到提示音之间有声的帧 %d"
                  % ("%.2f-%.2f" % tone if tone else "（没找到）",
                     "%.2f" % last_word if last_word is not None else "（无）", gap_frames))
            print("   这一题印的行: %s" % printed[:400])


if __name__ == "__main__":
    main()

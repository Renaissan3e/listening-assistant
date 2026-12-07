"""Check the content data against the audio and the printed page.

For every practice and every question:

  * the segment still starts on speech (nothing swallowed at the head),
  * `beep` is before `to`, and `to - beep` is the answer pause (about 8 s in this
    series; longer where the recording itself pauses longer),
  * the answer pause is silent, i.e. `beep` really is where the pause starts,
  * no word timing reaches into the pause,
  * transcript crops do not overlap and stay inside the page.

`--compare` also reads the version committed at HEAD (or any revision) and
prints the before/after counts.

    python tools/prepare/verify_data.py
    python tools/prepare/verify_data.py --compare
"""
import argparse
import glob
import json
import os
import re
import subprocess
import sys

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)

import batch  # noqa: E402
from lib_seg import FRAME_SEC, load_wav  # noqa: E402

PUBLIC = os.path.join(ROOT, "public")
SILENCE = 0.02


def frames(wav):
    import numpy as np

    sr, x = load_wav(wav)
    win = int(FRAME_SEC * sr)
    n = len(x) // win
    return np.sqrt((x[: n * win].reshape(n, win) ** 2).mean(axis=1))


def loud(rms, start, end, threshold=SILENCE):
    a, b = int(start / FRAME_SEC), int(end / FRAME_SEC)
    return rms[max(0, a):max(0, b)]


def printed_pauses(cid):
    """Pause lengths printed on the page ("(15-second pause)"), for the report."""
    image = next((os.path.join(PUBLIC, "source", cid + ext)
                  for ext in (".jpg", ".jpeg", ".png")
                  if os.path.exists(os.path.join(PUBLIC, "source", cid + ext))), None)
    if not image:
        return set()
    from lib_rows import page_rows

    rows, _w, _h = page_rows(image, cid)
    text = " ".join(r["text"] for r in rows)
    return {int(m.group(1)) for m in
            re.finditer(r"(\d+)\s*-\s*second\s*(?:pause|music)", text, re.I)}


def check_content(content, rms, problems, notes):
    cid = content["id"]
    printed = printed_pauses(cid)
    questions = content["questions"]
    covered = {}
    for i, q in enumerate(questions):
        no, start, end, beep = q["no"], q["from"], q["to"], q["beep"]
        covers = q.get("covers")
        if covers is not None:
            if not (isinstance(covers, list) and covers
                    and all(isinstance(n, int) for n in covers)):
                problems.append("%s Q%s covers 不是正整数数组：%r" % (cid, no, covers))
            elif covers != sorted(set(covers)) or covers[0] < 1:
                problems.append("%s Q%s covers 不是升序、不重复的正整数：%r"
                                % (cid, no, covers))
            else:
                for n in covers:
                    if n in covered:
                        problems.append("%s Q%s 和 Q%s 都覆盖印刷第 %d 题"
                                        % (cid, no, covered[n], n))
                    covered[n] = no
        if not beep < end:
            problems.append("%s Q%s beep %.2f 不早于 to %.2f" % (cid, no, beep, end))
        gap = end - beep
        if not 7.5 <= gap <= 8.6:
            match = next((p for p in printed if abs(gap - p) <= 0.9), None)
            if match is None:
                problems.append("%s Q%s to-beep = %.2f 秒，页面上也没有对应的停顿"
                                % (cid, no, gap))
            else:
                notes.append("%s Q%s 留白 %.2f 秒（印刷写的是 %d-second pause）"
                             % (cid, no, gap, match))
        head = loud(rms, start, start + 1.0)
        if not (head > SILENCE).any():
            problems.append("%s Q%s 开头 1 秒内没有语音" % (cid, no))
        pause = loud(rms, beep + 0.1, end - 0.05)
        if len(pause) and (pause > SILENCE).mean() > 0.05:
            problems.append("%s Q%s beep 之后不是静音（%.0f%% 的帧有声）"
                            % (cid, no, 100 * (pause > SILENCE).mean()))
        for ln in q["lines"]:
            for w in ln["words"]:
                if "s" in w and (w["s"] >= beep - 0.02 or w["e"] > beep + 0.05):
                    problems.append("%s Q%s 词 %r 落在留白里 (%.2f-%.2f, beep %.2f)"
                                    % (cid, no, w["w"], w["s"], w["e"], beep))
        shot = q.get("transcript")
        if shot:
            if not 0 <= shot["top"] < shot["bottom"] <= shot["height"]:
                problems.append("%s Q%s 裁切框越界 %s-%s" % (cid, no, shot["top"], shot["bottom"]))
            nxt = questions[i + 1].get("transcript") if i + 1 < len(questions) else None
            if nxt and shot["bottom"] > nxt["top"]:
                problems.append("%s Q%s 与 Q%s 的裁切框重叠 (%s > %s)"
                                % (cid, no, questions[i + 1]["no"], shot["bottom"], nxt["top"]))


def counts(content):
    questions = content["questions"]
    return {
        "questions": len(questions),
        "stem": sum(1 for q in questions if q.get("stem")),
        "options": sum(1 for q in questions if q.get("options")),
        "covers": sum(1 for q in questions if q.get("covers")),
        "crop": sum(1 for q in questions if q.get("transcript")),
        "beep_is_to": sum(1 for q in questions if abs(q["beep"] - q["to"]) < 0.01),
        "words_in_pause": sum(1 for q in questions for ln in q["lines"] for w in ln["words"]
                              if "s" in w and (w["s"] >= q["beep"] - 0.02 or w["e"] > q["beep"] + 0.05)),
        "overlapping_crops": sum(
            1 for a, b in zip(questions, questions[1:])
            if a.get("transcript") and b.get("transcript")
            and a["transcript"]["bottom"] > b["transcript"]["top"]),
    }


def head_version(path, rev):
    rel = os.path.relpath(path, ROOT).replace("\\", "/")
    out = subprocess.run(["git", "show", "%s:%s" % (rev, rel)], cwd=ROOT,
                         capture_output=True, text=True, encoding="utf-8")
    if out.returncode != 0:
        return None
    return json.loads(out.stdout)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--compare", action="store_true", help="和 git 里的旧版本对比")
    ap.add_argument("--rev", default="HEAD")
    ap.add_argument("--only", default="")
    args = ap.parse_args()

    paths = [p for p in sorted(glob.glob(os.path.join(PUBLIC, "content", "*.json")))
             if not p.endswith("index.json")]
    if args.only:
        paths = [p for p in paths if args.only in p]

    problems = []
    notes = []
    totals = {}
    before = {}
    for path in paths:
        with open(path, encoding="utf-8") as f:
            content = json.load(f)
        cid = content["id"]
        audio = os.path.join(PUBLIC, "audio", cid + ".mp3")
        if os.path.exists(audio):
            wav, _info = batch.audio_info(audio, cid)
            rms = frames(wav)
            os.remove(wav)
            check_content(content, rms, problems, notes)
        else:
            problems.append("%s 没有音频，只检查了 JSON" % cid)
        for key, value in counts(content).items():
            totals[key] = totals.get(key, 0) + value
        if args.compare:
            old = head_version(path, args.rev)
            if old:
                for key, value in counts(old).items():
                    before[key] = before.get(key, 0) + value

    print("练习 %d 条" % len(paths))
    if args.compare and before:
        print("\n%-20s %10s %10s" % ("统计", args.rev, "现在"))
        for key in ("questions", "stem", "options", "covers", "crop", "beep_is_to",
                    "words_in_pause", "overlapping_crops"):
            print("%-20s %10d %10d" % (key, before.get(key, 0), totals.get(key, 0)))
    else:
        print("题 %d，题干 %d，选项 %d，覆盖印刷题号 %d，截图 %d，beep=to %d，留白里的词 %d，重叠的框 %d"
              % (totals.get("questions", 0), totals.get("stem", 0), totals.get("options", 0),
                 totals.get("covers", 0), totals.get("crop", 0), totals.get("beep_is_to", 0),
                 totals.get("words_in_pause", 0), totals.get("overlapping_crops", 0)))

    print("\n留白不是 8 秒、但和印刷一致的段：%d" % len(notes))
    for line in notes:
        print("  " + line)
    print("\n问题：%d" % len(problems))
    for line in problems:
        print("  " + line)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())

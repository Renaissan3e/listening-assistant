"""Recompute every question's `beep` from the audio, and pull word timings out
of the answer pause.

Two data bugs this fixes:

  * `beep` used to be the *end* of the answer pause (it was searched for around
    `to`), so 讲评 played 8 s of silence after every question. The beep is the
    start of the pause: "question ... beep, then the pause".
  * The alignment clip used to run to `to`, so whisper parked the last words of a
    question at the very end of the clip -- 8-10 s after they are spoken. Those
    questions are re-aligned on a clip that stops where the beep starts.

Cut points (`from` / `to`) and the audio files are not touched.

    python tools/prepare/fix_beeps.py            # write
    python tools/prepare/fix_beeps.py --dry      # report only
    python tools/prepare/fix_beeps.py --no-align # only recompute beep
"""
import argparse
import glob
import json
import os
import sys
import tempfile

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
sys.path.insert(0, HERE)

import batch  # noqa: E402
from lib_align import align_lines, clip, load_model  # noqa: E402
from lib_seg import match_beeps, windows  # noqa: E402

PUBLIC = os.path.join(ROOT, "public")


def in_pause(words, beep):
    """Words whose timing reaches into the answer pause."""
    return [w for w in words if "s" in w and (w["s"] >= beep - 0.02 or w["e"] > beep + 0.05)]


def repair_question(model, wav, question, beep, beep_start, tmpdir):
    """Re-align one question on a clip that ends where the beep begins."""
    block = []
    for ln in question["lines"]:
        text = " ".join(w["w"] for w in ln["words"] if w.get("w")).strip()
        if text:
            block.append((ln.get("who", "Narrator"), ln.get("kind", "speech"), text))
    if not block:
        return None
    off = max(0.0, question["from"] - 0.2)
    if beep_start - off < 0.5:
        return None
    cut = clip(wav, off, beep_start, os.path.join(tmpdir, "w.wav"))
    return align_lines(model, cut, off, block)


def merge_words(old_lines, new_lines, beep):
    """Take the re-aligned timing when it is sane, otherwise keep the old one."""
    out = []
    kept_old = 0
    for old_ln, new_ln in zip(old_lines, new_lines):
        words = []
        for old_w, new_w in zip(old_ln["words"], new_ln["words"]):
            word = {"w": old_w.get("w", new_w.get("w", ""))}
            new_ok = "s" in new_w and new_w["e"] <= beep + 0.05
            old_ok = "s" in old_w and old_w["e"] <= beep + 0.05
            if new_ok:
                word["s"], word["e"] = new_w["s"], new_w["e"]
            elif old_ok:
                word["s"], word["e"] = old_w["s"], old_w["e"]
                kept_old += 1
            words.append(word)
        out.append({"who": old_ln.get("who", new_ln.get("who", "")),
                    "kind": old_ln.get("kind", new_ln.get("kind", "speech")),
                    "words": words})
    return out, kept_old


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--dry", action="store_true")
    ap.add_argument("--no-align", action="store_true", help="只重算 beep，不重对齐词")
    ap.add_argument("--only", default="")
    args = ap.parse_args()

    paths = [p for p in sorted(glob.glob(os.path.join(PUBLIC, "content", "*.json")))
             if not p.endswith("index.json")]
    if args.only:
        paths = [p for p in paths if args.only in p]

    model = None if (args.dry or args.no_align) else load_model()
    stats = {"questions": 0, "beep_changed": 0, "realigned": 0, "words_moved": 0,
             "kept_old": 0, "skipped": []}

    for path in paths:
        with open(path, encoding="utf-8") as f:
            content = json.load(f)
        cid = content["id"]
        audio = os.path.join(PUBLIC, "audio", cid + ".mp3")
        if not os.path.exists(audio):
            stats["skipped"].append("%s：没有音频" % cid)
            print("%-28s 跳过：没有音频" % cid, flush=True)
            continue

        wav, info = batch.audio_info(audio, cid)
        wins = windows(info, len(content["questions"]))
        if wins is None:
            stats["skipped"].append("%s：停顿 %d 个 / 题目 %d 道"
                                    % (cid, len(info["long"]), len(content["questions"])))
            print("%-28s 跳过：停顿 %d 个 / 题目 %d 道"
                  % (cid, len(info["long"]), len(content["questions"])), flush=True)
            os.remove(wav)
            continue
        match_beeps(info, wins)

        changed = 0
        re_aligned = 0
        moved = 0
        bad_total = 0
        with tempfile.TemporaryDirectory() as tmp:
            for q, w in zip(content["questions"], wins):
                stats["questions"] += 1
                if abs(q["to"] - w["to"]) > 0.05:
                    stats["skipped"].append("%s Q%s：to=%.2f 与停顿结束 %.2f 不一致"
                                            % (cid, q["no"], q["to"], w["to"]))
                    print("   ! %s Q%s to=%.2f 停顿结束=%.2f（未改动）"
                          % (cid, q["no"], q["to"], w["to"]), flush=True)
                    continue
                if abs(q.get("beep", -1) - w["beep"]) > 0.005:
                    changed += 1
                q["beep"] = w["beep"]

                bad = in_pause([x for ln in q["lines"] for x in ln["words"]], w["beep"])
                bad_total += len(bad)
                if not bad or model is None:
                    continue
                aligned = repair_question(model, wav, q, w["beep"], w["beep_start"], tmp)
                if aligned is None:
                    stats["skipped"].append("%s Q%s：重对齐失败" % (cid, q["no"]))
                    print("   ! %s Q%s 重对齐失败" % (cid, q["no"]), flush=True)
                    continue
                new_lines, kept = merge_words(q["lines"], aligned, w["beep"])
                still = in_pause([x for ln in new_lines for x in ln["words"]], w["beep"])
                q["lines"] = new_lines
                re_aligned += 1
                moved += len(bad)
                stats["kept_old"] += kept
                if still:
                    stats["skipped"].append("%s Q%s：重对齐后仍有 %d 个词在留白里"
                                            % (cid, q["no"], len(still)))

        stats["beep_changed"] += changed
        stats["realigned"] += re_aligned
        stats["words_moved"] += moved
        print("%-28s beep 改动 %2d 段，留白里的词 %3d 个，重对齐 %2d 段"
              % (cid, changed, bad_total, re_aligned), flush=True)
        os.remove(wav)

        if not args.dry:
            with open(path, "w", encoding="utf-8") as f:
                json.dump(content, f, ensure_ascii=False, separators=(",", ":"))

    print("\n题目 %d，beep 改动 %d，重对齐 %d 段 / %d 个词，沿用旧时间 %d 个词"
          % (stats["questions"], stats["beep_changed"], stats["realigned"],
             stats["words_moved"], stats["kept_old"]))
    for line in stats["skipped"]:
        print("  注意：" + line)


if __name__ == "__main__":
    main()
